import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AppConfig } from "../../config.js";
import { AppError } from "../../errors/app-error.js";
import type { ImagenMensajeIa } from "./ia.types.js";

/**
 * Cliente de WhatsApp Business Platform (Cloud API) para las credenciales
 * por empresa configuradas en Nexo AI Automation. A diferencia del servicio
 * de marketplace (credenciales globales por entorno), aquí cada llamada
 * recibe las credenciales descifradas de la empresa.
 */

export interface CredencialesWhatsappIa {
    phoneNumberId: string;
    accessToken: string;
    appSecret?: string | null;
}

export interface ResultadoEnvioWhatsapp {
    waMessageId: string;
}

const respuestaMensajeSchema = z.object({
    messages: z
        .array(z.object({ id: z.string().min(1).max(200) }))
        .min(1),
});

const mediaSchema = z.object({
    url: z.string().url(),
    mime_type: z.string().optional(),
});

const estadoTelefonoSchema = z.object({
    display_phone_number: z.string().optional(),
    verified_name: z.string().optional(),
    quality_rating: z.string().optional(),
});

function baseUrl(config: AppConfig): string {
    return `https://graph.facebook.com/${config.whatsappApiVersion}`;
}

async function llamarGraph(
    config: AppConfig,
    credenciales: CredencialesWhatsappIa,
    ruta: string,
    opciones: {
        metodo?: string;
        body?: unknown;
        timeoutMs?: number;
        fetcher?: typeof fetch | undefined;
        binario?: boolean;
    } = {},
): Promise<{ status: number; datos: unknown; buffer?: Buffer }> {
    const fetcher = opciones.fetcher ?? fetch;
    let response: Response;
    try {
        response = await fetcher(ruta.startsWith("http") ? ruta : `${baseUrl(config)}${ruta}`, {
            method: opciones.metodo ?? "POST",
            headers: {
                Authorization: `Bearer ${credenciales.accessToken}`,
                ...(opciones.body !== undefined
                    ? { "Content-Type": "application/json" }
                    : {}),
            },
            body:
                opciones.body === undefined
                    ? null
                    : JSON.stringify(opciones.body),
            signal: AbortSignal.timeout(opciones.timeoutMs ?? 15_000),
        });
    } catch {
        throw new AppError(
            "WHATSAPP_IA_SIN_RESPUESTA",
            "No se pudo conectar con WhatsApp Cloud API.",
            502,
        );
    }

    if (opciones.binario) {
        if (!response.ok) {
            throw new AppError(
                "WHATSAPP_IA_ERROR",
                `WhatsApp rechazó la solicitud (HTTP ${response.status}).`,
                502,
            );
        }
        return {
            status: response.status,
            datos: undefined,
            buffer: Buffer.from(await response.arrayBuffer()),
        };
    }

    const texto = await response.text();
    let datos: unknown;
    try {
        datos = texto ? JSON.parse(texto) : undefined;
    } catch {
        datos = undefined;
    }
    if (!response.ok) {
        console.error(
            JSON.stringify({
                nivel: "error",
                mensaje: "whatsapp_ia_respuesta_no_exitosa",
                estadoHttp: response.status,
                detalle:
                    typeof datos === "object" && datos !== null
                        ? JSON.stringify(datos).slice(0, 300)
                        : texto.slice(0, 200),
            }),
        );
        throw new AppError(
            "WHATSAPP_IA_ERROR",
            `WhatsApp rechazó la solicitud (HTTP ${response.status}).`,
            502,
        );
    }
    return { status: response.status, datos };
}

async function enviarMensaje(
    config: AppConfig,
    credenciales: CredencialesWhatsappIa,
    destino: string,
    cuerpo: Record<string, unknown>,
    fetcher?: typeof fetch | undefined,
): Promise<ResultadoEnvioWhatsapp> {
    const { datos } = await llamarGraph(
        config,
        credenciales,
        `/${credenciales.phoneNumberId}/messages`,
        { body: { messaging_product: "whatsapp", to: destino, ...cuerpo }, fetcher },
    );
    const parsed = respuestaMensajeSchema.safeParse(datos);
    if (!parsed.success) {
        throw new AppError(
            "WHATSAPP_IA_ERROR",
            "WhatsApp devolvió una respuesta incompleta.",
            502,
        );
    }
    return { waMessageId: parsed.data.messages[0]?.id ?? "" };
}

/** Mensaje de texto libre: solo válido dentro de la ventana de 24 h. */
export function enviarTextoWhatsapp(
    config: AppConfig,
    credenciales: CredencialesWhatsappIa,
    destino: string,
    texto: string,
    fetcher?: typeof fetch | undefined,
): Promise<ResultadoEnvioWhatsapp> {
    return enviarMensaje(
        config,
        credenciales,
        destino,
        {
            type: "text",
            text: { preview_url: false, body: texto.slice(0, 4096) },
        },
        fetcher,
    );
}

