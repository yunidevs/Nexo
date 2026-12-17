import {
    CanalConversacionIA,
    EstadoConversacionWhatsapp,
    EstadoMensajeWhatsapp,
    Prisma,
    type PrismaClient,
} from "@prisma/client";
import type { Request } from "express";
import twilio from "twilio";
import type { AppConfig } from "../../config.js";
import { AppError } from "../../errors/app-error.js";
import { descifrarSecreto } from "../comun/cifrado.js";
import {
    cifrarAuthToken,
    enviarMensajeTwilio,
    enviarMensajeTwilioTemplate,
    listarCuentasTwilioActivas,
    mapearEstadoTwilio,
    normalizarTelefonoE164,
    resolverCredencialesTwilio,
    telefonoADigitos,
    urlEstadoTwilio,
} from "./twilio.js";
import { plantillaNotificacionTwilio } from "./plantillas.js";
import {
    obtenerOCrearConversacion as obtenerOCrearConversacionIa,
    registrarMensajeEntrante as registrarMensajeEntranteIa,
    registrarMensajeSaliente as registrarMensajeSalienteIa,
} from "../ia/conversacion.service.js";

/**
 * Bandeja de WhatsApp vía Twilio: conversaciones, mensajes, cuenta por
 * empresa y procesamiento de webhooks (mensajes entrantes + estados).
 *
 * Cada mensaje entrante se guarda en dos sitios con propósitos distintos:
 * - MensajeWhatsapp/ConversacionWhatsapp → bandeja del operador.
 * - MensajeIA/ConversacionIA (canal TWILIO) → pipeline del asistente IA,
 *   que responde por el mismo canal Twilio si está activo.
 */

export interface DependenciasWhatsapp {
    prisma: PrismaClient;
    config: AppConfig;
    /** Se invoca tras persistir un mensaje entrante para que el
     *  asistente lo procese de forma asíncrona. */
    onMensajeEntranteIa?: (mensajeId: string) => void;
}

const SELECT_CONVERSACION = {
    id: true,
    telefono: true,
    ultimoMensaje: true,
    ultimoMensajeEn: true,
    noLeidos: true,
    estado: true,
    creadaEn: true,
    clienteId: true,
    cliente: { select: { id: true, nombre: true, apellido: true, correo: true } },
} satisfies Prisma.ConversacionWhatsappSelect;

function mapearConversacion(fila: Prisma.ConversacionWhatsappGetPayload<{ select: typeof SELECT_CONVERSACION }>) {
    return {
        id: fila.id,
        telefono: fila.telefono,
        ultimoMensaje: fila.ultimoMensaje,
        ultimoMensajeEn: fila.ultimoMensajeEn,
        noLeidos: fila.noLeidos,
        estado: fila.estado,
        creadaEn: fila.creadaEn,
        cliente: fila.cliente
            ? {
                  id: fila.cliente.id,
                  nombre: `${fila.cliente.nombre} ${fila.cliente.apellido ?? ""}`.trim(),
                  correo: fila.cliente.correo,
              }
            : null,
    };
}

function urlWebhookFirmada(
    req: Request,
    config: AppConfig,
    ruta: string,
): string[] {
    const urls = new Set<string>();
    if (config.twilioWebhookUrl) {
        urls.add(`${config.twilioWebhookUrl}${ruta}`);
    }
    const proto =
        (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0] ??
        req.protocol;
    const host =
        (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0] ??
        req.get("host") ??
        "localhost";
    urls.add(`${proto}://${host}${ruta}`);
    urls.add(`${proto}://${req.get("host") ?? "localhost"}${ruta}`);
    return [...urls];
}

/**
 * Valida X-Twilio-Signature probando el auth token de cada cuenta activa
 * y de las credenciales de entorno. Devuelve la cuenta que validó (o null
 * si fue el token de entorno) junto con la empresa resuelta.
 */
