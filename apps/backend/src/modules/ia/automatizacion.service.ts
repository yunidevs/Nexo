import {
    EstadoConversacionIA,
    EstadoOportunidadIA,
    Prisma,
    type PrismaClient,
} from "@prisma/client";
import type { AppConfig } from "../../config.js";
import { descifrarSecreto } from "../comun/cifrado.js";
import type { MarketplaceService } from "../marketplace/marketplace.service.js";
import {
    enviarPlantillaWhatsapp,
    enviarTextoWhatsapp,
    type CredencialesWhatsappIa,
} from "./whatsapp-cloud.service.js";
import { enviarNotificacionWhatsapp } from "../whatsapp/notificaciones.js";

/**
 * Motor de automatizaciones: evalúa ReglaAutomatizacionIA activas cuando
 * ocurre un evento del ERP y ejecuta sus acciones (mensaje WhatsApp,
 * oportunidad comercial, transferencia humana). También centraliza las
 * notificaciones proactivas de pedidos y los recordatorios de
 * oportunidades, siempre respetando la ventana de 24 h de WhatsApp.
 */

export const EVENTOS_AUTOMATIZACION = [
    "PEDIDO_CREADO_IA",
    "PEDIDO_CAMBIO_ESTADO",
    "CLIENTE_CONSULTA_SIN_STOCK",
    "CONVERSACION_INACTIVA",
] as const;
export type EventoAutomatizacion = (typeof EVENTOS_AUTOMATIZACION)[number];

export interface AccionAutomatizacion {
    tipo: "ENVIAR_WHATSAPP" | "ENVIAR_PLANTILLA" | "CREAR_OPORTUNIDAD" | "DERIVAR_HUMANO";
    texto?: string | undefined;
    plantilla?: string | undefined;
    idioma?: string | undefined;
    motivo?: string | undefined;
}

export interface EventoIa {
    empresaId: string;
    tipo: EventoAutomatizacion;
    telefono?: string | undefined;
    conversacionId?: string | undefined;
    clienteId?: string | null | undefined;
    pedidoId?: string | undefined;
    datos?: Record<string, unknown> | undefined;
}

export interface DependenciasAutomatizacion {
    prisma: PrismaClient;
    config: AppConfig;
    marketplace: MarketplaceService;
    fetcher?: typeof fetch | undefined;
}

const TEXTO_ESTADOS_PEDIDO: Record<string, string> = {
    PENDIENTE_PAGO: "pendiente de pago",
    PAGO_CONFIRMADO: "pago confirmado",
    PREPARANDO: "en preparación",
    DESPACHADO: "despachado",
    EN_TRANSITO: "en tránsito",
    EN_REPARTO: "en reparto",
    ENTREGADO: "entregado",
    CANCELADO: "cancelado",
};

interface ReglaFila {
    id: string;
    nombre: string;
    evento: string;
    condiciones: Prisma.JsonValue | null;
    accion: Prisma.JsonValue;
}

function condicionesCumplen(
    condiciones: Prisma.JsonValue | null,
    evento: EventoIa,
): boolean {
    if (!condiciones || typeof condiciones !== "object" || Array.isArray(condiciones)) {
        return true;
    }
    const reglas = condiciones as Record<string, unknown>;
    // Filtro por estado de destino del pedido.
    if (
        typeof reglas.estadoDestino === "string" &&
        evento.tipo === "PEDIDO_CAMBIO_ESTADO"
    ) {
        if (evento.datos?.estadoNuevo !== reglas.estadoDestino) return false;
    }
    // Filtro por estado de origen.
    if (
        typeof reglas.estadoOrigen === "string" &&
        evento.tipo === "PEDIDO_CAMBIO_ESTADO"
    ) {
        if (evento.datos?.estadoAnterior !== reglas.estadoOrigen) return false;
    }
    return true;
}

