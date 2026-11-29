import type { PrismaClient } from "@prisma/client";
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
    normalizarTelefonoE164,
    resolverCredencialesTwilio,
    telefonoADigitos,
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
        // Twilio exige plantilla de contenido para mensajes iniciados por
        // la empresa fuera de la ventana de 24 h (error 21654). El SID y
        // las variables dependen del entorno (sandbox/production); si no
        // hay plantilla configurada se intenta texto libre (solo funciona
        // dentro de la ventana de sesión).
        const plantilla = plantillaNotificacionTwilio(
            deps.config,
            texto,
            entrada.plantilla,
        );
        if (plantilla) {
            const envio = await enviarMensajeTwilioTemplate(
                twilio,
                e164,
                plantilla.contentSid,
                plantilla.contentVariables,
            );
            return { canal: "twilio", messageId: envio.sid };
        }
        const envio = await enviarMensajeTwilio(twilio, e164, texto);
        return { canal: "twilio", messageId: envio.sid };
    }

    return null;
}
