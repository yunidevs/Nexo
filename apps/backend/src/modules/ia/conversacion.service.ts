import {
    CanalConversacionIA,
    EstadoConversacionIA,
    Prisma,
    type PrismaClient,
} from "@prisma/client";
import { AppError } from "../../errors/app-error.js";
import { normalizarTelefono } from "../comun/telefono.js";
import type {
    ContextoConversacionIa,
    ImagenMensajeIa,
} from "./ia.types.js";

/**
 * Persistencia de conversaciones, mensajes y contexto del asistente.
 * Una conversación por (empresa, canal, teléfono): el hilo es continuo y
 * el contexto JSON guarda el estado efímero del pedido en curso.
 */

export interface ConversacionIaPublica {
    id: string;
    telefono: string;
    canal: string;
    estado: string;
    clienteId: string | null;
    clienteNombre: string | null;
    operadorId: string | null;
    operadorNombre: string | null;
    ultimaActividadEn: Date;
    creadaEn: Date;
    ultimoMensaje: string | null;
    noLeidos?: number;
}

export interface MensajeIaPublico {
    id: string;
    direccion: string;
    tipo: string;
    contenido: string;
    creadaEn: Date;
}

function parsearContexto(valor: Prisma.JsonValue | null): ContextoConversacionIa {
    if (!valor || typeof valor !== "object" || Array.isArray(valor)) {
        return {};
    }
    return valor as ContextoConversacionIa;
}

const SELECT_CONVERSACION = {
    id: true,
    telefono: true,
    canal: true,
    estado: true,
    clienteId: true,
    operadorId: true,
    ultimaActividadEn: true,
    creadaEn: true,
    cliente: {
        select: { nombre: true, apellido: true },
    },
    operador: {
        select: { nombre: true, apellido: true },
    },
} satisfies Prisma.ConversacionIASelect;

type ConversacionFila = Prisma.ConversacionIAGetPayload<{
    select: typeof SELECT_CONVERSACION;
}>;

function mapearConversacion(
    fila: ConversacionFila & { mensajes?: { contenido: string }[] },
    noLeidos?: number,
): ConversacionIaPublica {
    const nombreCliente = fila.cliente
        ? `${fila.cliente.nombre} ${fila.cliente.apellido ?? ""}`.trim()
        : null;
    const nombreOperador = fila.operador
        ? `${fila.operador.nombre} ${fila.operador.apellido ?? ""}`.trim()
        : null;
    return {
        id: fila.id,
        telefono: fila.telefono,
        canal: fila.canal,
        estado: fila.estado,
        clienteId: fila.clienteId,
        clienteNombre: nombreCliente || null,
        operadorId: fila.operadorId,
        operadorNombre: nombreOperador || null,
        ultimaActividadEn: fila.ultimaActividadEn,
        creadaEn: fila.creadaEn,
        ultimoMensaje: fila.mensajes?.[0]?.contenido ?? null,
        ...(noLeidos !== undefined ? { noLeidos } : {}),
    };
}

/**
 * Busca o crea la conversación del teléfono. Si existía una cerrada, la
 * reabre manteniendo el historial completo.
 */
export async function obtenerOCrearConversacion(
    prisma: PrismaClient,
    empresaId: string,
    telefonoCrudo: string,
    canal: CanalConversacionIA = CanalConversacionIA.WHATSAPP,
): Promise<{
    id: string;
    estado: EstadoConversacionIA;
    contexto: ContextoConversacionIa;
    clienteId: string | null;
    telefono: string;
}> {
    const telefono = normalizarTelefono(telefonoCrudo);
    const existente = await prisma.conversacionIA.findUnique({
        where: {
            empresaId_canal_telefono: {
                empresaId,
                canal,
                telefono,
            },
        },
        select: { id: true, estado: true, contexto: true, clienteId: true },
    });

    if (existente) {
        if (existente.estado === EstadoConversacionIA.CERRADA) {
            await prisma.conversacionIA.update({
                where: { id: existente.id },
                data: { estado: EstadoConversacionIA.IA_ACTIVA },
            });
        }
        return {
            id: existente.id,
            estado:
                existente.estado === EstadoConversacionIA.CERRADA
                    ? EstadoConversacionIA.IA_ACTIVA
                    : existente.estado,
            contexto: parsearContexto(existente.contexto),
            clienteId: existente.clienteId,
            telefono,
        };
    }

    // Vincula con el cliente comercial si el teléfono ya existe en el CRM.
    const cliente = await prisma.cliente.findFirst({
        where: { empresaId, telefonoNormalizado: telefono, activo: true },
        select: { id: true },
    });

    const creada = await prisma.conversacionIA.create({
        data: {
            empresaId,
            telefono,
            canal,
            clienteId: cliente?.id ?? null,
        },
        select: { id: true },
    });
    return {
        id: creada.id,
        estado: EstadoConversacionIA.IA_ACTIVA,
        contexto: {},
        clienteId: cliente?.id ?? null,
        telefono,
    };
}