function parsearAcciones(valor: Prisma.JsonValue): AccionAutomatizacion[] {
    const lista = Array.isArray(valor) ? valor : [valor];
    const acciones: AccionAutomatizacion[] = [];
    for (const item of lista) {
        if (typeof item !== "object" || item === null) continue;
        const registro = item as Record<string, unknown>;
        const tipo = registro.tipo;
        if (
            tipo === "ENVIAR_WHATSAPP" ||
            tipo === "ENVIAR_PLANTILLA" ||
            tipo === "CREAR_OPORTUNIDAD" ||
            tipo === "DERIVAR_HUMANO"
        ) {
            acciones.push({
                tipo,
                texto: typeof registro.texto === "string" ? registro.texto : undefined,
                plantilla:
                    typeof registro.plantilla === "string"
                        ? registro.plantilla
                        : undefined,
                idioma:
                    typeof registro.idioma === "string" ? registro.idioma : "es",
                motivo:
                    typeof registro.motivo === "string" ? registro.motivo : undefined,
            });
        }
    }
    return acciones;
}

function renderizarTexto(
    plantilla: string,
    evento: EventoIa,
    datosExtra: Record<string, string>,
): string {
    return plantilla.replace(/\{\{(\w+)\}\}/g, (_match, clave: string) => {
        const mapa: Record<string, string | undefined> = {
            pedidoId: evento.pedidoId,
            estado: typeof evento.datos?.estadoNuevo === "string"
                ? TEXTO_ESTADOS_PEDIDO[evento.datos.estadoNuevo] ??
                  String(evento.datos.estadoNuevo)
                : undefined,
            total: typeof evento.datos?.total === "string" ? evento.datos.total : undefined,
            ...datosExtra,
        };
        return mapa[clave] ?? `{${clave}}`;
    });
}

export async function cargarCredencialesWhatsappIa(
    deps: Pick<DependenciasAutomatizacion, "prisma" | "config">,
    empresaId: string,
): Promise<CredencialesWhatsappIa | null> {
    const cuenta = await deps.prisma.cuentaWhatsappIA.findUnique({
        where: { empresaId },
        select: {
            phoneNumberId: true,
            accessTokenCifrado: true,
            appSecretCifrado: true,
        },
    });
    if (!cuenta?.phoneNumberId || !cuenta.accessTokenCifrado) return null;
    try {
        return {
            phoneNumberId: cuenta.phoneNumberId,
            accessToken: descifrarSecreto(
                cuenta.accessTokenCifrado,
                deps.config.jwtSecret,
            ),
            appSecret: cuenta.appSecretCifrado
                ? descifrarSecreto(
                      cuenta.appSecretCifrado,
                      deps.config.jwtSecret,
                  )
                : null,
        };
    } catch {
        return null;
    }
}

