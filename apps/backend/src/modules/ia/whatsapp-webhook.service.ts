import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../../config.js";
import { AppError } from "../../errors/app-error.js";
import { descifrarSecreto } from "../comun/cifrado.js";
import { registrarMensajeEntrante } from "./conversacion.service.js";
import { validarFirmaWebhookWhatsapp } from "./whatsapp-cloud.service.js";

/**
 * Webhook de WhatsApp Cloud API (Nexo AI Automation).
 *
 * Meta envía los mensajes entrantes a una única URL; cada payload incluye
 * el phone_number_id del número destino, que identifica a la empresa
 * dueña de la cuenta de WhatsApp configurada en Nexo AI.
 *
 * El endpoint responde 200 de inmediato y el procesamiento del mensaje
 * (LLM + herramientas) ocurre de forma asíncrona en el worker, para no
 * agotar el tiempo de espera de Meta.
 */

const mensajeWhatsappSchema = z.object({
    from: z.string().min(1),
    id: z.string().min(1),
    timestamp: z.string().optional(),
    type: z.string().default("unknown"),
    text: z.object({ body: z.string() }).optional(),
    image: z
        .object({
            id: z.string(),
            mime_type: z.string().optional(),
            caption: z.string().optional(),
        })
        .optional(),
    document: z
        .object({
            id: z.string(),
            mime_type: z.string().optional(),
            filename: z.string().optional(),
            caption: z.string().optional(),
        })
        .optional(),
});

const payloadWebhookSchema = z.object({
    object: z.string().optional(),
    entry: z
        .array(
            z.object({
                id: z.string().optional(),
                changes: z
                    .array(
                        z.object({
                            field: z.string().optional(),
                            value: z
                                .object({
                                    messaging_product: z
                                        .string()
                                        .optional(),
                                    metadata: z
                                        .object({
                                            phone_number_id: z.string(),
                                        })
                                        .optional(),
                                    contacts: z
                                        .array(
                                            z.object({
                                                profile: z
                                                    .object({
                                                        name: z
                                                            .string()
                                                            .optional(),
                                                    })
                                                    .optional(),
                                                wa_id: z.string().optional(),
                                            }),
                                        )
                                        .optional(),
                                    messages: z
                                        .array(mensajeWhatsappSchema)
                                        .optional(),
                                    statuses: z.array(z.unknown()).optional(),
                                })
                                .passthrough(),
                        }),
                    )
                    .optional(),
            }),
        )
        .optional(),
});

export interface MensajeEntranteProcesable {
    mensajeId: string;
    empresaId: string;
}

export interface DependenciasWebhookWhatsapp {
    prisma: PrismaClient;
    config: AppConfig;
    /** Se invoca tras persistir cada mensaje nuevo (fire-and-forget). */
    onMensajeNuevo?: (mensaje: MensajeEntranteProcesable) => void;
}

function extraerContenido(
    mensaje: z.infer<typeof mensajeWhatsappSchema>,
): {
    tipo: string;
    contenido: string;
    metadatos?: Record<string, unknown> | undefined;
} {
    switch (mensaje.type) {
        case "text":
            return {
                tipo: "TEXTO",
                contenido: mensaje.text?.body?.trim() || "[mensaje vacío]",
            };
        case "image":
            return {
                tipo: "IMAGEN",
                contenido:
                    mensaje.image?.caption?.trim() ||
                    "[El cliente envió una imagen]",
                metadatos: mensaje.image
                    ? {
                          mediaId: mensaje.image.id,
                          mimeType: mensaje.image.mime_type,
                      }
                    : undefined,
            };
        case "document":
            return {
                tipo: "DOCUMENTO",
                contenido:
                    mensaje.document?.caption?.trim() ||
                    `[El cliente envió un documento${mensaje.document?.filename ? `: ${mensaje.document.filename}` : ""}]`,
                metadatos: mensaje.document
                    ? {
                          mediaId: mensaje.document.id,
                          mimeType: mensaje.document.mime_type,
                          nombreArchivo: mensaje.document.filename,
                      }
                    : undefined,
            };
        default:
            return {
                tipo: mensaje.type.toUpperCase().slice(0, 20),
                contenido: `[Mensaje de tipo ${mensaje.type} recibido]`,
            };
    }
}