async function validarYResolverCuenta(
    deps: DependenciasWhatsapp,
    req: Request,
    ruta: string,
): Promise<{ empresaId: string; authToken: string } | null> {
    const signature = req.header("x-twilio-signature");
    if (!signature) return null;
    const params =
        (req.body as Record<string, unknown> | undefined) ?? {};
    const parametros = Object.fromEntries(
        Object.entries(params).map(([k, v]) => [
            k,
            typeof v === "string" ? v : String(v ?? ""),
        ]),
    );

    const cuentas = await listarCuentasTwilioActivas(deps.prisma);
    for (const cuenta of cuentas) {
        let authToken: string;
        try {
            authToken = descifrarSecreto(
                cuenta.authTokenCifrado,
                deps.config.jwtSecret,
            );
        } catch {
            continue;
        }
        for (const url of urlWebhookFirmada(req, deps.config, ruta)) {
            if (
                twilio.validateRequest(
                    authToken,
                    signature,
                    url,
                    parametros,
                )
            ) {
                return { empresaId: cuenta.empresaId, authToken };
            }
        }
    }

    // Respaldo: credenciales globales de entorno.
    if (deps.config.twilioAuthToken) {
        for (const url of urlWebhookFirmada(req, deps.config, ruta)) {
            if (
                twilio.validateRequest(
                    deps.config.twilioAuthToken,
                    signature,
                    url,
                    parametros,
                )
            ) {
                // Con credenciales globales no hay empresa implícita: se
                // resuelve por el número destino si hay una única cuenta
                // configurada con ese whatsappFrom.
                const to =
                    typeof params["To"] === "string" ? params["To"] : "";
                const destino = normalizarTelefonoSeguro(to);
                const candidatas = cuentas.filter(
                    (c) =>
                        telefonoADigitos(c.whatsappFrom) === destino ||
                        c.whatsappFrom === to,
                );
                if (candidatas.length === 1) {
                    return {
                        empresaId: candidatas[0]!.empresaId,
                        authToken: deps.config.twilioAuthToken,
                    };
                }
                return null;
            }
        }
    }
    return null;
}

function normalizarTelefonoSeguro(crudo: string): string {
    try {
        return telefonoADigitos(normalizarTelefonoE164(crudo));
    } catch {
        return "";
    }
}

