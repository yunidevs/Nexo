import { z } from "zod";
import { AppError } from "../../../errors/app-error.js";

/**
 * Helper HTTP común de los proveedores de IA: timeout, parseo JSON y
 * errores normalizados como AppError para que el fallback y el registro
 * de uso funcionen igual sin importar el proveedor.
 */

export async function llamarApiJson<T>(
    url: string,
    opciones: {
        metodo?: string;
        headers?: Record<string, string>;
        body?: unknown;
        timeoutMs: number;
        fetcher?: typeof fetch | undefined;
        proveedor: string;
    },
): Promise<{ status: number; datos: T }> {
    const fetcher = opciones.fetcher ?? fetch;
    let response: Response;
    try {
        response = await fetcher(url, {
            method: opciones.metodo ?? "POST",
            headers: {
                "Content-Type": "application/json",
                ...(opciones.headers ?? {}),
            },
            body:
                opciones.body === undefined
                    ? null
                    : JSON.stringify(opciones.body),
            signal: AbortSignal.timeout(opciones.timeoutMs),
        });
    } catch (error) {
        throw new AppError(
            "IA_PROVEEDOR_SIN_RESPUESTA",
            `El proveedor de IA (${opciones.proveedor}) no respondió a tiempo.`,
            502,
        );
    }

    const texto = await response.text();
    let datos: unknown;
    try {
        datos = texto ? JSON.parse(texto) : undefined;
    } catch {
        datos = undefined;
    }

    if (!response.ok) {
        const detalle =
            typeof datos === "object" && datos !== null
                ? JSON.stringify(datos).slice(0, 300)
                : texto.slice(0, 300);
        console.error(
            JSON.stringify({
                nivel: "error",
                mensaje: "ia_proveedor_error",
                proveedor: opciones.proveedor,
                estadoHttp: response.status,
                detalle,
            }),
        );
        throw new AppError(
            "IA_PROVEEDOR_ERROR",
            `El proveedor de IA (${opciones.proveedor}) rechazó la solicitud (HTTP ${response.status}).`,
            502,
        );
    }

    return { status: response.status, datos: datos as T };
}

export function parsearConEsquema<T>(
    esquema: z.ZodType<T>,
    datos: unknown,
    proveedor: string,
): T {
    const resultado = esquema.safeParse(datos);
    if (!resultado.success) {
        throw new AppError(
            "IA_RESPUESTA_INVALIDA",
            `El proveedor de IA (${proveedor}) devolvió una respuesta con formato inesperado.`,
            502,
        );
    }
    return resultado.data;
}
