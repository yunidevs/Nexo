import type { AppConfig } from "../../config.js";

/**
 * Resolución de plantillas de contenido de Twilio según el entorno.
 *
 * Twilio exige una plantilla aprobada (ContentSid) para todo mensaje
 * iniciado por la empresa fuera de la ventana de atención de 24 h.
 *
 * - `sandbox`: usa las plantillas preaprobadas del Sandbox de Twilio, con
 *   SIDs propios de la cuenta (TWILIO_SANDBOX_*_TEMPLATE_SID) y un número
 *   de variables FIJO definido por Twilio:
 *     · Verification Codes   → "Your {{1}} code is {{2}}"
 *     · Order Notifications  → "Your {{1}} order of {{2}} has shipped and
 *       should be delivered on {{3}}. Details: {{4}}"
 * - `production`: usa plantillas de contenido personalizadas y aprobadas
 *   por Meta (TWILIO_*_TEMPLATE_SID). Convención del proyecto: la plantilla
 *   de notificación recibe el texto completo en {{1}} y la de OTP el
 *   código en {{1}}.
 *
 * Si el SID del entorno activo está vacío se devuelve `null` y el llamador
 * decide (texto libre solo tiene sentido dentro de la ventana de sesión).
 */

export interface PlantillaResuelta {
    contentSid: string;
    contentVariables: string[];
}

/** Datos opcionales que enriquecen la plantilla de pedido del Sandbox. */
export interface DatosNotificacion {
    /** Nombre del pedido/oferta, p. ej. "el pedido #1024". */
    pedido?: string | undefined;
    /** Fecha o plazo de entrega estimado. */
    entrega?: string | undefined;
}

export function plantillaOtpTwilio(
    config: AppConfig,
    codigo: string,
    entorno?: string | undefined,
): PlantillaResuelta | null {
    if ((entorno ?? config.twilioEnvironment) === "sandbox") {
        if (!config.twilioSandboxOtpTemplateSid) return null;
        // "Your {{1}} code is {{2}}"
        return {
            contentSid: config.twilioSandboxOtpTemplateSid,
            contentVariables: ["NexoERP", codigo],
        };
    }
    if (!config.twilioOtpTemplateSid) return null;
    return {
        contentSid: config.twilioOtpTemplateSid,
        contentVariables: [codigo],
    };
}

export function plantillaNotificacionTwilio(
    config: AppConfig,
    texto: string,
    datos: DatosNotificacion = {},
    entorno?: string | undefined,
): PlantillaResuelta | null {
    if ((entorno ?? config.twilioEnvironment) === "sandbox") {
        if (!config.twilioSandboxNotificationTemplateSid) return null;
        // "Your {{1}} order of {{2}} has shipped and should be delivered
        // on {{3}}. Details: {{4}}"
        return {
            contentSid: config.twilioSandboxNotificationTemplateSid,
            contentVariables: [
                "NexoERP",
                datos.pedido ?? "tu pedido",
                datos.entrega ?? "a la brevedad",
                texto.slice(0, 900),
            ],
        };
    }
    if (!config.twilioNotificationTemplateSid) return null;
    return {
        contentSid: config.twilioNotificationTemplateSid,
        contentVariables: [texto],
    };
}