export function createWhatsappService(deps: DependenciasWhatsapp) {
    const { prisma, config } = deps;

    // ---------- Bandeja del operador ----------

    async function listarConversaciones(
        empresaId: string,
        busqueda: string,
        pagina: number,
        limite: number,
    ) {
        const filtro = busqueda.trim();
        const where: Prisma.ConversacionWhatsappWhereInput = {
            empresaId,
            ...(filtro
                ? {
                      OR: [
                          { telefono: { contains: filtro } },
                          {
                              cliente: {
                                  OR: [
                                      {
                                          nombre: {
                                              contains: filtro,
                                              mode: "insensitive",
                                          },
                                      },
                                      {
                                          apellido: {
                                              contains: filtro,
                                              mode: "insensitive",
                                          },
                                      },
                                  ],
                              },
                          },
                      ],
                  }
                : {}),
        };
        const [datos, total] = await Promise.all([
            prisma.conversacionWhatsapp.findMany({
                where,
                select: SELECT_CONVERSACION,
                orderBy: { ultimoMensajeEn: "desc" },
                skip: (pagina - 1) * limite,
                take: limite,
            }),
            prisma.conversacionWhatsapp.count({ where }),
        ]);
        return {
            datos: datos.map(mapearConversacion),
            paginacion: {
                pagina,
                limite,
                total,
                totalPaginas: Math.max(1, Math.ceil(total / limite)),
            },
        };
    }

    async function obtenerConversacion(empresaId: string, id: string) {
        const conversacion = await prisma.conversacionWhatsapp.findFirst({
            where: { id, empresaId },
            select: {
                ...SELECT_CONVERSACION,
                mensajes: {
                    orderBy: { creadaEn: "asc" },
                    take: 200,
                    select: {
                        id: true,
                        direccion: true,
                        tipo: true,
                        cuerpo: true,
                        estado: true,
                        codigoError: true,
                        errorMensaje: true,
                        twilioMessageSid: true,
                        mediaUrl: true,
                        creadaEn: true,
                    },
                },
            },
        });
        if (!conversacion) {
            throw new AppError(
                "CONVERSACION_NO_ENCONTRADA",
                "La conversación no existe.",
                404,
            );
        }
        return {
            ...mapearConversacion(conversacion),
            mensajes: conversacion.mensajes,
        };
    }

    async function marcarLeida(empresaId: string, id: string) {
        const actualizada = await prisma.conversacionWhatsapp.updateMany({
            where: { id, empresaId },
            data: { noLeidos: 0 },
        });
        if (actualizada.count === 0) {
            throw new AppError(
                "CONVERSACION_NO_ENCONTRADA",
                "La conversación no existe.",
                404,
            );
        }
    }

    async function actualizarConversacion(
        empresaId: string,
        id: string,
        cambios: {
            estado?: EstadoConversacionWhatsapp | undefined;
            clienteId?: string | null | undefined;
        },
    ) {
        if (cambios.clienteId) {
            const cliente = await prisma.cliente.findFirst({
                where: { id: cambios.clienteId, empresaId },
                select: { id: true },
            });
            if (!cliente) {
                throw new AppError(
                    "CLIENTE_NO_ENCONTRADO",
                    "El cliente no existe en esta empresa.",
                    404,
                );
            }
        }
        const actualizada = await prisma.conversacionWhatsapp.updateMany({
            where: { id, empresaId },
            data: {
                ...(cambios.estado ? { estado: cambios.estado } : {}),
                ...(cambios.clienteId !== undefined
                    ? { clienteId: cambios.clienteId }
                    : {}),
            },
        });
        if (actualizada.count === 0) {
            throw new AppError(
                "CONVERSACION_NO_ENCONTRADA",
                "La conversación no existe.",
                404,
            );
        }
    }

    async function enviarMensaje(
        empresaId: string,
        conversacionId: string,
        cuerpo: string,
    ) {
        const texto = cuerpo.trim();
        if (!texto) {
            throw new AppError(
                "MENSAJE_VACIO",
                "El mensaje no puede estar vacío.",
                400,
            );
        }
        const conversacion = await prisma.conversacionWhatsapp.findFirst({
            where: { id: conversacionId, empresaId },
            select: { id: true, telefono: true },
        });
        if (!conversacion) {
            throw new AppError(
                "CONVERSACION_NO_ENCONTRADA",
                "La conversación no existe.",
                404,
            );
        }
        const credenciales = await resolverCredencialesTwilio(
            prisma,
            config,
            empresaId,
        );
        if (!credenciales) {
            throw new AppError(
                "TWILIO_NO_CONFIGURADO",
                "Configura las credenciales de Twilio en Ajustes → WhatsApp.",
                400,
            );
        }

        // Se persiste primero como ENVIADO; si Twilio falla se marca
        // FALLIDO con el código de error para que el operador lo vea.
        const mensaje = await prisma.mensajeWhatsapp.create({
            data: {
                empresaId,
                conversacionId: conversacion.id,
                direccion: "SALIENTE",
                tipo: "TEXTO",
                cuerpo: texto.slice(0, 4000),
                estado: EstadoMensajeWhatsapp.ENVIADO,
            },
            select: { id: true },
        });

        let envio: { sid: string; estado: string };
        try {
            envio = await enviarMensajeTwilio(
                credenciales,
                conversacion.telefono,
                texto,
                urlEstadoTwilio(config) ?? undefined,
            );
        } catch (error) {
            const detalle =
                error instanceof Error ? error.message : String(error);
            await prisma.mensajeWhatsapp.update({
                where: { id: mensaje.id },
                data: {
                    estado: EstadoMensajeWhatsapp.FALLIDO,
                    errorMensaje: detalle.slice(0, 300),
                },
            });
            await prisma.cuentaTwilioWhatsapp
                .updateMany({
                    where: { empresaId },
                    data: { ultimoError: detalle.slice(0, 500) },
                })
                .catch(() => {});
            throw new AppError(
                "ENVIO_FALLIDO",
                "No se pudo enviar el mensaje por WhatsApp.",
                502,
            );
        }

        await prisma.$transaction([
            prisma.mensajeWhatsapp.update({
                where: { id: mensaje.id },
                data: {
                    twilioMessageSid: envio.sid,
                    estado: mapearEstadoTwilio(envio.estado),
                },
            }),
            prisma.conversacionWhatsapp.update({
                where: { id: conversacion.id },
                data: {
                    ultimoMensaje: texto.slice(0, 500),
                    ultimoMensajeEn: new Date(),
                },
            }),
        ]);

        // Espejo en la conversación del asistente IA (canal TWILIO) para
        // que el contexto del bot incluya las respuestas del operador.
        try {
            const conversacionIa =
                await obtenerOCrearConversacionIa(
                    prisma,
                    empresaId,
                    telefonoADigitos(conversacion.telefono),
                    CanalConversacionIA.TWILIO,
                );
            await registrarMensajeSalienteIa(
                prisma,
                empresaId,
                conversacionIa.id,
                {
                    contenido: texto,
                    waMessageId: envio.sid,
                },
            );
        } catch {
            // El espejo es best-effort: no bloquea la respuesta al operador.
        }

        return { id: mensaje.id, twilioMessageSid: envio.sid };
    }

    // ---------- Cuenta por empresa ----------

    async function obtenerCuenta(empresaId: string) {
        const cuenta = await prisma.cuentaTwilioWhatsapp.findUnique({
            where: { empresaId },
            select: {
                accountSid: true,
                whatsappFrom: true,
                codigoSandbox: true,
                entorno: true,
                activa: true,
                ultimoError: true,
                ultimaVerificacionEn: true,
                authTokenCifrado: true,
            },
        });
        return {
            configurada:
                Boolean(cuenta?.activa && cuenta.accountSid) ||
                Boolean(
                    config.twilioAccountSid &&
                        config.twilioAuthToken &&
                        config.twilioWhatsappFrom,
                ),
            origen:
                cuenta?.activa && cuenta.accountSid
                    ? "empresa"
                    : config.twilioAccountSid || config.twilioWhatsappFrom
                      ? "entorno"
                      : "ninguna",
            cuenta: cuenta
                ? {
                      accountSid: cuenta.accountSid,
                      whatsappFrom: cuenta.whatsappFrom,
                      codigoSandbox: cuenta.codigoSandbox,
                      entorno: cuenta.entorno,
                      activa: cuenta.activa,
                      ultimoError: cuenta.ultimoError,
                      ultimaVerificacionEn: cuenta.ultimaVerificacionEn,
                      authTokenEnmascarado: cuenta.authTokenCifrado
                          ? `••••${cuenta.authTokenCifrado.slice(-4)}`
                          : null,
                  }
                : null,
            entorno: {
                modo: config.twilioEnvironment,
                accountSidEnmascarado: config.twilioAccountSid
                    ? `••••${config.twilioAccountSid.slice(-4)}`
                    : null,
                whatsappFrom: config.twilioWhatsappFrom || null,
                webhookUrl: config.twilioWebhookUrl || null,
            },
        };
    }

    async function guardarCuenta(
        empresaId: string,
        entrada: {
            accountSid?: string | undefined;
            authToken?: string | undefined;
            whatsappFrom?: string | undefined;
            codigoSandbox?: string | null | undefined;
            entorno?: "sandbox" | "production" | undefined;
            activa?: boolean | undefined;
        },
    ) {
        const existente = await prisma.cuentaTwilioWhatsapp.findUnique({
            where: { empresaId },
            select: {
                id: true,
                authTokenCifrado: true,
                entorno: true,
            },
        });
        const authTokenCifrado = entrada.authToken
            ? cifrarAuthToken(entrada.authToken, config)
            : (existente?.authTokenCifrado ?? "");
        if (!authTokenCifrado) {
            throw new AppError(
                "AUTH_TOKEN_REQUERIDO",
                "El Auth Token de Twilio es obligatorio.",
                400,
            );
        }
        const datos = {
            accountSid: entrada.accountSid ?? "",
            authTokenCifrado,
            whatsappFrom: normalizarWhatsappFrom(
                entrada.whatsappFrom ??
                    (existente ? "" : config.twilioWhatsappFrom),
            ),
            codigoSandbox:
                entrada.codigoSandbox === undefined
                    ? null
                    : entrada.codigoSandbox,
            entorno:
                entrada.entorno ?? existente?.entorno ?? "sandbox",
            activa: entrada.activa ?? true,
        };
        if (!datos.accountSid || !datos.whatsappFrom) {
            throw new AppError(
                "CREDENCIALES_INCOMPLETAS",
                "Account SID y número de WhatsApp son obligatorios.",
                400,
            );
        }
        await prisma.cuentaTwilioWhatsapp.upsert({
            where: { empresaId },
            create: { empresaId, ...datos },
            update: datos,
        });
        return obtenerCuenta(empresaId);
    }

    async function verificarCuenta(empresaId: string) {
        const credenciales = await resolverCredencialesTwilio(
            prisma,
            config,
            empresaId,
        );
        if (!credenciales) {
            throw new AppError(
                "TWILIO_NO_CONFIGURADO",
                "No hay credenciales de Twilio configuradas.",
                400,
            );
        }
        try {
            const cliente = twilio(
                credenciales.accountSid,
                credenciales.authToken,
            );
            await cliente.api.v2010
                .accounts(credenciales.accountSid)
                .fetch();
            await prisma.cuentaTwilioWhatsapp
                .updateMany({
                    where: { empresaId },
                    data: {
                        ultimoError: null,
                        ultimaVerificacionEn: new Date(),
                    },
                })
                .catch(() => {});
            return { ok: true, detalle: "Credenciales válidas." };
        } catch (error) {
            const detalle =
                error instanceof Error ? error.message : String(error);
            await prisma.cuentaTwilioWhatsapp
                .updateMany({
                    where: { empresaId },
                    data: { ultimoError: detalle.slice(0, 500) },
                })
                .catch(() => {});
            return { ok: false, detalle: "No se pudo validar la cuenta." };
        }
    }

    // ---------- Webhooks públicos (firma Twilio) ----------

    async function procesarWebhookEntrante(
        req: Request,
    ): Promise<{ recibido: boolean }> {
        const resuelta = await validarYResolverCuenta(
            deps,
            req,
            "/api/whatsapp/webhook",
        );
        if (!resuelta) {
            throw new AppError(
                "FIRMA_INVALIDA",
                "La firma del webhook no es válida.",
                403,
            );
        }
        const params = req.body as Record<string, string>;
        // Mensajes de estado también pueden llegar al webhook principal.
        if (params["MessageStatus"] || params["SmsStatus"]) {
            await procesarEstadoInterno(resuelta.empresaId, params);
            return { recibido: true };
        }
        const messageSid = params["MessageSid"] ?? params["SmsMessageSid"];
        const from = params["From"];
        if (!messageSid || !from) return { recibido: true };

        // Solo procesamos mensajes entrantes (no los que envía la API).
        const cuenta = await prisma.cuentaTwilioWhatsapp.findUnique({
            where: { empresaId: resuelta.empresaId },
            select: { whatsappFrom: true },
        });
        const remitentesPropios = new Set<string>();
        if (cuenta?.whatsappFrom) {
            remitentesPropios.add(normalizarTelefonoSeguro(cuenta.whatsappFrom));
        }
        remitentesPropios.add(normalizarTelefonoSeguro(config.twilioWhatsappFrom));
        if (remitentesPropios.has(normalizarTelefonoSeguro(from))) {
            return { recibido: true };
        }

        const e164 = normalizarTelefonoE164(from);
        const digitos = telefonoADigitos(e164);
        const cuerpo = (params["Body"] ?? "").slice(0, 4000);
        const numMedia = Number(params["NumMedia"] ?? "0");
        const mediaUrl =
            numMedia > 0 && params["MediaUrl0"]
                ? String(params["MediaUrl0"]).slice(0, 1000)
                : null;
        const tipo = mediaUrl ? "IMAGEN" : "TEXTO";
        const contenido = cuerpo || (mediaUrl ? "[mensaje con archivo]" : "");

        // 1) Bandeja del operador.
        const conversacion = await upsertConversacionEntrante(
            resuelta.empresaId,
            e164,
            digitos,
        );
        try {
            await prisma.mensajeWhatsapp.create({
                data: {
                    empresaId: resuelta.empresaId,
                    conversacionId: conversacion.id,
                    twilioMessageSid: messageSid,
                    direccion: "ENTRANTE",
                    tipo,
                    cuerpo: contenido,
                    estado: EstadoMensajeWhatsapp.RECIBIDO,
                    mediaUrl,
                },
                select: { id: true },
            });
            await prisma.conversacionWhatsapp.update({
                where: { id: conversacion.id },
                data: {
                    ultimoMensaje: contenido.slice(0, 500),
                    ultimoMensajeEn: new Date(),
                    noLeidos: { increment: 1 },
                },
            });
        } catch (error) {
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === "P2002"
            ) {
                return { recibido: true }; // reintento del webhook
            }
            throw error;
        }

        // 2) Puente con el asistente IA (canal TWILIO). Solo si la empresa
        //    tiene el asistente activo; si no, queda para el operador.
        try {
            const configIa = await prisma.configuracionAsistenteIA.findUnique({
                where: { empresaId: resuelta.empresaId },
                select: { activo: true },
            });
            if (configIa?.activo) {
                const registrado = await registrarMensajeEntranteIa(
                    prisma,
                    resuelta.empresaId,
                    {
                        telefono: digitos,
                        waMessageId: messageSid,
                        tipo,
                        contenido,
                        metadatos: mediaUrl
                            ? { mediaUrl, proveedor: "twilio" }
                            : { proveedor: "twilio" },
                    },
                    CanalConversacionIA.TWILIO,
                );
                if (!registrado.duplicado) {
                    deps.onMensajeEntranteIa?.(registrado.mensajeId);
                }
            }
        } catch (error) {
            console.error(
                JSON.stringify({
                    nivel: "error",
                    mensaje: "whatsapp_puente_ia_fallido",
                    detalle:
                        error instanceof Error
                            ? error.message
                            : String(error),
                }),
            );
        }
        return { recibido: true };
    }

    async function procesarWebhookEstado(
        req: Request,
    ): Promise<{ recibido: boolean }> {
        const resuelta = await validarYResolverCuenta(
            deps,
            req,
            "/api/whatsapp/status",
        );
        if (!resuelta) {
            throw new AppError(
                "FIRMA_INVALIDA",
                "La firma del webhook no es válida.",
                403,
            );
        }
        const params = req.body as Record<string, string>;
        await procesarEstadoInterno(resuelta.empresaId, params);
        return { recibido: true };
    }

    async function procesarEstadoInterno(
        empresaId: string,
        params: Record<string, string>,
    ) {
        const sid = params["MessageSid"] ?? params["SmsMessageSid"];
        const estado = params["MessageStatus"] ?? params["SmsStatus"];
        if (!sid || !estado) return;
        const mensaje = await prisma.mensajeWhatsapp.findFirst({
            where: { empresaId, twilioMessageSid: sid },
            select: { id: true },
        });
        if (!mensaje) return;
        const nuevoEstado = mapearEstadoTwilio(estado);
        const errorCode = params["ErrorCode"];
        await prisma.mensajeWhatsapp.update({
            where: { id: mensaje.id },
            data: {
                estado: nuevoEstado,
                ...(errorCode
                    ? {
                          codigoError: String(errorCode).slice(0, 20),
                          errorMensaje: (
                              params["ErrorMessage"] ?? ""
                          ).slice(0, 300),
                      }
                    : {}),
            },
        });
    }

    async function upsertConversacionEntrante(
        empresaId: string,
        e164: string,
        digitos: string,
    ) {
        const cliente = await prisma.cliente.findFirst({
            where: { empresaId, telefonoNormalizado: digitos, activo: true },
            select: { id: true },
        });
        return prisma.conversacionWhatsapp.upsert({
            where: {
                empresaId_telefono: { empresaId, telefono: e164 },
            },
            create: {
                empresaId,
                telefono: e164,
                clienteId: cliente?.id ?? null,
                estado: EstadoConversacionWhatsapp.ABIERTA,
            },
            update: {
                ...(cliente ? { clienteId: cliente.id } : {}),
                // Si el cliente fue desvinculado a mano, no lo tocamos.
            },
            select: { id: true },
        });
    }

    /**
     * Envía un mensaje de prueba con las credenciales efectivas de la
     * empresa (cuenta propia o variables de entorno). Usa la plantilla de
     * notificación configurada para el entorno activo; si no hay, intenta
     * texto libre (solo funciona dentro de la ventana de 24 h).
     */
    async function probarEnvio(empresaId: string, telefono: string) {
        const credenciales = await resolverCredencialesTwilio(
            prisma,
            config,
            empresaId,
        );
        if (!credenciales) {
            throw new AppError(
                "TWILIO_NO_CONFIGURADO",
                "No hay credenciales de Twilio configuradas.",
                400,
            );
        }
        const e164 = normalizarTelefonoE164(telefono);
        const texto =
            "Mensaje de prueba de NexoERP: la integración de WhatsApp con Twilio está funcionando.";
        try {
            const plantilla = plantillaNotificacionTwilio(
                config,
                texto,
                { pedido: "#PRUEBA", entrega: "conexión verificada" },
                credenciales.entorno,
            );
            const envio = plantilla
                ? await enviarMensajeTwilioTemplate(
                      credenciales,
                      e164,
                      plantilla.contentSid,
                      plantilla.contentVariables,
                      urlEstadoTwilio(config) ?? undefined,
                  )
                : await enviarMensajeTwilio(
                      credenciales,
                      e164,
                      texto,
                      urlEstadoTwilio(config) ?? undefined,
                  );
            return { ok: true, detalle: `Mensaje enviado (${envio.sid}).` };
        } catch (error) {
            const detalle =
                error instanceof Error ? error.message : String(error);
            await prisma.cuentaTwilioWhatsapp
                .updateMany({
                    where: { empresaId },
                    data: { ultimoError: detalle.slice(0, 500) },
                })
                .catch(() => {});
            return { ok: false, detalle: detalle.slice(0, 300) };
        }
    }

    return {
        listarConversaciones,
        obtenerConversacion,
        marcarLeida,
        actualizarConversacion,
        enviarMensaje,
        obtenerCuenta,
        guardarCuenta,
        verificarCuenta,
        probarEnvio,
        procesarWebhookEntrante,
        procesarWebhookEstado,
    };
}

export type WhatsappService = ReturnType<typeof createWhatsappService>;

function normalizarWhatsappFrom(crudo: string): string {
    if (!crudo) return "";
    try {
        return normalizarTelefonoE164(crudo);
    } catch {
        return crudo.trim();
    }
}