export interface MensajeEntranteRegistrado {
    mensajeId: string;
    conversacionId: string;
    empresaId: string;
    telefono: string;
    /** true si el waMessageId ya existía (reintento del webhook). */
    duplicado: boolean;
}

/**
 * Persiste un mensaje entrante de WhatsApp. La unicidad de waMessageId
 * garantiza que los reintentos de Meta no dupliquen el mensaje ni disparen
 * dos respuestas del asistente.
 */
export async function registrarMensajeEntrante(
    prisma: PrismaClient,
    empresaId: string,
    entrada: {
        telefono: string;
        waMessageId: string;
        tipo: string;
        contenido: string;
        metadatos?: Prisma.InputJsonValue;
    },
    canal: CanalConversacionIA = CanalConversacionIA.WHATSAPP,
): Promise<MensajeEntranteRegistrado> {
    const conversacion = await obtenerOCrearConversacion(
        prisma,
        empresaId,
        entrada.telefono,
        canal,
    );
    try {
        const mensaje = await prisma.mensajeIA.create({
            data: {
                empresaId,
                conversacionId: conversacion.id,
                direccion: "ENTRANTE",
                tipo: entrada.tipo,
                contenido: entrada.contenido.slice(0, 8000),
                waMessageId: entrada.waMessageId,
                ...(entrada.metadatos ? { metadatos: entrada.metadatos } : {}),
            },
            select: { id: true },
        });
        await prisma.conversacionIA.update({
            where: { id: conversacion.id },
            data: { ultimaActividadEn: new Date() },
        });
        return {
            mensajeId: mensaje.id,
            conversacionId: conversacion.id,
            empresaId,
            telefono: conversacion.telefono,
            duplicado: false,
        };
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            const existente = await prisma.mensajeIA.findUnique({
                where: { waMessageId: entrada.waMessageId },
                select: {
                    id: true,
                    conversacionId: true,
                    empresaId: true,
                },
            });
            if (existente) {
                return {
                    mensajeId: existente.id,
                    conversacionId: existente.conversacionId,
                    empresaId: existente.empresaId,
                    telefono: conversacion.telefono,
                    duplicado: true,
                };
            }
        }
        throw error;
    }
}

export async function registrarMensajeSaliente(
    prisma: PrismaClient,
    empresaId: string,
    conversacionId: string,
    entrada: {
        tipo?: string;
        contenido: string;
        waMessageId?: string;
        metadatos?: Prisma.InputJsonValue;
    },
): Promise<void> {
    await prisma.$transaction([
        prisma.mensajeIA.create({
            data: {
                empresaId,
                conversacionId,
                direccion: "SALIENTE",
                tipo: entrada.tipo ?? "TEXTO",
                contenido: entrada.contenido.slice(0, 8000),
                ...(entrada.waMessageId
                    ? { waMessageId: entrada.waMessageId }
                    : {}),
                ...(entrada.metadatos ? { metadatos: entrada.metadatos } : {}),
                procesadoEn: new Date(),
            },
        }),
        prisma.conversacionIA.update({
            where: { id: conversacionId },
            data: { ultimaActividadEn: new Date() },
        }),
    ]);
}

export async function obtenerConversacion(
    prisma: PrismaClient,
    empresaId: string,
    conversacionId: string,
) {
    const conversacion = await prisma.conversacionIA.findFirst({
        where: { id: conversacionId, empresaId },
        select: {
            ...SELECT_CONVERSACION,
            contexto: true,
        },
    });
    if (!conversacion) {
        throw new AppError(
            "CONVERSACION_NO_ENCONTRADA",
            "La conversación no existe en esta empresa.",
            404,
        );
    }
    return conversacion;
}

