import twilio from "twilio";
import {
    DireccionMensajeWhatsapp,
    EstadoMensajeWhatsapp,
    type PrismaClient,
} from "@prisma/client";
import type { AppConfig } from "../../config.js";
import { AppError } from "../../errors/app-error.js";
import { cifrarSecreto, descifrarSecreto } from "../comun/cifrado.js";
import { normalizarTelefono } from "../comun/telefono.js";

/**
 * Integración con Twilio WhatsApp (Sandbox o producción).
 *
 * Las credenciales pueden vivir en dos sitios:
 * - CuentaTwilioWhatsapp (por empresa, auth token cifrado en BD).
 * - Variables de entorno TWILIO_* como respaldo global para envíos.
 *
 * Los webhooks de Twilio se validan con X-Twilio-Signature usando el auth
 * token de cada cuenta candidata: el token que valida la firma identifica
 * además a la empresa dueña del número.
 */

export interface CredencialesTwilio {
    accountSid: string;
    authToken: string;
    whatsappFrom: string;
    /** "sandbox" | "production" — selecciona el juego de plantillas. */
    entorno?: string | undefined;
}

export interface CuentaTwilioFila {
    id: string;
    empresaId: string;
    accountSid: string;
    authTokenCifrado: string;
    whatsappFrom: string;
    codigoSandbox: string | null;
    entorno: string;
    activa: boolean;
}

const SELECT_CUENTA = {
    id: true,
    empresaId: true,
    accountSid: true,
    authTokenCifrado: true,
    whatsappFrom: true,
    codigoSandbox: true,
    entorno: true,
    activa: true,
} as const;

export function credencialesTwilioDesdeEnv(
    config: AppConfig,
): CredencialesTwilio | null {
    if (
        !config.twilioAccountSid ||
        !config.twilioAuthToken ||
        !config.twilioWhatsappFrom
    ) {
        return null;
    }
    return {
        accountSid: config.twilioAccountSid,
        authToken: config.twilioAuthToken,
        whatsappFrom: config.twilioWhatsappFrom,
        entorno: config.twilioEnvironment,
    };
}

/**
 * Credenciales efectivas de envío para una empresa: primero la cuenta
 * configurada en BD; si no existe o está incompleta, las variables de
 * entorno. Devuelve null cuando no hay forma de enviar.
 */
export async function resolverCredencialesTwilio(
    prisma: PrismaClient,
    config: AppConfig,
    empresaId: string,
): Promise<CredencialesTwilio | null> {
    const cuenta = await prisma.cuentaTwilioWhatsapp.findUnique({
        where: { empresaId },
        select: SELECT_CUENTA,
    });
    if (cuenta?.activa) {
        try {
            return {
                accountSid: cuenta.accountSid,
                authToken: descifrarSecreto(
                    cuenta.authTokenCifrado,
                    config.jwtSecret,
                ),
                whatsappFrom: cuenta.whatsappFrom,
                entorno: cuenta.entorno || config.twilioEnvironment,
            };
        } catch {
            // Token corrupto: se intenta con las credenciales de entorno.
        }
    }
    return credencialesTwilioDesdeEnv(config);
}

/** Credenciales "en crudo" para validar firmas sin exponer el token. */
export async function listarCuentasTwilioActivas(
    prisma: PrismaClient,
): Promise<CuentaTwilioFila[]> {
    return prisma.cuentaTwilioWhatsapp.findMany({
        where: { activa: true },
        select: SELECT_CUENTA,
    });
}

export function cifrarAuthToken(token: string, config: AppConfig): string {
    return cifrarSecreto(token, config.jwtSecret);
}

export function crearClienteTwilio(credenciales: CredencialesTwilio) {
    return twilio(credenciales.accountSid, credenciales.authToken);
}

/**
 * Número en formato E.164 con "+". Acepta el formato que envía Twilio
 * ("whatsapp:+57300123456", "+57300123456", "57300123456").
 */
export function normalizarTelefonoE164(crudo: string): string {
    const limpio = crudo
        .replace(/^whatsapp:/i, "")
        .replace(/[\s().-]/g, "")
        .replace(/^00/, "");
    const digitos = normalizarTelefono(limpio);
    return `+${digitos}`;
}

/** Versión en dígitos (sin "+") para cruzar con Cliente.telefonoNormalizado. */
export function telefonoADigitos(e164: string): string {
    return e164.replace(/^\+/, "");
}

