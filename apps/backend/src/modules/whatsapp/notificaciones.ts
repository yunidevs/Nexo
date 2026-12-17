import {
    DireccionMensajeWhatsapp,
    EstadoMensajeWhatsapp,
    type PrismaClient,
} from "@prisma/client";
import type { AppConfig } from "../../config.js";
import { descifrarSecreto } from "../comun/cifrado.js";
import {
    enviarTextoWhatsapp,
    type CredencialesWhatsappIa,
} from "../ia/whatsapp-cloud.service.js";
import { plantillaNotificacionTwilio } from "./plantillas.js";
import {
    credencialesTwilioDesdeEnv,
    enviarMensajeTwilio,
    enviarMensajeTwilioTemplate,
    esErrorSinSesion,
    normalizarTelefonoE164,
    resolverCredencialesTwilio,
    telefonoADigitos,
    urlEstadoTwilio,
    type CredencialesTwilio,
} from "./twilio.js";

/**
 * Envío de notificaciones WhatsApp con fallback de canal.
 *
 * Orden de preferencia:
 * 1. WhatsApp Cloud API de la empresa (CuentaWhatsappIA, token cifrado).
 * 2. Twilio de la empresa (CuentaTwilioWhatsapp) o credenciales globales
 *    TWILIO_* del entorno.
 *
 * Si `empresaId` es null (p. ej. OTP de checkout, que es público por
 * teléfono) se omite el paso 1 y se usan solo las credenciales globales.
 * Devuelve el canal usado o null si ninguno está configurado.
 */

export type CanalNotificacion = "cloud" | "twilio";

export interface ResultadoNotificacion {
    canal: CanalNotificacion;
    messageId?: string;
}

/**
 * Registra el envío en la bandeja de WhatsApp (ConversacionWhatsapp +
 * MensajeWhatsapp) para que el operador vea el historial y los errores.
 * Best-effort: un fallo de persistencia nunca rompe el envío.
 */
async function registrarSalidaBandeja(
    prisma: PrismaClient,
    entrada: {
        empresaId: string;
        telefonoE164: string;
        cuerpo: string;
        estado: EstadoMensajeWhatsapp;
        twilioMessageSid?: string | undefined;
        codigoError?: string | undefined;
        errorMensaje?: string | undefined;
    },
): Promise<void> {
    try {
        const conversacion = await prisma.conversacionWhatsapp.upsert({
            where: {
                empresaId_telefono: {
                    empresaId: entrada.empresaId,
                    telefono: entrada.telefonoE164,
                },
            },
            create: {
                empresaId: entrada.empresaId,
                telefono: entrada.telefonoE164,
                ultimoMensaje: entrada.cuerpo.slice(0, 500),
                ultimoMensajeEn: new Date(),
            },
            update: {
                ultimoMensaje: entrada.cuerpo.slice(0, 500),
                ultimoMensajeEn: new Date(),
            },
            select: { id: true },
        });
        await prisma.mensajeWhatsapp.create({
            data: {
                empresaId: entrada.empresaId,
                conversacionId: conversacion.id,
                twilioMessageSid: entrada.twilioMessageSid ?? null,
                direccion: DireccionMensajeWhatsapp.SALIENTE,
                cuerpo: entrada.cuerpo.slice(0, 4000),
                estado: entrada.estado,
                codigoError: entrada.codigoError ?? null,
                errorMensaje: entrada.errorMensaje ?? null,
            },
        });
    } catch {
        // La notificación ya se envió (o falló en Twilio); el registro es
        // informativo y no debe propagarse como error.
    }
}

async function credencialesCloudEmpresa(
    prisma: PrismaClient,
    config: AppConfig,
    empresaId: string,
): Promise<CredencialesWhatsappIa | null> {
    const cuenta = await prisma.cuentaWhatsappIA.findUnique({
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
                config.jwtSecret,
            ),
            appSecret: cuenta.appSecretCifrado
                ? descifrarSecreto(
                      cuenta.appSecretCifrado,
                      config.jwtSecret,
                  )
                : null,
        };
    } catch {
        return null;
    }
}

function credencialesCloudEnv(config: AppConfig): CredencialesWhatsappIa | null {
    if (!config.whatsappAccessToken || !config.whatsappPhoneNumberId) {
        return null;
    }
    return {
        phoneNumberId: config.whatsappPhoneNumberId,
        accessToken: config.whatsappAccessToken,
        appSecret: config.whatsappAppSecret || null,
    };
}

const CODIGO_PAIS: Record<string, string> = {
    UY: "598",
    AR: "54",
    BR: "55",
    CL: "56",
    MX: "52",
    CO: "57",
    PE: "51",
    PY: "595",
    BO: "591",
    EC: "593",
    VE: "58",
    ES: "34",
    PT: "351",
    US: "1",
};

/**
 * Normaliza el teléfono a dígitos E.164. Los números locales sin código de
 * país (p. ej. "095 227 806" en Uruguay) reciben el prefijo del país de la
 * empresa; los que ya traen código internacional se respetan.
 */