export async function listarConversaciones(
    prisma: PrismaClient,
    empresaId: string,
    filtros: {
        estado?: string | undefined;
        busqueda?: string | undefined;
        pagina: number;
        limite: number;
    },
): Promise<{
    datos: ConversacionIaPublica[];
    paginacion: {
        pagina: number;
        limite: number;
        total: number;
        totalPaginas: number;
    };
}> {
    const where: Prisma.ConversacionIAWhereInput = { empresaId };
    if (filtros.estado) {
        where.estado = filtros.estado as EstadoConversacionIA;
    }
    if (filtros.busqueda) {
        where.OR = [
            { telefono: { contains: filtros.busqueda } },
            {
                cliente: {
                    OR: [
                        {
                            nombre: {
                                contains: filtros.busqueda,
                                mode: "insensitive",
                            },
                        },
                        {
                            apellido: {
                                contains: filtros.busqueda,
                                mode: "insensitive",
                            },
                        },
                    ],
                },
            },
        ];
    }
    const [filas, total] = await Promise.all([
        prisma.conversacionIA.findMany({
            where,
            select: {
                ...SELECT_CONVERSACION,
                mensajes: {
                    orderBy: { creadaEn: "desc" },
                    take: 1,
                    select: { contenido: true },
                },
            },
            orderBy: [{ ultimaActividadEn: "desc" }],
            skip: (filtros.pagina - 1) * filtros.limite,
            take: filtros.limite,
        }),
        prisma.conversacionIA.count({ where }),
    ]);
    return {
        datos: filas.map((fila) => mapearConversacion(fila)),
        paginacion: {
            pagina: filtros.pagina,
            limite: filtros.limite,
            total,
            totalPaginas: Math.max(1, Math.ceil(total / filtros.limite)),
        },
    };
}

export async function listarMensajes(
    prisma: PrismaClient,
    empresaId: string,
    conversacionId: string,
    opciones: { limite?: number; antesDe?: string } = {},
): Promise<MensajeIaPublico[]> {
    await obtenerConversacion(prisma, empresaId, conversacionId);
    const mensajes = await prisma.mensajeIA.findMany({
        where: {
            empresaId,
            conversacionId,
            ...(opciones.antesDe
                ? { creadaEn: { lt: new Date(opciones.antesDe) } }
                : {}),
        },
        select: {
            id: true,
            direccion: true,
            tipo: true,
            contenido: true,
            creadaEn: true,
        },
        orderBy: { creadaEn: "desc" },
        take: opciones.limite ?? 100,
    });
    return mensajes.reverse();
}

export async function cambiarEstadoConversacion(
    prisma: PrismaClient,
    empresaId: string,
    conversacionId: string,
    estado: EstadoConversacionIA,
    operadorId?: string | null,
): Promise<void> {
    const actualizada = await prisma.conversacionIA.updateMany({
        where: { id: conversacionId, empresaId },
        data: {
            estado,
            ...(operadorId !== undefined ? { operadorId } : {}),
        },
    });
    if (actualizada.count !== 1) {
        throw new AppError(
            "CONVERSACION_NO_ENCONTRADA",
            "La conversación no existe en esta empresa.",
            404,
        );
    }
}

export async function actualizarContextoConversacion(
    prisma: PrismaClient,
    conversacionId: string,
    contexto: ContextoConversacionIa,
): Promise<void> {
    await prisma.conversacionIA.update({
        where: { id: conversacionId },
        data: { contexto: contexto as Prisma.InputJsonValue },
    });
}

export async function vincularClienteConversacion(
    prisma: PrismaClient,
    conversacionId: string,
    clienteId: string,
): Promise<void> {
    await prisma.conversacionIA.update({
        where: { id: conversacionId },
        data: { clienteId },
    });
}

/**
 * Mensajes entrantes pendientes de procesamiento por el asistente
 * (los marca el worker de la API).
 */
export async function listarMensajesPendientes(
    prisma: PrismaClient,
    limite = 10,
) {
    return prisma.mensajeIA.findMany({
        where: {
            direccion: "ENTRANTE",
            procesadoEn: null,
        },
        orderBy: { creadaEn: "asc" },
        take: limite,
        select: {
            id: true,
            empresaId: true,
            conversacionId: true,
            tipo: true,
            contenido: true,
            metadatos: true,
            creadaEn: true,
        },
    });
}

export async function marcarMensajeProcesado(
    prisma: PrismaClient,
    mensajeId: string,
): Promise<void> {
    await prisma.mensajeIA.update({
        where: { id: mensajeId },
        data: { procesadoEn: new Date(), errorProcesamiento: null },
    });
}

export async function marcarMensajeConError(
    prisma: PrismaClient,
    mensajeId: string,
    error: string,
): Promise<void> {
    await prisma.mensajeIA.update({
        where: { id: mensajeId },
        data: {
            procesadoEn: new Date(),
            errorProcesamiento: error.slice(0, 500),
        },
    });
}

export type { ImagenMensajeIa };