/**
 * Mensaje con plantilla aprobada por Meta: necesario para iniciar una
 * conversación o escribir fuera de la ventana de 24 h.
 * `parametros` rellena los placeholders {{1}}, {{2}}... del cuerpo.
 */
export function enviarPlantillaWhatsapp(
    config: AppConfig,
    credenciales: CredencialesWhatsappIa,
    destino: string,
    plantilla: string,
    idioma: string,
    parametros: string[] = [],
    fetcher?: typeof fetch | undefined,
): Promise<ResultadoEnvioWhatsapp> {
    return enviarMensaje(
        config,
        credenciales,
        destino,
        {
            type: "template",
            template: {
                name: plantilla,
                language: { code: idioma },
                ...(parametros.length > 0
                    ? {
                          components: [
                              {
                                  type: "body",
                                  parameters: parametros.map((texto) => ({
                                      type: "text",
                                      text: texto.slice(0, 1024),
                                  })),
                              },
                          ],
                      }
                    : {}),
            },
        },
        fetcher,
    );
}

/** Descarga un adjunto (imagen/documento) recibido por WhatsApp. */
export function descargarMediaWhatsapp(
    config: AppConfig,
    credenciales: CredencialesWhatsappIa,
    mediaId: string,
    fetcher?: typeof fetch | undefined,
): Promise<ImagenMensajeIa> {
    return descargarMediaPorId(config, credenciales, mediaId, fetcher);
}

async function descargarMediaPorId(
    config: AppConfig,
    credenciales: CredencialesWhatsappIa,
    mediaId: string,
    fetcher?: typeof fetch | undefined,
): Promise<ImagenMensajeIa> {
    const f = fetcher ?? fetch;
    const meta = await llamarGraphMeta(config, credenciales, `/${mediaId}`, f);
    const parsed = mediaSchema.safeParse(meta);
    if (!parsed.success) {
        throw new AppError(
            "WHATSAPP_IA_ERROR",
            "No se pudo obtener la información del archivo de WhatsApp.",
            502,
        );
    }
    const { buffer } = await llamarGraph(
        config,
        credenciales,
        parsed.data.url,
        { metodo: "GET", binario: true, fetcher: f },
    );
    if (!buffer || buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
        throw new AppError(
            "WHATSAPP_IA_ERROR",
            "El archivo de WhatsApp está vacío o supera el tamaño permitido.",
            502,
        );
    }
    return {
        mime: parsed.data.mime_type ?? "application/octet-stream",
        data: buffer.toString("base64"),
    };
}

async function llamarGraphMeta(
    config: AppConfig,
    credenciales: CredencialesWhatsappIa,
    ruta: string,
    fetcher: typeof fetch,
): Promise<unknown> {
    const response = await fetcher(`${baseUrl(config)}${ruta}`, {
        headers: { Authorization: `Bearer ${credenciales.accessToken}` },
        signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
        throw new AppError(
            "WHATSAPP_IA_ERROR",
            `WhatsApp rechazó la consulta del archivo (HTTP ${response.status}).`,
            502,
        );
    }
    return response.json();
}

/** Verifica que las credenciales de la empresa funcionen contra Graph API. */
export async function verificarConexionWhatsapp(
    config: AppConfig,
    credenciales: CredencialesWhatsappIa,
    fetcher?: typeof fetch | undefined,
): Promise<{ ok: boolean; detalle: string }> {
    try {
        const { datos } = await llamarGraph(
            config,
            credenciales,
            `/${credenciales.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`,
            { metodo: "GET", fetcher },
        );
        const parsed = estadoTelefonoSchema.safeParse(datos);
        if (!parsed.success) {
            return { ok: false, detalle: "Respuesta inesperada de WhatsApp." };
        }
        const numero = parsed.data.display_phone_number ?? "";
        const nombre = parsed.data.verified_name ?? "";
        return {
            ok: true,
            detalle: `Conectado${numero ? ` a ${numero}` : ""}${nombre ? ` (${nombre})` : ""}.`,
        };
    } catch (error) {
        return {
            ok: false,
            detalle:
                error instanceof AppError
                    ? error.mensaje
                    : "No se pudo verificar la conexión con WhatsApp.",
        };
    }
}

/**
 * Valida la firma X-Hub-Signature-256 del webhook de Meta:
 * "sha256=" + HMAC-SHA256(cuerpo crudo, appSecret).
 */
export function validarFirmaWebhookWhatsapp(
    appSecret: string,
    rawBody: Buffer,
    firmaHeader: string | undefined,
): boolean {
    if (!appSecret || !firmaHeader) return false;
    const esperada = `sha256=${createHmac("sha256", appSecret)
        .update(rawBody)
        .digest("hex")}`;
    const recibida = Buffer.from(firmaHeader);
    const calculada = Buffer.from(esperada);
    return (
        recibida.length === calculada.length &&
        timingSafeEqual(recibida, calculada)
    );
}