export function formatearDestinoTwilio(e164: string): string {
    // Idempotente: las credenciales pueden guardarse ya con el prefijo
    // "whatsapp:" (p. ej. TWILIO_WHATSAPP_FROM=whatsapp:+1737...).
    return `whatsapp:${e164.replace(/^whatsapp:/i, "")}`;
}

export interface MensajeTwilioEnviado {
    sid: string;
    estado: string;
}

/**
 * Mensaje de texto libre. Solo funciona dentro de la "ventana de sesión"
 * de 24 h tras un mensaje del cliente; fuera de ella Twilio exige una
 * plantilla de contenido (ContentSid) y responde 21654.
 */
export async function enviarMensajeTwilio(
    credenciales: CredencialesTwilio,
    destinoE164: string,
    cuerpo: string,
    statusCallbackUrl?: string,
): Promise<MensajeTwilioEnviado> {
    const cliente = crearClienteTwilio(credenciales);
    const mensaje = await cliente.messages.create({
        from: formatearDestinoTwilio(credenciales.whatsappFrom),
        to: formatearDestinoTwilio(destinoE164),
        body: cuerpo.slice(0, 1600),
        ...(statusCallbackUrl ? { statusCallback: statusCallbackUrl } : {}),
    });
    return { sid: mensaje.sid, estado: mensaje.status };
}

/**
 * Mensaje con plantilla de contenido de Twilio (ContentSid HX…). Necesaria
 * para mensajes iniciados por la empresa fuera de la ventana de 24 h.
 * `variables` rellena los huecos {{1}}, {{2}}… del cuerpo aprobado.
 */
export async function enviarMensajeTwilioTemplate(
    credenciales: CredencialesTwilio,
    destinoE164: string,
    contentSid: string,
    variables: string[] = [],
    statusCallbackUrl?: string,
): Promise<MensajeTwilioEnviado> {
    const cliente = crearClienteTwilio(credenciales);
    // Twilio espera un objeto JSON {"1": valor, "2": valor, ...}, no un
    // array: con array las variables se ignoran y la plantilla sale con
    // sus textos de ejemplo.
    const contentVariables = Object.fromEntries(
        variables.map((valor, indice) => [String(indice + 1), valor]),
    );
    const mensaje = await cliente.messages.create({
        from: formatearDestinoTwilio(credenciales.whatsappFrom),
        to: formatearDestinoTwilio(destinoE164),
        contentSid,
        ...(variables.length > 0 ? { contentVariables: JSON.stringify(contentVariables) } : {}),
        ...(statusCallbackUrl ? { statusCallback: statusCallbackUrl } : {}),
    });
    return { sid: mensaje.sid, estado: mensaje.status };
}

export function mapearEstadoTwilio(
    estado: string,
): EstadoMensajeWhatsapp {
    switch (estado.toLowerCase()) {
        case "delivered":
            return EstadoMensajeWhatsapp.ENTREGADO;
        case "read":
            return EstadoMensajeWhatsapp.LEIDO;
        case "failed":
        case "undelivered":
            return EstadoMensajeWhatsapp.FALLIDO;
        case "sent":
        case "queued":
        case "accepted":
        case "sending":
        case "scheduled":
            return EstadoMensajeWhatsapp.ENVIADO;
        default:
            return EstadoMensajeWhatsapp.ENVIADO;
    }
}

export const DIRECCION_ENTRANTE = DireccionMensajeWhatsapp.ENTRANTE;
export const DIRECCION_SALIENTE = DireccionMensajeWhatsapp.SALIENTE;

/**
 * URL del webhook de estados de entrega derivada de TWILIO_WEBHOOK_URL
 * ("…/api/whatsapp/webhook" → "…/api/whatsapp/status"). Devuelve null si
 * no hay URL pública configurada: sin ella Twilio no puede notificar la
 * entrega y la bandeja quedaría en "ENVIADO" para siempre.
 */
export function urlEstadoTwilio(config: AppConfig): string | null {
    const base = config.twilioWebhookUrl.replace(
        /\/api\/whatsapp\/webhook.*$/,
        "",
    );
    if (!base || base === config.twilioWebhookUrl) return null;
    return `${base}/api/whatsapp/status`;
}

/** true si el error de Twilio es "se requiere ContentSid" (21654): no hay
 * ventana de sesión abierta y el mensaje debe salir por plantilla. */
export function esErrorSinSesion(error: unknown): boolean {
    const codigo = (error as { code?: unknown } | null)?.code;
    return codigo === 21654 || codigo === "21654";
}

export function errorTwilio(
    codigo: string,
    mensaje: string,
    estadoHttp = 400,
): AppError {
    return new AppError(codigo, mensaje, estadoHttp);
}