async function resolverDigitosE164(
    prisma: PrismaClient,
    empresaId: string | null,
    telefono: string,
): Promise<string> {
    let digitos: string;
    try {
        digitos = telefonoADigitos(normalizarTelefonoE164(telefono));
    } catch {
        // Fallback: solo dígitos, por si el formato es local con separadores.
        digitos = telefono.replace(/\D/g, "");
    }
    if (!digitos) return "";
    if (empresaId) {
        const empresa = await prisma.empresa.findUnique({
            where: { id: empresaId },
            select: { pais: true },
        });
        const pais = empresa?.pais ?? "";
        const prefijo = CODIGO_PAIS[pais];
        // Uruguay: el formato local antepone 0 ("095 227 806"); el formato
        // internacional es +598 95 227 806, sin el cero troncal.
        if (pais === "UY" && digitos.startsWith("0")) {
            digitos = digitos.slice(1);
        }
        // Número local (sin código de país): longitud corta → anteponer el
        // código del país de la empresa cuando se conoce.
        if (prefijo && digitos.length <= 9 && !digitos.startsWith(prefijo)) {
            digitos = `${prefijo}${digitos}`;
        }
    }
    return digitos;
}

export async function enviarNotificacionWhatsapp(
    deps: {
        prisma: PrismaClient;
        config: AppConfig;
        fetcher?: typeof fetch | undefined;
    },
    entrada: {
        empresaId: string | null;
        telefono: string;
        texto: string;
        /** Datos extra para la plantilla de pedido del Sandbox. */
        plantilla?: { pedido?: string; entrega?: string } | undefined;
    },
): Promise<ResultadoNotificacion | null> {
    const digitos = await resolverDigitosE164(
        deps.prisma,
        entrada.empresaId,
        entrada.telefono,
    );
    if (!digitos) return null;
    const texto = entrada.texto.slice(0, 4000);

    // 1) Cloud API: cuenta de la empresa o credenciales globales de env.
    const cloud = entrada.empresaId
        ? ((await credencialesCloudEmpresa(
              deps.prisma,
              deps.config,
              entrada.empresaId,
          )) ?? credencialesCloudEnv(deps.config))
        : credencialesCloudEnv(deps.config);
    if (cloud) {
        const envio = await enviarTextoWhatsapp(
            deps.config,
            cloud,
            digitos,
            texto,
            deps.fetcher,
        );
        return { canal: "cloud", messageId: envio.waMessageId };
    }

    // 2) Twilio: cuenta de la empresa o credenciales globales de env.
    const twilio: CredencialesTwilio | null = entrada.empresaId
        ? await resolverCredencialesTwilio(
              deps.prisma,
              deps.config,
              entrada.empresaId,
          )
        : credencialesTwilioDesdeEnv(deps.config);
    if (twilio) {
        const e164 = `+${digitos}`;
        const statusCallback = urlEstadoTwilio(deps.config) ?? undefined;
        // Primero se intenta texto libre: dentro de la ventana de sesión de
        // 24 h (el cliente escribió antes) Twilio acepta el cuerpo real del
        // mensaje. Si lo rechaza con 21654 (sin sesión) y hay plantilla
        // configurada, se cae a la plantilla del entorno activo.
        const plantilla = plantillaNotificacionTwilio(
            deps.config,
            texto,
            entrada.plantilla,
            twilio.entorno,
        );
        const registrarFallo = async (error: unknown) => {
            if (entrada.empresaId) {
                await registrarSalidaBandeja(deps.prisma, {
                    empresaId: entrada.empresaId,
                    telefonoE164: e164,
                    cuerpo: texto,
                    estado: EstadoMensajeWhatsapp.FALLIDO,
                    errorMensaje:
                        error instanceof Error
                            ? error.message.slice(0, 300)
                            : String(error).slice(0, 300),
                });
            }
        };
        try {
            const envio = await enviarMensajeTwilio(
                twilio,
                e164,
                texto,
                statusCallback,
            );
            if (entrada.empresaId) {
                await registrarSalidaBandeja(deps.prisma, {
                    empresaId: entrada.empresaId,
                    telefonoE164: e164,
                    cuerpo: texto,
                    estado: EstadoMensajeWhatsapp.ENVIADO,
                    twilioMessageSid: envio.sid,
                });
            }
            return { canal: "twilio", messageId: envio.sid };
        } catch (error) {
            if (!plantilla || !esErrorSinSesion(error)) {
                await registrarFallo(error);
                throw error;
            }
            // Sin ventana de sesión: reintento obligatorio por plantilla.
        }
        try {
            const envio = await enviarMensajeTwilioTemplate(
                twilio,
                e164,
                plantilla!.contentSid,
                plantilla!.contentVariables,
                statusCallback,
            );
            if (entrada.empresaId) {
                await registrarSalidaBandeja(deps.prisma, {
                    empresaId: entrada.empresaId,
                    telefonoE164: e164,
                    cuerpo: texto,
                    estado: EstadoMensajeWhatsapp.ENVIADO,
                    twilioMessageSid: envio.sid,
                });
            }
            return { canal: "twilio", messageId: envio.sid };
        } catch (error) {
            await registrarFallo(error);
            throw error;
        }
    }

    return null;
}
