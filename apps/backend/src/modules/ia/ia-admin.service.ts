import {
    EstadoConversacionIA,
    EstadoEjecucionHerramientaIA,
    EstadoOportunidadIA,
    EstadoTransferenciaIA,
    Prisma,
    type PrismaClient,
} from "@prisma/client";
import { randomBytes } from "node:crypto";
import type { AppConfig } from "../../config.js";
import { AppError } from "../../errors/app-error.js";
import { cifrarSecreto } from "../comun/cifrado.js";
import type { MarketplaceService } from "../marketplace/marketplace.service.js";
import {
    cargarCredencialesWhatsappIa,
} from "./automatizacion.service.js";
import {
    cambiarEstadoConversacion,
    listarConversaciones,
    listarMensajes,
    obtenerConversacion,
    registrarMensajeSaliente,
    vincularClienteConversacion,
} from "./conversacion.service.js";
import { esProveedorIa, type ProveedorIaNombre } from "./ia.types.js";
import {
    resolverCadenaProveedores,
    type ConfiguracionIaEfectiva,
} from "./proveedores/registry.js";
import {
    enviarTextoWhatsapp,
    verificarConexionWhatsapp,
} from "./whatsapp-cloud.service.js";

/**
 * Servicio de administración del módulo Nexo AI Automation: configuración
 * del asistente y de la cuenta de WhatsApp, proveedores de IA,
 * conversaciones, reglas de automatización, transferencias, oportunidades,
 * registros de auditoría y estadísticas. Nunca devuelve secretos
 * completos: solo indica si existen y muestra sus últimos caracteres.
 */

export interface DependenciasIaAdmin {
    prisma: PrismaClient;
    config: AppConfig;
    marketplace: MarketplaceService;
    fetcher?: typeof fetch | undefined;
}

const SELECT_CONFIG_IA = {
    activo: true,
    tono: true,
    saludo: true,
    mensajeFueraHorario: true,
    horarioJson: true,
    instruccionesComerciales: true,
    proveedorPrincipal: true,
    modeloPrincipal: true,
    proveedorFallback: true,
    modeloFallback: true,
    apiKeyCifrada: true,
    temperatura: true,
    maxTokens: true,
    timeoutMs: true,
    maxIteracionesHerramientas: true,
    maxMensajesContexto: true,
    permitirPedidos: true,
    permitirSeguimiento: true,
    permitirRecomendaciones: true,
    permitirCrearClientes: true,
    notificarCambiosPedido: true,
    plantillaNotificacion: true,
    plantillaNotificacionIdioma: true,
} satisfies Prisma.ConfiguracionAsistenteIASelect;

const SELECT_CUENTA_WA = {
    phoneNumberId: true,
    wabaId: true,
    numeroTelefono: true,
    accessTokenCifrado: true,
    appSecretCifrado: true,
    verifyToken: true,
    estado: true,
    ultimoError: true,
    ultimoMensajeEn: true,
    webhookVerificadoEn: true,
} satisfies Prisma.CuentaWhatsappIASelect;

function configuracionPorDefecto() {
    return {
        activo: false,
        tono: "cercano y profesional",
        saludo: null,
        mensajeFueraHorario: null,
        horarioJson: null,
        instruccionesComerciales: null,
        proveedorPrincipal: "gemini",
        modeloPrincipal: null,
        proveedorFallback: null,
        modeloFallback: null,
        apiKeyConfigurada: false,
        temperatura: 0.3,
        maxTokens: 1024,
        timeoutMs: 30000,
        maxIteracionesHerramientas: 6,
        maxMensajesContexto: 20,
        permitirPedidos: true,
        permitirSeguimiento: true,
        permitirRecomendaciones: true,
        permitirCrearClientes: true,
        notificarCambiosPedido: true,
        plantillaNotificacion: null,
        plantillaNotificacionIdioma: "es",
    };
}

