/**
 * Capa fiscal multi-país.
 *
 * Cada país implementa un `AdaptadorFiscal` que "timbra" el comprobante
 * electrónico (CFE en Uruguay, CFDI en México, etc.). La integración real
 * se configura por variables de entorno:
 *
 * - `CFE_PROVEEDOR_URL`: endpoint HTTPS del proveedor (Datil, TusFacturas,
 *   Uruware, integración propia DGI, etc.).
 * - `CFE_PROVEEDOR_TOKEN`: credencial Bearer del proveedor.
 * - `CFE_PROVEEDOR_TIMEOUT_MS`: timeout del request (default 10000).
 *
 * Sin `CFE_PROVEEDOR_URL` el adaptador devuelve PENDIENTE: la factura se
 * emite igual y el timbrado queda para cuando se configure el proveedor.
 */

export interface DatosLineaFiscal {
    descripcion: string;
    cantidad: number;
    precioUnitario: number;
    subtotal: number;
    tasaIva: number | null;
    impuesto: number | null;
}

export interface DatosFacturaFiscal {
    facturaId: string;
    numero: number;
    fecha: string;
    clienteNombre: string;
    subtotal: number;
    descuento: number;
    impuesto: number;
    total: number;
    detalles: DatosLineaFiscal[];
}

export type EstadoTimbrado = "TIMBRADO" | "PENDIENTE" | "ERROR";

export interface ResultadoTimbrado {
    estado: EstadoTimbrado;
    cfeNumero?: string | undefined;
    cfeFecha?: string | undefined;
    proveedor?: string | undefined;
    motivo?: string | undefined;
}

export interface AdaptadorFiscal {
    readonly pais: string;
    timbrar(datos: DatosFacturaFiscal): Promise<ResultadoTimbrado>;
}

const adaptadorNulo: AdaptadorFiscal = {
    pais: "*",
    async timbrar() {
        return {
            estado: "PENDIENTE",
            motivo: "No hay proveedor fiscal configurado (CFE_PROVEEDOR_URL).",
        };
    },
};

const TIMEOUT_DEFAULT_MS = 10_000;

/**
 * Adaptador genérico por HTTP POST: envía la factura serializada al
 * proveedor configurado y espera `{ cfeNumero, cfeFecha }` (o `numero`)
 * en la respuesta JSON.
 */
export function crearAdaptadorHttp(pais: string): AdaptadorFiscal {
    return {
        pais,
        async timbrar(datos) {
            const url = process.env.CFE_PROVEEDOR_URL;
            const token = process.env.CFE_PROVEEDOR_TOKEN;
            if (!url) {
                return adaptadorNulo.timbrar(datos);
            }
            const timeout = Number(
                process.env.CFE_PROVEEDOR_TIMEOUT_MS ?? TIMEOUT_DEFAULT_MS,
            );
            const controlador = new AbortController();
            const temporizador = setTimeout(() => controlador.abort(), timeout);
            try {
                const respuesta = await fetch(url, {
                    method: "POST",
                    headers: {
                        "content-type": "application/json",
                        ...(token ? { authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify(datos),
                    signal: controlador.signal,
                });
                if (!respuesta.ok) {
                    return {
                        estado: "ERROR",
                        proveedor: "http",
                        motivo: `El proveedor fiscal respondió HTTP ${respuesta.status}.`,
                    };
                }
                const cuerpo: unknown = await respuesta.json();
                const registro =
                    typeof cuerpo === "object" && cuerpo !== null
                        ? (cuerpo as Record<string, unknown>)
                        : {};
                const cfeNumero =
                    typeof registro.cfeNumero === "string"
                        ? registro.cfeNumero
                        : typeof registro.numero === "string" ||
                            typeof registro.numero === "number"
                          ? String(registro.numero)
                          : undefined;
                const cfeFecha =
                    typeof registro.cfeFecha === "string"
                        ? registro.cfeFecha
                        : typeof registro.fecha === "string"
                          ? registro.fecha
                          : undefined;
                return {
                    estado: "TIMBRADO",
                    cfeNumero,
                    cfeFecha: cfeFecha
                        ? new Date(cfeFecha).toISOString()
                        : undefined,
                    proveedor: "http",
                };
            } catch (error) {
                return {
                    estado: "ERROR",
                    proveedor: "http",
                    motivo:
                        error instanceof Error && error.name === "AbortError"
                            ? "El proveedor fiscal no respondió a tiempo."
                            : "No se pudo contactar al proveedor fiscal.",
                };
            } finally {
                clearTimeout(temporizador);
            }
        },
    };
}

/** Devuelve el adaptador fiscal según el país de la empresa. */
export function obtenerAdaptadorFiscal(pais: string): AdaptadorFiscal {
    const normalizado = pais.trim().toUpperCase();
    if (normalizado === "UY") {
        return crearAdaptadorHttp("UY");
    }
    // Países sin adaptador propio usan el genérico HTTP si está configurado.
    return crearAdaptadorHttp(normalizado || "*");
}
