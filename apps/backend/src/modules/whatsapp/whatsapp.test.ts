import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import type { PrismaClient } from "@prisma/client";
import twilio from "twilio";
import type { AppConfig } from "../../config.js";
import { cifrarSecreto } from "../comun/cifrado.js";
import {
    EstadoMensajeWhatsapp,
} from "@prisma/client";
import {
    formatearDestinoTwilio,
    mapearEstadoTwilio,
    normalizarTelefonoE164,
    resolverCredencialesTwilio,
    telefonoADigitos,
} from "./twilio.js";

const JWT_SECRETO = "secreto-de-prueba-de-32-caracteres-minimo";

const configBase: AppConfig = {
    environment: "test",
    port: 4000,
    corsOrigin: "http://localhost:3000",
    jwtSecret: JWT_SECRETO,
    paypalClientId: "",
    paypalClientSecret: "",
    paypalBaseUrl: "https://api-m.sandbox.paypal.com",
    paypalWebhookId: "",
    paypalCurrency: "USD",
    paypalExchangeRate: 0,
    whatsappAccessToken: "",
    whatsappPhoneNumberId: "",
    whatsappApiVersion: "v23.0",
    whatsappOtpTemplate: "",
    whatsappOtpTemplateLang: "es",
    whatsappWebhookVerifyToken: "",
    whatsappAppSecret: "",
    twilioAccountSid: "AC_GLOBAL_123",
    twilioAuthToken: "token-global",
    twilioWhatsappFrom: "whatsapp:+17372508034",
    twilioWebhookUrl: "https://demo.ngrok.io/api/whatsapp/webhook",
    twilioNotificationTemplateSid: "",
    twilioOtpTemplateSid: "",
    twilioEnvironment: "sandbox",
    twilioSandboxNotificationTemplateSid: "",
    twilioSandboxOtpTemplateSid: "",
    geminiApiKey: "",
    openrouterApiKey: "",
    ollamaBaseUrl: "http://localhost:11434",
    dashboardTimezone: "America/Montevideo",
    n8nWebhookBaseUrl: "",
    nexoWebhookSecret: "",
};

/** Firma X-Twilio-Signature real: HMAC-SHA1(url + params ordenados). */
function firmarTwilio(
    authToken: string,
    url: string,
    params: Record<string, string>,
): string {
    let datos = url;
    for (const clave of Object.keys(params).sort()) {
        datos += clave + params[clave];
    }
    return createHmac("sha1", authToken).update(datos).digest("base64");
}

describe("Twilio: normalización de teléfonos", () => {
    it("acepta formatos E.164 y con prefijo whatsapp:", () => {
        assert.equal(normalizarTelefonoE164("+57300123456"), "+57300123456");
        assert.equal(
            normalizarTelefonoE164("whatsapp:+57300123456"),
            "+57300123456",
        );
        assert.equal(
            normalizarTelefonoE164("57300123456"),
            "+57300123456",
        );
        assert.equal(
            normalizarTelefonoE164("(598) 95-123-456"),
            "+59895123456",
        );
        assert.equal(telefonoADigitos("+57300123456"), "57300123456");
        assert.equal(
            formatearDestinoTwilio("+57300123456"),
            "whatsapp:+57300123456",
        );
    });

    it("rechaza números inválidos", () => {
        assert.throws(() => normalizarTelefonoE164("123"));
        assert.throws(() => normalizarTelefonoE164("whatsapp:"));
        assert.throws(() => normalizarTelefonoE164(""));
    });
});

describe("Twilio: estados de entrega", () => {
    it("mapea los estados del status callback", () => {
        assert.equal(mapearEstadoTwilio("delivered"), EstadoMensajeWhatsapp.ENTREGADO);
        assert.equal(mapearEstadoTwilio("read"), EstadoMensajeWhatsapp.LEIDO);
        assert.equal(mapearEstadoTwilio("failed"), EstadoMensajeWhatsapp.FALLIDO);
        assert.equal(mapearEstadoTwilio("undelivered"), EstadoMensajeWhatsapp.FALLIDO);
        assert.equal(mapearEstadoTwilio("sent"), EstadoMensajeWhatsapp.ENVIADO);
        assert.equal(mapearEstadoTwilio("queued"), EstadoMensajeWhatsapp.ENVIADO);
        assert.equal(mapearEstadoTwilio("desconocido"), EstadoMensajeWhatsapp.ENVIADO);
    });
});

describe("Twilio: validación de firma del webhook", () => {
    it("acepta una firma válida del SDK oficial", () => {
        const url =
            "https://demo.ngrok.io/api/whatsapp/webhook";
        const params = {
            MessageSid: "SM123",
            From: "whatsapp:+57300123456",
            To: "whatsapp:+17372508034",
            Body: "Hola",
            NumMedia: "0",
        };
        const firma = firmarTwilio("token-global", url, params);
        assert.equal(
            twilio.validateRequest("token-global", firma, url, params),
            true,
        );
    });

    it("rechaza firma con token incorrecto o parámetros alterados", () => {
        const url = "https://demo.ngrok.io/api/whatsapp/webhook";
        const params = { MessageSid: "SM123", Body: "Hola" };
        const firma = firmarTwilio("token-global", url, params);
        assert.equal(
            twilio.validateRequest("otro-token", firma, url, params),
            false,
        );
        assert.equal(
            twilio.validateRequest("token-global", firma, url, {
                ...params,
                Body: "Alterado",
            }),
            false,
        );
        assert.equal(
            twilio.validateRequest(
                "token-global",
                firma,
                "https://otra-url.ngrok.io/api/whatsapp/webhook",
                params,
            ),
            false,
        );
    });
});