export interface DatosConfiguracionIa {
        activo?: boolean | undefined;
        tono?: string | undefined;
        saludo?: string | null | undefined;
        mensajeFueraHorario?: string | null | undefined;
        horarioJson?: string | null | undefined;
        instruccionesComerciales?: string | null | undefined;
        proveedorPrincipal?: string | undefined;
        modeloPrincipal?: string | null | undefined;
        proveedorFallback?: string | null | undefined;
        modeloFallback?: string | null | undefined;
        apiKey?: string | null | undefined;
        temperatura?: number | undefined;
        maxTokens?: number | undefined;
        timeoutMs?: number | undefined;
        maxIteracionesHerramientas?: number | undefined;
        maxMensajesContexto?: number | undefined;
        permitirPedidos?: boolean | undefined;
        permitirSeguimiento?: boolean | undefined;
        permitirRecomendaciones?: boolean | undefined;
        permitirCrearClientes?: boolean | undefined;
        notificarCambiosPedido?: boolean | undefined;
        plantillaNotificacion?: string | null | undefined;
        plantillaNotificacionIdioma?: string | null | undefined;
    }

export interface DatosCuentaWhatsapp {
        phoneNumberId?: string | undefined;
        wabaId?: string | null | undefined;
        numeroTelefono?: string | null | undefined;
        accessToken?: string | null | undefined;
        appSecret?: string | null | undefined;
        verifyToken?: string | null | undefined;
    }

export interface DatosRegla {
        nombre: string;
        evento: string;
        condiciones?: Prisma.InputJsonValue | null | undefined;
        accion: Prisma.InputJsonValue;
        activa?: boolean | undefined;
    }