export function createWebhookWhatsappHandler(
    deps: DependenciasWebhookWhatsapp,
) {
    const { prisma, config } = deps;

    /** Verificación del webhook (GET) exigida por Meta al suscribirlo. */
    function verificar(mode: string, token: string, challenge: string) {
        const esperado = config.whatsappWebhookVerifyToken;
        if (!esperado || mode !== "subscribe" || token !== esperado) {
            throw new AppError(
                "WEBHOOK_NO_AUTORIZADO",
                "La verificación del webhook no es válida.",
                403,
            );
        }
        return challenge;
    }

    /**
     * Recepción de eventos (POST). Valida la firma HMAC, persiste los
     * mensajes nuevos y encola su procesamiento. Siempre responde 200
     * salvo firma inválida, para que Meta no reintente en bucle.
     */
    async function recibir(rawBody: Buffer | undefined, firma: string | undefined) {
        if (!rawBody) {
            throw new AppError(
                "WEBHOOK_SIN_CUERPO",
                "El cuerpo del webhook no está disponible.",
                400,
            );
        }
        // La firma usa el app secret global de Meta (WHATSAPP_APP_SECRET).
        // Si la empresa configuró uno propio en su cuenta, también se acepta.
        let firmaValida = validarFirmaWebhookWhatsapp(
            config.whatsappAppSecret,
            rawBody,
            firma,
        );
        if (!firmaValida && !config.whatsappAppSecret) {
            // Sin secreto global configurado no se puede verificar: se
            // rechaza para no aceptar eventos falsificados.
            throw new AppError(
                "WEBHOOK_NO_AUTORIZADO",
                "El webhook de WhatsApp no está configurado (falta WHATSAPP_APP_SECRET).",
                401,
            );
        }
        if (!firmaValida) {
            // Puede tratarse de una app secret distinta por empresa: se
            // intenta con los secretos cifrados de las cuentas registradas.
            const cuentas = await prisma.cuentaWhatsappIA.findMany({
                where: { appSecretCifrado: { not: null } },
                select: { appSecretCifrado: true },
                take: 20,
            });
            for (const cuenta of cuentas) {
                if (!cuenta.appSecretCifrado) continue;
                try {
                    const secreto = descifrarSecreto(
                        cuenta.appSecretCifrado,
                        config.jwtSecret,
                    );
                    if (
                        validarFirmaWebhookWhatsapp(
                            secreto,
                            rawBody,
                            firma,
                        )
                    ) {
                        firmaValida = true;
                        break;
                    }
                } catch {
                    // Secreto ilegible: se ignora y se sigue con el resto.
                }
            }
        }
        if (!firmaValida) {
            throw new AppError(
                "WEBHOOK_FIRMA_INVALIDA",
                "La firma del webhook de WhatsApp no es válida.",
                401,
            );
        }

        let json: unknown;
        try {
            json = JSON.parse(rawBody.toString("utf8"));
        } catch {
            throw new AppError(
                "WEBHOOK_SIN_CUERPO",
                "El cuerpo del webhook no es JSON válido.",
                400,
            );
        }
        const payload = payloadWebhookSchema.safeParse(json);
        if (!payload.success) {
            // Payload con formato inesperado: se acusa recibo igualmente
            // para evitar reintentos innecesarios de Meta.
            return { recibidos: 0 };
        }

        let recibidos = 0;
        for (const entry of payload.data.entry ?? []) {
            for (const change of entry.changes ?? []) {
                if (change.field && change.field !== "messages") continue;
                const phoneNumberId =
                    change.value.metadata?.phone_number_id;
                if (!phoneNumberId) continue;
                const cuenta = await prisma.cuentaWhatsappIA.findFirst({
                    where: { phoneNumberId },
                    select: { empresaId: true, estado: true },
                });
                // Solo se procesan cuentas registradas; si la empresa no
                // configuró Nexo AI, el mensaje se ignora silenciosamente.
                if (!cuenta) continue;

                for (const mensaje of change.value.messages ?? []) {
                    const { tipo, contenido, metadatos } =
                        extraerContenido(mensaje);
                    const registrado = await registrarMensajeEntrante(
                        prisma,
                        cuenta.empresaId,
                        {
                            telefono: mensaje.from,
                            waMessageId: mensaje.id,
                            tipo,
                            contenido,
                            ...(metadatos
                                ? {
                                      metadatos:
                                          metadatos as Prisma.InputJsonValue,
                                  }
                                : {}),
                        },
                    );
                    // Marca de actividad de la cuenta para el panel.
                    await prisma.cuentaWhatsappIA.update({
                        where: { empresaId: cuenta.empresaId },
                        data: { ultimoMensajeEn: new Date() },
                    });
                    if (!registrado.duplicado) {
                        recibidos += 1;
                        deps.onMensajeNuevo?.({
                            mensajeId: registrado.mensajeId,
                            empresaId: registrado.empresaId,
                        });
                    }
                }
            }
        }
        return { recibidos };
    }

    return { verificar, recibir };
}

export type WebhookWhatsappHandler = ReturnType<
    typeof createWebhookWhatsappHandler
>;