export function createAutomatizacionService(deps: DependenciasAutomatizacion) {
    const { prisma, config } = deps;
    const fetcher = deps.fetcher ?? fetch;

    async function ejecutarAcciones(
        empresaId: string,
        regla: ReglaFila,
        evento: EventoIa,
    ): Promise<void> {
        const acciones = parsearAcciones(regla.accion);
        const credenciales =
            acciones.some((a) => a.tipo.startsWith("ENVIAR")) && evento.telefono
                ? await cargarCredencialesWhatsappIa(deps, empresaId)
                : null;
        for (const accion of acciones) {
            try {
                switch (accion.tipo) {
                    case "ENVIAR_WHATSAPP": {
                        if (!evento.telefono || !accion.texto) break;
                        const texto = renderizarTexto(
                            accion.texto,
                            evento,
                            {},
                        );
                        if (credenciales) {
                            await enviarTextoWhatsapp(
                                config,
                                credenciales,
                                evento.telefono,
                                texto,
                                fetcher,
                            );
                        } else {
                            // Sin Cloud API: fallback a Twilio (cuenta de la
                            // empresa o credenciales globales del entorno).
                            await enviarNotificacionWhatsapp(
                                { prisma, config, fetcher },
                                {
                                    empresaId,
                                    telefono: evento.telefono,
                                    texto,
                                },
                            );
                        }
                        break;
                    }
                    case "ENVIAR_PLANTILLA": {
                        if (!evento.telefono || !accion.plantilla) break;
                        const texto = renderizarTexto(
                            accion.texto ?? "",
                            evento,
                            {},
                        );
                        if (credenciales) {
                            await enviarPlantillaWhatsapp(
                                config,
                                credenciales,
                                evento.telefono,
                                accion.plantilla,
                                accion.idioma ?? "es",
                                [texto],
                                fetcher,
                            );
                        } else {
                            // Twilio no usa plantillas de Meta: se envía el
                            // texto renderizado dentro de la ventana de 24 h.
                            await enviarNotificacionWhatsapp(
                                { prisma, config, fetcher },
                                {
                                    empresaId,
                                    telefono: evento.telefono,
                                    texto: texto || accion.plantilla,
                                },
                            );
                        }
                        break;
                    }
                    case "CREAR_OPORTUNIDAD": {
                        if (!evento.telefono) break;
                        const abierta = await prisma.oportunidadComercialIA.findFirst({
                            where: {
                                empresaId,
                                telefono: evento.telefono,
                                estado: EstadoOportunidadIA.ABIERTA,
                            },
                            select: { id: true },
                        });
                        if (!abierta) {
                            await prisma.oportunidadComercialIA.create({
                                data: {
                                    empresaId,
                                    telefono: evento.telefono,
                                    clienteId: evento.clienteId ?? null,
                                    conversacionId: evento.conversacionId ?? null,
                                    motivo: (
                                        accion.motivo ??
                                        `Automatización: ${regla.nombre}`
                                    ).slice(0, 500),
                                },
                            });
                        }
                        break;
                    }
                    case "DERIVAR_HUMANO": {
                        if (!evento.conversacionId) break;
                        await prisma.conversacionIA.update({
                            where: { id: evento.conversacionId },
                            data: {
                                estado: EstadoConversacionIA.HUMANO_PENDIENTE,
                            },
                        });
                        await prisma.transferenciaHumanaIA.create({
                            data: {
                                empresaId,
                                conversacionId: evento.conversacionId,
                                motivo: (
                                    accion.motivo ??
                                    `Automatización: ${regla.nombre}`
                                ).slice(0, 500),
                            },
                        });
                        break;
                    }
                }
            } catch (error) {
                console.error(
                    JSON.stringify({
                        nivel: "warn",
                        mensaje: "automatizacion_accion_fallida",
                        reglaId: regla.id,
                        accion: accion.tipo,
                        detalle:
                            error instanceof Error
                                ? error.message
                                : String(error),
                    }),
                );
            }
        }
        await prisma.reglaAutomatizacionIA.update({
            where: { id: regla.id },
            data: {
                ultimaEjecucionEn: new Date(),
                ejecuciones: { increment: 1 },
            },
        });
    }

    /**
     * Punto de entrada del motor: lo invocan el asistente (pedidos IA),
     * el controlador del marketplace (cambios de estado) y el worker.
     */
    async function procesarEvento(evento: EventoIa): Promise<void> {
        const reglas = await prisma.reglaAutomatizacionIA.findMany({
            where: {
                empresaId: evento.empresaId,
                evento: evento.tipo,
                activa: true,
            },
            select: {
                id: true,
                nombre: true,
                evento: true,
                condiciones: true,
                accion: true,
            },
        });
        for (const regla of reglas as ReglaFila[]) {
            if (!condicionesCumplen(regla.condiciones, evento)) continue;
            await ejecutarAcciones(evento.empresaId, regla, evento);
        }
    }

    /**
     * Notificación de cambio de estado de un pedido del marketplace.
     * Se invoca tras actualizarEstadoPedido; envía un texto libre si el
     * cliente escribió en las últimas 24 h (ventana de WhatsApp) o una
     * plantilla si la empresa la configuró.
     */
    async function notificarCambioEstadoPedido(
        empresaId: string,
        pedidoId: string,
        estadoNuevo: string,
    ): Promise<void> {
        const pedido = await prisma.pedidoMarketplace.findFirst({
            where: { id: pedidoId, empresaId },
            select: {
                id: true,
                telefonoComprador: true,
                total: true,
                nombreComprador: true,
                clienteId: true,
                creadaEn: true,
                detalles: { select: { nombre: true, cantidad: true } },
                historial: {
                    orderBy: { creadaEn: "desc" },
                    take: 2,
                    select: { estado: true },
                },
            },
        });
        if (!pedido?.telefonoComprador) return;
        // El historial ya incluye el estado nuevo como entrada más reciente;
        // la anterior es la segunda.
        const estadoAnterior =
            pedido.historial[1]?.estado ?? pedido.historial[0]?.estado ?? "";

        const etiqueta =
            TEXTO_ESTADOS_PEDIDO[estadoNuevo] ?? estadoNuevo;
        const items = pedido.detalles
            .map((d) => `${d.cantidad}x ${d.nombre}`)
            .join(", ")
            .slice(0, 300);
        const resumen = `Tu pedido #${pedido.id.slice(0, 8)} (${items}) está ${etiqueta}. Total: $${pedido.total}.`;

        const credenciales = await cargarCredencialesWhatsappIa(deps, empresaId);

        // Primero las reglas configuradas por la empresa (cada acción
        // resuelve su propio canal: Cloud API o Twilio).
        await procesarEvento({
            empresaId,
            tipo: "PEDIDO_CAMBIO_ESTADO",
            telefono: pedido.telefonoComprador,
            clienteId: pedido.clienteId,
            pedidoId: pedido.id,
            datos: {
                estadoNuevo,
                estadoAnterior,
                total: pedido.total.toString(),
            },
        });

        // Aviso estándar si la empresa lo activó en la configuración IA.
        const configIa = await prisma.configuracionAsistenteIA.findUnique({
            where: { empresaId },
            select: {
                notificarCambiosPedido: true,
                plantillaNotificacion: true,
                plantillaNotificacionIdioma: true,
            },
        });
        // La notificación está activa por defecto; solo se omite si la
        // empresa la desactivó explícitamente en la configuración IA.
        if (configIa && !configIa.notificarCambiosPedido) return;

        const dentroDeVentana =
            Date.now() - pedido.creadaEn.getTime() < 24 * 60 * 60 * 1000;
        try {
            if (dentroDeVentana) {
                // Texto libre dentro de la ventana de 24 h: prefiere Cloud
                // API de la empresa y cae a Twilio si no está configurada.
                await enviarNotificacionWhatsapp(
                    { prisma, config, fetcher },
                    {
                        empresaId,
                        telefono: pedido.telefonoComprador,
                        texto: resumen,
                        plantilla: {
                            pedido: `#${pedido.id.slice(0, 8)}`,
                            entrega: etiqueta,
                        },
                    },
                );
            } else if (configIa?.plantillaNotificacion && credenciales) {
                await enviarPlantillaWhatsapp(
                    config,
                    credenciales,
                    pedido.telefonoComprador,
                    configIa.plantillaNotificacion,
                    configIa.plantillaNotificacionIdioma ?? "es",
                    [resumen.slice(0, 900)],
                    fetcher,
                );
            }
        } catch (error) {
            console.error(
                JSON.stringify({
                    nivel: "warn",
                    mensaje: "notificacion_pedido_fallida",
                    pedidoId: pedido.id,
                    detalle:
                        error instanceof Error ? error.message : String(error),
                }),
            );
        }
    }

    /**
     * Tarea periódica del worker: detecta conversaciones con un pedido en
     * borrador abandonado y las convierte en oportunidades comerciales.
     */
    async function revisarOportunidades(): Promise<number> {
        const limite = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const conversaciones = await prisma.conversacionIA.findMany({
            where: {
                estado: { in: ["IA_ACTIVA", "HUMANO_PENDIENTE"] },
                ultimaActividadEn: { lt: limite },
            },
            select: {
                id: true,
                empresaId: true,
                telefono: true,
                clienteId: true,
                contexto: true,
            },
            take: 50,
        });
        let creadas = 0;
        for (const conversacion of conversaciones) {
            const contexto = conversacion.contexto as {
                pedidoBorrador?: { estado?: string; items?: unknown[] };
            } | null;
            const borrador = contexto?.pedidoBorrador;
            if (
                !borrador ||
                borrador.estado !== "RECOLECTANDO" ||
                !borrador.items?.length
            ) {
                continue;
            }
            const abierta = await prisma.oportunidadComercialIA.findFirst({
                where: {
                    empresaId: conversacion.empresaId,
                    telefono: conversacion.telefono,
                    estado: EstadoOportunidadIA.ABIERTA,
                },
                select: { id: true },
            });
            if (abierta) continue;
            await prisma.oportunidadComercialIA.create({
                data: {
                    empresaId: conversacion.empresaId,
                    telefono: conversacion.telefono,
                    clienteId: conversacion.clienteId,
                    conversacionId: conversacion.id,
                    motivo: "Pedido incompleto: el cliente no confirmó la compra.",
                },
            });
            creadas += 1;
        }
        return creadas;
    }

    /**
     * Recordatorios de oportunidades abiertas: envía un máximo de 2
     * mensajes por oportunidad y solo dentro de la ventana de 24 h o con
     * plantilla configurada.
     */
    async function enviarRecordatoriosOportunidades(): Promise<number> {
        const oportunidades = await prisma.oportunidadComercialIA.findMany({
            where: {
                estado: EstadoOportunidadIA.ABIERTA,
                recordatoriosEnviados: { lt: 2 },
            },
            select: {
                id: true,
                empresaId: true,
                telefono: true,
                motivo: true,
                recordatoriosEnviados: true,
                ultimaActividadEn: true,
            },
            orderBy: { ultimaActividadEn: "asc" },
            take: 20,
        });
        let enviadas = 0;
        for (const oportunidad of oportunidades) {
            // Espera al menos 20 h desde la última actividad.
            if (
                Date.now() - oportunidad.ultimaActividadEn.getTime() <
                20 * 60 * 60 * 1000
            ) {
                continue;
            }
            const credenciales = await cargarCredencialesWhatsappIa(
                deps,
                oportunidad.empresaId,
            );
            try {
                const textoRecordatorio =
                    "Hola, seguimos pendientes de tu consulta anterior. ¿Te gustaría que retomemos tu pedido? Responde a este mensaje y te ayudo.";
                if (credenciales) {
                    await enviarTextoWhatsapp(
                        config,
                        credenciales,
                        oportunidad.telefono,
                        textoRecordatorio,
                        fetcher,
                    );
                } else {
                    const envio = await enviarNotificacionWhatsapp(
                        { prisma, config, fetcher },
                        {
                            empresaId: oportunidad.empresaId,
                            telefono: oportunidad.telefono,
                            texto: textoRecordatorio,
                        },
                    );
                    if (!envio) continue;
                }
                await prisma.oportunidadComercialIA.update({
                    where: { id: oportunidad.id },
                    data: {
                        recordatoriosEnviados: {
                            increment: 1,
                        },
                        estado: EstadoOportunidadIA.RECORDADA,
                        ultimaActividadEn: new Date(),
                    },
                });
                enviadas += 1;
            } catch (error) {
                // Fuera de ventana o error de API: se reintentará en el
                // próximo ciclo sin bloquear el resto.
                console.error(
                    JSON.stringify({
                        nivel: "warn",
                        mensaje: "recordatorio_oportunidad_fallido",
                        oportunidadId: oportunidad.id,
                        detalle:
                            error instanceof Error
                                ? error.message
                                : String(error),
                    }),
                );
            }
        }
        return enviadas;
    }

    return {
        procesarEvento,
        notificarCambioEstadoPedido,
        revisarOportunidades,
        enviarRecordatoriosOportunidades,
    };
}

export type AutomatizacionService = ReturnType<
    typeof createAutomatizacionService
>;
