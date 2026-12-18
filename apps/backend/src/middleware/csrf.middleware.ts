import type { RequestHandler } from "express";

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);
const NOMBRES_COOKIE_SESION = ["nexo_sesion", "nexo_cliente"] as const;

// Sec-Fetch-Site que indican que la solicitud se originó en el mismo sitio
// o en un sitio hermano (subdominios). "cross-site" y "none" se rechazan
// cuando no hay una cabecera Origin permitida que las respalde.
const SITIOS_FETCH_PERMITIDOS = new Set(["same-origin", "same-site"]);

function origenDe(url: string): string | null {
    try {
        return new URL(url).origin;
    } catch {
        return null;
    }
}

function responderProhibido(res: import("express").Response) {
    res.status(403).json({
        exito: false,
        error: {
            codigo: "ORIGEN_NO_PERMITIDO",
            mensaje: "El origen de la solicitud no está permitido.",
        },
    });
}

/**
 * Protección CSRF para las rutas autenticadas por cookie.
 *
 * Las cookies de sesión se configuran con SameSite=None en producción
 * (frontend y API en dominios distintos), por lo que el navegador las
 * envía también en peticiones cross-site. Para los métodos que mutan
 * estado se exige que la solicitud traiga una cookie de sesión Y una
 * señal de origen fiable:
 *
 * - `Origin` presente: debe coincidir con CORS_ORIGIN o FRONTEND_URL.
 * - Sin `Origin`: `Sec-Fetch-Site` debe ser same-origin o same-site.
 * - Sin ninguna de las dos cabeceras se permite el paso: los navegadores
 *   siempre envían al menos una en peticiones que mutan estado, así que
 *   una solicitud sin ambas proviene de un cliente no-navegador (webhooks,
 *   n8n, integraciones) que no puede estar sufriendo un CSRF ambiental.
 *
 * Las peticiones sin cookie de sesión (catálogo público, webhooks de
 * PayPal/Twilio/Meta/n8n, inicio de sesión) no se ven afectadas.
 */
export function createCsrfProtection(
    origenesPermitidos: string[],
): RequestHandler {
    const permitidos = new Set(
        origenesPermitidos
            .map(origenDe)
            .filter((origen): origen is string => origen !== null),
    );

    return (req, res, next) => {
        if (METODOS_SEGUROS.has(req.method)) {
            next();
            return;
        }

        const tieneCookieSesion = NOMBRES_COOKIE_SESION.some(
            (nombre) => typeof req.cookies?.[nombre] === "string",
        );
        if (!tieneCookieSesion) {
            next();
            return;
        }

        const origen = req.headers.origin;
        if (typeof origen === "string") {
            const normalizado = origenDe(origen);
            if (normalizado !== null && permitidos.has(normalizado)) {
                next();
                return;
            }
            responderProhibido(res);
            return;
        }

        const fetchSite = req.headers["sec-fetch-site"];
        if (typeof fetchSite !== "string") {
            // Sin Origin ni Sec-Fetch-Site: cliente no-navegador.
            next();
            return;
        }

        if (SITIOS_FETCH_PERMITIDOS.has(fetchSite.toLowerCase())) {
            next();
            return;
        }

        responderProhibido(res);
    };
}