describe("Twilio: resolución de credenciales", () => {
    const prismaVacio = {
        cuentaTwilioWhatsapp: { findUnique: async () => null },
    } as unknown as PrismaClient;

    it("usa las variables de entorno cuando la empresa no tiene cuenta", async () => {
        const credenciales = await resolverCredencialesTwilio(
            prismaVacio,
            configBase,
            "empresa-1",
        );
        assert.deepEqual(credenciales, {
            accountSid: "AC_GLOBAL_123",
            authToken: "token-global",
            whatsappFrom: "whatsapp:+17372508034",
            entorno: "sandbox",
        });
    });

    it("devuelve null si no hay cuenta ni entorno configurado", async () => {
        const credenciales = await resolverCredencialesTwilio(
            prismaVacio,
            { ...configBase, twilioAccountSid: "", twilioAuthToken: "", twilioWhatsappFrom: "" },
            "empresa-1",
        );
        assert.equal(credenciales, null);
    });

    it("prefiere la cuenta de la empresa y descifra el token", async () => {
        const prismaConCuenta = {
            cuentaTwilioWhatsapp: {
                findUnique: async () => ({
                    id: "c1",
                    empresaId: "empresa-1",
                    accountSid: "AC_EMPRESA",
                    authTokenCifrado: cifrarSecreto(
                        "token-empresa",
                        JWT_SECRETO,
                    ),
                    whatsappFrom: "+59895000000",
                    codigoSandbox: null,
                    entorno: "production",
                    activa: true,
                }),
            },
        } as unknown as PrismaClient;
        const credenciales = await resolverCredencialesTwilio(
            prismaConCuenta,
            configBase,
            "empresa-1",
        );
        assert.deepEqual(credenciales, {
            accountSid: "AC_EMPRESA",
            authToken: "token-empresa",
            whatsappFrom: "+59895000000",
            entorno: "production",
        });
    });
});

describe("Twilio: selección de plantillas por entorno", () => {
    it("sandbox usa Verification Codes con 2 variables fijas", async () => {
        const { plantillaOtpTwilio } = await import("./plantillas.js");
        const plantilla = plantillaOtpTwilio(
            {
                ...configBase,
                twilioEnvironment: "sandbox",
                twilioSandboxOtpTemplateSid: "HXsandboxotp",
            },
            "123456",
        );
        assert.deepEqual(plantilla, {
            contentSid: "HXsandboxotp",
            contentVariables: ["NexoERP", "123456"],
        });
    });

    it("sandbox usa Order Notifications con 4 variables fijas", async () => {
        const { plantillaNotificacionTwilio } = await import(
            "./plantillas.js"
        );
        const plantilla = plantillaNotificacionTwilio(
            {
                ...configBase,
                twilioEnvironment: "sandbox",
                twilioSandboxNotificationTemplateSid: "HXsandboxnotif",
            },
            "Tu pedido fue confirmado.",
            { pedido: "#1024", entrega: "confirmado" },
        );
        assert.deepEqual(plantilla, {
            contentSid: "HXsandboxnotif",
            contentVariables: [
                "NexoERP",
                "#1024",
                "confirmado",
                "Tu pedido fue confirmado.",
            ],
        });
    });

    it("producción usa los ContentSid propios con una sola variable", async () => {
        const { plantillaOtpTwilio, plantillaNotificacionTwilio } =
            await import("./plantillas.js");
        const configProd = {
            ...configBase,
            twilioEnvironment: "production" as const,
            twilioOtpTemplateSid: "HXprodotp",
            twilioNotificationTemplateSid: "HXprodnotif",
        };
        assert.deepEqual(plantillaOtpTwilio(configProd, "654321"), {
            contentSid: "HXprodotp",
            contentVariables: ["654321"],
        });
        assert.deepEqual(
            plantillaNotificacionTwilio(configProd, "aviso"),
            {
                contentSid: "HXprodnotif",
                contentVariables: ["aviso"],
            },
        );
    });

    it("devuelve null cuando el SID del entorno activo no está configurado", async () => {
        const { plantillaOtpTwilio, plantillaNotificacionTwilio } =
            await import("./plantillas.js");
        // Sandbox sin SIDs sandbox: no reutiliza los de producción.
        assert.equal(
            plantillaOtpTwilio(
                {
                    ...configBase,
                    twilioEnvironment: "sandbox",
                    twilioOtpTemplateSid: "HXprodotp",
                },
                "1",
            ),
            null,
        );
        assert.equal(
            plantillaNotificacionTwilio(
                {
                    ...configBase,
                    twilioEnvironment: "production",
                },
                "x",
            ),
            null,
        );
    });
});