export function createIaAdminService(deps: DependenciasIaAdmin) {
    const { prisma, config } = deps;
    const fetcher = deps.fetcher ?? fetch;

    // ---------- Configuración del asistente ----------

    async function obtenerConfiguracion(empresaId: string) {
        const fila = await prisma.configuracionAsistenteIA.findUnique({
            where: { empresaId },
            select: SELECT_CONFIG_IA,
        });
        if (!fila) return configuracionPorDefecto();
        return {
            activo: fila.activo,
            tono: fila.tono,
            saludo: fila.saludo,
            mensajeFueraHorario: fila.mensajeFueraHorario,
            horarioJson: fila.horarioJson,
            instruccionesComerciales: fila.instruccionesComerciales,
            proveedorPrincipal: fila.proveedorPrincipal,
            modeloPrincipal: fila.modeloPrincipal,
            proveedorFallback: fila.proveedorFallback,
            modeloFallback: fila.modeloFallback,
            apiKeyConfigurada: Boolean(fila.apiKeyCifrada),
            temperatura: Number(fila.temperatura),
            maxTokens: fila.maxTokens,
            timeoutMs: fila.timeoutMs,
            maxIteracionesHerramientas: fila.maxIteracionesHerramientas,
            maxMensajesContexto: fila.maxMensajesContexto,
            permitirPedidos: fila.permitirPedidos,
            permitirSeguimiento: fila.permitirSeguimiento,
            permitirRecomendaciones: fila.permitirRecomendaciones,
            permitirCrearClientes: fila.permitirCrearClientes,
            notificarCambiosPedido: fila.notificarCambiosPedido,
            plantillaNotificacion: fila.plantillaNotificacion,
            plantillaNotificacionIdioma: fila.plantillaNotificacionIdioma,
        };
    }

    async function actualizarConfiguracion(
        empresaId: string,
        datos: DatosConfiguracionIa,
    ) {
        if (
            datos.proveedorPrincipal &&
            !esProveedorIa(datos.proveedorPrincipal)
        ) {
            throw new AppError(
                "PROVEEDOR_INVALIDO",
                "El proveedor de IA seleccionado no es válido.",
                400,
            );
        }
        if (
            datos.proveedorFallback &&
            !esProveedorIa(datos.proveedorFallback)
        ) {
            throw new AppError(
                "PROVEEDOR_INVALIDO",
                "El proveedor de respaldo no es válido.",
                400,
            );
        }
        const { apiKey, ...resto } = datos;
        const actualizacion: Prisma.ConfiguracionAsistenteIAUncheckedUpdateInput =
            {};
        for (const [clave, valor] of Object.entries(resto)) {
            if (valor !== undefined) {
                (actualizacion as Record<string, unknown>)[clave] = valor;
            }
        }
        if (apiKey !== undefined) {
            actualizacion.apiKeyCifrada = apiKey
                ? cifrarSecreto(apiKey, config.jwtSecret)
                : null;
        }
        await prisma.configuracionAsistenteIA.upsert({
            where: { empresaId },
            create: {
                ...(actualizacion as Prisma.ConfiguracionAsistenteIAUncheckedCreateInput),
                empresaId,
            },
            update: actualizacion,
        });
        return obtenerConfiguracion(empresaId);
    }

    // ---------- Cuenta de WhatsApp ----------

    async function obtenerCuentaWhatsapp(empresaId: string) {
        const fila = await prisma.cuentaWhatsappIA.findUnique({
            where: { empresaId },
            select: SELECT_CUENTA_WA,
        });
        if (!fila) {
            return {
                configurada: false,
                phoneNumberId: null,
                wabaId: null,
                numeroTelefono: null,
                tokenEnmascarado: "",
                appSecretConfigurado: false,
                verifyToken: null,
                estado: "NO_CONFIGURADA",
                ultimoError: null,
                ultimoMensajeEn: null,
                webhookVerificadoEn: null,
            };
        }
        return {
            configurada: Boolean(
                fila.phoneNumberId && fila.accessTokenCifrado,
            ),
            phoneNumberId: fila.phoneNumberId,
            wabaId: fila.wabaId,
            numeroTelefono: fila.numeroTelefono,
            tokenEnmascarado: fila.accessTokenCifrado
                ? "••••••••"
                : "",
            appSecretConfigurado: Boolean(fila.appSecretCifrado),
            verifyToken: fila.verifyToken,
            estado: fila.estado,
            ultimoError: fila.ultimoError,
            ultimoMensajeEn: fila.ultimoMensajeEn,
            webhookVerificadoEn: fila.webhookVerificadoEn,
        };
    }

    async function guardarCuentaWhatsapp(
        empresaId: string,
        datos: DatosCuentaWhatsapp,
    ) {
        const actual = await prisma.cuentaWhatsappIA.findUnique({
            where: { empresaId },
            select: { accessTokenCifrado: true, appSecretCifrado: true },
        });
        const data: Prisma.CuentaWhatsappIAUncheckedUpdateInput = {};
        if (datos.phoneNumberId !== undefined) {
            data.phoneNumberId = datos.phoneNumberId || null;
        }
        if (datos.wabaId !== undefined) data.wabaId = datos.wabaId || null;
        if (datos.numeroTelefono !== undefined) {
            data.numeroTelefono = datos.numeroTelefono || null;
        }
        if (datos.verifyToken !== undefined) {
            data.verifyToken = datos.verifyToken || null;
        }
        if (datos.accessToken !== undefined) {
            data.accessTokenCifrado = datos.accessToken
                ? cifrarSecreto(datos.accessToken, config.jwtSecret)
                : null;
        }
        if (datos.appSecret !== undefined) {
            data.appSecretCifrado = datos.appSecret
                ? cifrarSecreto(datos.appSecret, config.jwtSecret)
                : null;
        }
        await prisma.cuentaWhatsappIA.upsert({
            where: { empresaId },
            create: {
                empresaId,
                phoneNumberId: datos.phoneNumberId || null,
                wabaId: datos.wabaId || null,
                numeroTelefono: datos.numeroTelefono || null,
                verifyToken: datos.verifyToken || null,
                accessTokenCifrado: datos.accessToken
                    ? cifrarSecreto(datos.accessToken, config.jwtSecret)
                    : null,
                appSecretCifrado: datos.appSecret
                    ? cifrarSecreto(datos.appSecret, config.jwtSecret)
                    : null,
                estado: "NO_CONFIGURADA",
            },
            update: data,
        });
        // Si cambian las credenciales, el estado de conexión queda pendiente
        // de una nueva verificación.
        await prisma.cuentaWhatsappIA.update({
            where: { empresaId },
            data: { estado: "PENDIENTE", ultimoError: null },
        });
        return obtenerCuentaWhatsapp(empresaId);
    }

    async function verificarWhatsapp(empresaId: string) {
        const credenciales = await cargarCredencialesWhatsappIa(
            { prisma, config },
            empresaId,
        );
        if (!credenciales) {
            await prisma.cuentaWhatsappIA.updateMany({
                where: { empresaId },
                data: {
                    estado: "ERROR",
                    ultimoError:
                        "Faltan credenciales: phoneNumberId y access token.",
                },
            });
            return { ok: false, detalle: "Faltan credenciales de WhatsApp." };
        }
        const resultado = await verificarConexionWhatsapp(
            config,
            credenciales,
            fetcher,
        );
        await prisma.cuentaWhatsappIA.update({
            where: { empresaId },
            data: {
                estado: resultado.ok ? "CONECTADA" : "ERROR",
                ultimoError: resultado.ok ? null : resultado.detalle,
                ...(resultado.ok ? { webhookVerificadoEn: new Date() } : {}),
            },
        });
        return resultado;
    }

    async function generarVerifyToken(empresaId: string) {
        const token = `nexo-${randomBytes(18).toString("hex")}`;
        await prisma.cuentaWhatsappIA.upsert({
            where: { empresaId },
            create: { empresaId, verifyToken: token },
            update: { verifyToken: token },
        });
        return { verifyToken: token };
    }

    // ---------- Proveedor de IA ----------

    async function probarProveedor(
        empresaId: string,
        proveedor: string,
    ): Promise<{ ok: boolean; detalle?: string | undefined }> {
        if (!esProveedorIa(proveedor)) {
            throw new AppError(
                "PROVEEDOR_INVALIDO",
                "El proveedor indicado no es válido.",
                400,
            );
        }
        const configuracionEfectiva: ConfiguracionIaEfectiva = {
            proveedorPrincipal: proveedor,
            modeloPrincipal: null,
            proveedorFallback: null,
            modeloFallback: null,
            apiKeyCifrada: null,
            temperatura: 0.3,
            maxTokens: 256,
            timeoutMs: 20000,
            maxIteracionesHerramientas: 1,
            maxMensajesContexto: 5,
        };
        const fila = await prisma.configuracionAsistenteIA.findUnique({
            where: { empresaId },
            select: {
                modeloPrincipal: true,
                apiKeyCifrada: true,
                proveedorPrincipal: true,
                proveedorFallback: true,
                modeloFallback: true,
            },
        });
        configuracionEfectiva.apiKeyCifrada = fila?.apiKeyCifrada ?? null;
        configuracionEfectiva.modeloPrincipal =
            fila?.proveedorPrincipal === proveedor
                ? fila.modeloPrincipal
                : null;
        if (fila?.proveedorFallback === proveedor) {
            configuracionEfectiva.modeloPrincipal = fila.modeloFallback;
        }
        const cadena = resolverCadenaProveedores(
            configuracionEfectiva,
            config,
            config.jwtSecret,
        );
        const candidato = cadena[0];
        if (!candidato) {
            return { ok: false, detalle: "Proveedor no disponible." };
        }
        return candidato.proveedor.probar({
            apiKey: candidato.apiKey,
            modelo: candidato.modelo,
            baseUrl: candidato.baseUrl,
            timeoutMs: 20000,
        });
    }

    async function obtenerUsoProveedores(empresaId: string, dias = 7) {
        const desde = new Date();
        desde.setUTCHours(0, 0, 0, 0);
        desde.setUTCDate(desde.getUTCDate() - (dias - 1));
        const usos = await prisma.usoProveedorIA.findMany({
            where: { empresaId, fecha: { gte: desde } },
            orderBy: [{ fecha: "asc" }, { proveedor: "asc" }],
            select: {
                proveedor: true,
                modelo: true,
                tokensEntrada: true,
                tokensSalida: true,
                solicitudes: true,
                fecha: true,
            },
        });
        const totales = new Map<
            string,
            {
                proveedor: string;
                modelo: string | null;
                tokensEntrada: number;
                tokensSalida: number;
                solicitudes: number;
            }
        >();
        for (const uso of usos) {
            const clave = `${uso.proveedor}:${uso.modelo ?? ""}`;
            const actual = totales.get(clave) ?? {
                proveedor: uso.proveedor,
                modelo: uso.modelo,
                tokensEntrada: 0,
                tokensSalida: 0,
                solicitudes: 0,
            };
            actual.tokensEntrada += uso.tokensEntrada;
            actual.tokensSalida += uso.tokensSalida;
            actual.solicitudes += uso.solicitudes;
            totales.set(clave, actual);
        }
        return {
            desde: desde.toISOString(),
            porDia: usos,
            totales: [...totales.values()],
        };
    }

    // ---------- Conversaciones ----------

    const listar = (empresaId: string, filtros: Parameters<typeof listarConversaciones>[2]) =>
        listarConversaciones(prisma, empresaId, filtros);

    async function obtenerDetalleConversacion(
        empresaId: string,
        conversacionId: string,
        limite = 100,
    ) {
        const conversacion = await obtenerConversacion(
            prisma,
            empresaId,
            conversacionId,
        );
        const mensajes = await listarMensajes(
            prisma,
            empresaId,
            conversacionId,
            { limite },
        );
        return { conversacion, mensajes };
    }

    async function responderConversacion(
        empresaId: string,
        conversacionId: string,
        contenido: string,
        usuarioId?: string,
    ) {
        const texto = contenido.trim().slice(0, 4000);
        if (!texto) {
            throw new AppError(
                "DATOS_INVALIDOS",
                "La respuesta no puede estar vacía.",
                400,
            );
        }
        const conversacion = await obtenerConversacion(
            prisma,
            empresaId,
            conversacionId,
        );
        // Responder manualmente implica que un operador toma el control.
        if (conversacion.estado === EstadoConversacionIA.IA_ACTIVA) {
            await cambiarEstadoConversacion(
                prisma,
                empresaId,
                conversacionId,
                EstadoConversacionIA.HUMANO_ACTIVO,
                usuarioId ?? null,
            );
        }
        const credenciales = await cargarCredencialesWhatsappIa(
            { prisma, config },
            empresaId,
        );
        let waMessageId: string | undefined;
        if (credenciales) {
            const envio = await enviarTextoWhatsapp(
                config,
                credenciales,
                conversacion.telefono,
                texto,
                fetcher,
            );
            waMessageId = envio.waMessageId || undefined;
        }
        await registrarMensajeSaliente(prisma, empresaId, conversacionId, {
            contenido: texto,
            ...(waMessageId ? { waMessageId } : {}),
        });
        return { enviada: Boolean(credenciales) };
    }

    async function cambiarEstado(
        empresaId: string,
        conversacionId: string,
        estado: EstadoConversacionIA,
        usuarioId?: string,
    ) {
        await cambiarEstadoConversacion(
            prisma,
            empresaId,
            conversacionId,
            estado,
            usuarioId ?? null,
        );
        // Al devolver a la IA o cerrar, las transferencias abiertas se resuelven.
        if (
            estado === EstadoConversacionIA.IA_ACTIVA ||
            estado === EstadoConversacionIA.CERRADA
        ) {
            await prisma.transferenciaHumanaIA.updateMany({
                where: {
                    conversacionId,
                    estado: EstadoTransferenciaIA.PENDIENTE,
                },
                data: {
                    estado:
                        estado === EstadoConversacionIA.CERRADA
                            ? EstadoTransferenciaIA.CANCELADA
                            : EstadoTransferenciaIA.ATENDIDA,
                    resueltaEn: new Date(),
                },
            });
        }
    }

    // ---------- Reglas de automatización ----------

    async function listarReglas(empresaId: string) {
        return prisma.reglaAutomatizacionIA.findMany({
            where: { empresaId },
            orderBy: { creadaEn: "desc" },
        });
    }

    async function crearRegla(empresaId: string, datos: DatosRegla) {
        return prisma.reglaAutomatizacionIA.create({
            data: {
                empresaId,
                nombre: datos.nombre,
                evento: datos.evento,
                condiciones: datos.condiciones ?? Prisma.JsonNull,
                accion: datos.accion,
                activa: datos.activa ?? true,
            },
        });
    }

    async function actualizarRegla(
        empresaId: string,
        reglaId: string,
        datos: Partial<DatosRegla>,
    ) {
        const actualizada = await prisma.reglaAutomatizacionIA.updateMany({
            where: { id: reglaId, empresaId },
            data: {
                ...(datos.nombre !== undefined ? { nombre: datos.nombre } : {}),
                ...(datos.evento !== undefined ? { evento: datos.evento } : {}),
                ...(datos.condiciones !== undefined
                    ? { condiciones: datos.condiciones ?? Prisma.JsonNull }
                    : {}),
                ...(datos.accion !== undefined ? { accion: datos.accion } : {}),
                ...(datos.activa !== undefined ? { activa: datos.activa } : {}),
            },
        });
        if (actualizada.count !== 1) {
            throw new AppError(
                "REGLA_NO_ENCONTRADA",
                "La regla de automatización no existe.",
                404,
            );
        }
        return prisma.reglaAutomatizacionIA.findUnique({
            where: { id: reglaId },
        });
    }

    async function eliminarRegla(empresaId: string, reglaId: string) {
        const eliminada = await prisma.reglaAutomatizacionIA.deleteMany({
            where: { id: reglaId, empresaId },
        });
        if (eliminada.count !== 1) {
            throw new AppError(
                "REGLA_NO_ENCONTRADA",
                "La regla de automatización no existe.",
                404,
            );
        }
    }

    // ---------- Transferencias y oportunidades ----------

    async function listarTransferencias(
        empresaId: string,
        estado?: string,
    ) {
        return prisma.transferenciaHumanaIA.findMany({
            where: {
                empresaId,
                ...(estado
                    ? {
                          estado:
                              estado as EstadoTransferenciaIA,
                      }
                    : {}),
            },
            orderBy: { creadaEn: "desc" },
            take: 100,
            include: {
                conversacion: {
                    select: {
                        id: true,
                        telefono: true,
                        cliente: {
                            select: { nombre: true, apellido: true },
                        },
                    },
                },
                operador: { select: { nombre: true, apellido: true } },
            },
        });
    }

    async function listarOportunidades(
        empresaId: string,
        estado?: string,
    ) {
        return prisma.oportunidadComercialIA.findMany({
            where: {
                empresaId,
                ...(estado
                    ? { estado: estado as EstadoOportunidadIA }
                    : {}),
            },
            orderBy: { ultimaActividadEn: "desc" },
            take: 100,
            include: {
                cliente: { select: { nombre: true, apellido: true } },
                conversacion: { select: { id: true, telefono: true } },
            },
        });
    }

    async function actualizarOportunidad(
        empresaId: string,
        oportunidadId: string,
        estado: EstadoOportunidadIA,
    ) {
        const actualizada = await prisma.oportunidadComercialIA.updateMany({
            where: { id: oportunidadId, empresaId },
            data: { estado },
        });
        if (actualizada.count !== 1) {
            throw new AppError(
                "OPORTUNIDAD_NO_ENCONTRADA",
                "La oportunidad no existe.",
                404,
            );
        }
    }

    // ---------- Registros y estadísticas ----------

    async function listarEjecuciones(
        empresaId: string,
        filtros: {
            pagina: number;
            limite: number;
            estado?: string | undefined;
        },
    ) {
        const where: Prisma.EjecucionHerramientaIAWhereInput = {
            empresaId,
            ...(filtros.estado
                ? {
                      estado:
                          filtros.estado as EstadoEjecucionHerramientaIA,
                  }
                : {}),
        };
        const [datos, total] = await Promise.all([
            prisma.ejecucionHerramientaIA.findMany({
                where,
                orderBy: { creadaEn: "desc" },
                skip: (filtros.pagina - 1) * filtros.limite,
                take: filtros.limite,
                include: {
                    conversacion: {
                        select: { id: true, telefono: true },
                    },
                },
            }),
            prisma.ejecucionHerramientaIA.count({ where }),
        ]);
        return {
            datos,
            paginacion: {
                pagina: filtros.pagina,
                limite: filtros.limite,
                total,
                totalPaginas: Math.max(1, Math.ceil(total / filtros.limite)),
            },
        };
    }

    async function obtenerEstadisticas(
        empresaId: string,
        periodo: "dia" | "semana" | "mes" = "semana",
    ) {
        const ahora = new Date();
        const desde = new Date(ahora);
        if (periodo === "dia") {
            desde.setUTCHours(0, 0, 0, 0);
        } else if (periodo === "semana") {
            desde.setUTCDate(desde.getUTCDate() - 7);
        } else {
            desde.setUTCMonth(desde.getUTCMonth() - 1);
        }

        const [
            conversaciones,
            mensajesEntrantes,
            ejecuciones,
            pedidosIa,
            transferencias,
            oportunidades,
            productosMasPedidos,
            usoTokens,
            erroresProcesamiento,
        ] = await Promise.all([
            prisma.conversacionIA.count({
                where: { empresaId, ultimaActividadEn: { gte: desde } },
            }),
            prisma.mensajeIA.count({
                where: {
                    empresaId,
                    direccion: "ENTRANTE",
                    creadaEn: { gte: desde },
                },
            }),
            prisma.ejecucionHerramientaIA.count({
                where: { empresaId, creadaEn: { gte: desde } },
            }),
            // Pedidos creados por el asistente: su idempotencyKey empieza por "ia:".
            prisma.pedidoMarketplace.count({
                where: {
                    empresaId,
                    creadaEn: { gte: desde },
                    idempotencyKey: { startsWith: "ia:" },
                },
            }),
            prisma.transferenciaHumanaIA.count({
                where: { empresaId, creadaEn: { gte: desde } },
            }),
            prisma.oportunidadComercialIA.count({
                where: { empresaId, creadaEn: { gte: desde } },
            }),
            prisma.ejecucionHerramientaIA.groupBy({
                by: ["herramienta"],
                where: {
                    empresaId,
                    creadaEn: { gte: desde },
                    estado: "EXITOSA",
                },
                _count: { _all: true },
                orderBy: { _count: { herramienta: "desc" } },
                take: 8,
            }),
            prisma.usoProveedorIA.aggregate({
                where: { empresaId, fecha: { gte: desde } },
                _sum: { tokensEntrada: true, tokensSalida: true },
                _count: { solicitudes: true },
            }),
            prisma.mensajeIA.count({
                where: {
                    empresaId,
                    direccion: "ENTRANTE",
                    errorProcesamiento: { not: null },
                    creadaEn: { gte: desde },
                },
            }),
        ]);

        // Productos más solicitados: se cuentan las líneas de los pedidos IA.
        const pedidos = await prisma.pedidoMarketplace.findMany({
            where: {
                empresaId,
                creadaEn: { gte: desde },
                idempotencyKey: { startsWith: "ia:" },
            },
            select: {
                detalles: { select: { nombre: true, cantidad: true } },
            },
            take: 500,
        });
        const conteoProductos = new Map<string, number>();
        for (const pedido of pedidos) {
            for (const detalle of pedido.detalles) {
                conteoProductos.set(
                    detalle.nombre,
                    (conteoProductos.get(detalle.nombre) ?? 0) +
                        detalle.cantidad,
                );
            }
        }
        const productos = [...conteoProductos.entries()]
            .map(([nombre, cantidad]) => ({ nombre, cantidad }))
            .sort((a, b) => b.cantidad - a.cantidad)
            .slice(0, 8);

        return {
            periodo,
            desde: desde.toISOString(),
            hasta: ahora.toISOString(),
            conversaciones,
            mensajesEntrantes,
            ejecucionesHerramientas: ejecuciones,
            pedidosGenerados: pedidosIa,
            transferenciasHumanas: transferencias,
            oportunidades,
            erroresProcesamiento,
            herramientasMasUsadas: productosMasPedidos,
            productosMasPedidos: productos,
            consumo: {
                tokensEntrada: usoTokens._sum.tokensEntrada ?? 0,
                tokensSalida: usoTokens._sum.tokensSalida ?? 0,
                solicitudes: usoTokens._count.solicitudes,
            },
        };
    }

    return {
        obtenerConfiguracion,
        actualizarConfiguracion,
        obtenerCuentaWhatsapp,
        guardarCuentaWhatsapp,
        verificarWhatsapp,
        generarVerifyToken,
        probarProveedor,
        obtenerUsoProveedores,
        listarConversaciones: listar,
        obtenerDetalleConversacion,
        responderConversacion,
        cambiarEstado,
        listarReglas,
        crearRegla,
        actualizarRegla,
        eliminarRegla,
        listarTransferencias,
        listarOportunidades,
        actualizarOportunidad,
        listarEjecuciones,
        obtenerEstadisticas,
    };
}

export type IaAdminService = ReturnType<typeof createIaAdminService>;
