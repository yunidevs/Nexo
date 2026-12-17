import { Prisma, type PrismaClient } from "@prisma/client";
import type { AppConfig } from "../../config.js";

/**
 * Notificaciones de pedidos hacia n8n (Community Edition self-hosted).
 *
 * Arquitectura: Nexo ERP → webhook n8n → whatsapp-gateway (Baileys) →
 * WhatsApp. Este módulo SOLO habla con los webhooks de n8n; nunca con
 * Baileys ni con proveedores de WhatsApp directamente.
 *
 * Fiabilidad:
 * - `eventId` determinista + tabla EventoNotificacionN8n ⇒ dedupe durable:
 *   el capture de PayPal, el webhook PAYMENT.CAPTURE.COMPLETED y la
 *   recarga de /marketplace/resultado disparan el mismo evento una sola vez.
 * - Timeout de 10 s y errores registrados en la tabla; nunca propaga
 *   excepciones (una caída de n8n no puede romper el checkout ni el
 *   webhook de PayPal).
 * - El secreto viaja en `x-nexo-webhook-secret`, solo en backend.
 */

export interface DependenciasN8n {
    prisma: PrismaClient;
    config: AppConfig;
    fetcher?: typeof fetch | undefined;
}

const TIMEOUT_MS = 15_000;

/** Estados internos del ERP → estados del contrato del workflow n8n. */
const MAPA_ESTADOS_N8N: Record<string, string> = {
    PENDIENTE_PAGO: "pending",
    PAGO_CONFIRMADO: "processing",
    PREPARANDO: "processing",
    DESPACHADO: "shipped",
    ENVIADO: "shipped",
    EN_TRANSITO: "shipped",
    EN_REPARTO: "out_for_delivery",
    ENTREGADO: "delivered",
    CANCELADO: "cancelled",
    REEMBOLSADO: "refunded",
    REEMBOLSO_PENDIENTE: "refunded",
};

export function mapearEstadoN8n(estado: string): string | null {
    return MAPA_ESTADOS_N8N[estado] ?? null;
}

/**
 * Teléfono del comprador a formato internacional en dígitos (sin "+"),
 * como espera el contrato de n8n ("59899123456"). Los números locales
 * uruguayos ("095227806") se corrigen a "59895227806".
 */
export function telefonoInternacionalN8n(crudo: string): string {
    let digitos = crudo.replace(/\D/g, "").replace(/^00/, "");
    if (!digitos) return "";
    // Uruguay: el formato local antepone 0; el internacional es 598 sin él.
    if (digitos.startsWith("0") && digitos.length <= 10) {
        digitos = digitos.slice(1);
    }
    if (digitos.length <= 9) {
        digitos = `598${digitos}`;
    }
    return digitos;
}

interface PedidoParaN8n {
    id: string;
    empresaId: string;
    estado: string;
    nombreComprador: string;
    telefonoComprador: string;
    total: unknown;
    paypalCaptureId: string | null;
    paypalOrderId: string | null;
    paypalAmount: unknown;
    paypalCurrency: string | null;
    pagadaEn: Date | null;
    actualizadaEn: Date;
    detalles: { nombre: string; cantidad: number }[];
}

async function emitirEvento(
    deps: DependenciasN8n,
    entrada: {
        eventId: string;
        tipo: "payment-confirmed" | "order-status";
        ruta: string;
        pedidoId: string;
        empresaId: string;
        payload: Record<string, unknown>;
    },
): Promise<{ enviado: boolean; duplicado?: boolean }> {
    const { prisma, config } = deps;
    const fetcher = deps.fetcher ?? fetch;

    if (!config.n8nWebhookBaseUrl) {
        console.info(
            JSON.stringify({
                nivel: "info",
                mensaje: "n8n_omitido",
                motivo: "sin_url_configurada",
                eventId: entrada.eventId,
            }),
        );
        return { enviado: false };
    }

    // Dedupe durable: el INSERT es la barrera — si el eventId ya existe y
    // se entregó bien (2xx), otro proceso ya emitió el evento. Si el
    // intento anterior falló (sin respuesta o HTTP no exitoso), se
    // permite el reintento: la fila se reutiliza y se actualiza abajo.
    try {
        await prisma.eventoNotificacionN8n.create({
            data: {
                eventId: entrada.eventId,
                tipo: entrada.tipo,
                pedidoId: entrada.pedidoId,
                empresaId: entrada.empresaId,
                // El payload queda persistido para que el worker pueda
                // reenviar el evento si la entrega falla y la transición
                // de estado no vuelve a dispararse.
                payload: entrada.payload as Prisma.InputJsonValue,
            },
        });
    } catch (error) {
        if (
            !(error instanceof Prisma.PrismaClientKnownRequestError) ||
            error.code !== "P2002"
        ) {
            throw error;
        }
        const previa = await prisma.eventoNotificacionN8n.findUnique({
            where: { eventId: entrada.eventId },
            select: { estadoHttp: true },
        });
        const entregada =
            previa?.estadoHttp !== null &&
            previa?.estadoHttp !== undefined &&
            previa.estadoHttp >= 200 &&
            previa.estadoHttp < 300;
        if (entregada) {
            return { enviado: false, duplicado: true };
        }
        // Reintento: la fila existente se actualiza con marcarResultado.
    }

    const url = `${config.n8nWebhookBaseUrl}/webhook/nexo/${entrada.ruta}`;
    const resultado = await postN8n(deps, url, entrada.payload);
    await prisma.eventoNotificacionN8n
        .update({
            where: { eventId: entrada.eventId },
            data: {
                intentos: { increment: 1 },
                estadoHttp: resultado.estadoHttp,
                error: resultado.detalle,
            },
        })
        .catch(() => {});

    if (resultado.ok) {
        console.info(
            JSON.stringify({
                nivel: "info",
                mensaje: "n8n_evento_enviado",
                eventId: entrada.eventId,
                tipo: entrada.tipo,
                pedidoId: entrada.pedidoId,
                estadoHttp: resultado.estadoHttp,
            }),
        );
        return { enviado: true };
    }
    console.warn(
        JSON.stringify({
            nivel: "warn",
            mensaje: "n8n_evento_fallido",
            eventId: entrada.eventId,
            tipo: entrada.tipo,
            pedidoId: entrada.pedidoId,
            detalle: (resultado.detalle ?? "").slice(0, 300),
        }),
    );
    return { enviado: false };
}

interface ResultadoPostN8n {
    ok: boolean;
    estadoHttp: number | null;
    detalle: string | null;
}

/** POST JSON a n8n con timeout; nunca lanza excepciones. */
async function postN8n(
    deps: DependenciasN8n,
    url: string,
    payload: Record<string, unknown>,
): Promise<ResultadoPostN8n> {
    const { config } = deps;
    const fetcher = deps.fetcher ?? fetch;
    try {
        const respuesta = await fetcher(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(config.nexoWebhookSecret
                    ? { "x-nexo-webhook-secret": config.nexoWebhookSecret }
                    : {}),
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const texto = await respuesta.text().catch(() => "");
        if (!respuesta.ok) {
            return {
                ok: false,
                estadoHttp: respuesta.status,
                detalle: `HTTP ${respuesta.status}: ${texto.slice(0, 200)}`,
            };
        }
        return { ok: true, estadoHttp: respuesta.status, detalle: null };
    } catch (error) {
        return {
            ok: false,
            estadoHttp: null,
            detalle: (error instanceof Error ? error.message : String(error)).slice(0, 500),
        };
    }
}

/**
 * Emite los eventos n8n correspondientes a un cambio de estado del pedido.
 * - Siempre `order-status` cuando el estado tiene mapeo en el contrato.
 * - `payment-confirmed` únicamente cuando el nuevo estado es
 *   PAGO_CONFIRMADO (verificado por el backend: capture de PayPal o
 *   webhook PAYMENT.CAPTURE.COMPLETED, nunca por el frontend).
 *
 * Llamar solo tras confirmar la transición real; la deduplicación por
 * eventId absorbe los dobles disparos del mismo evento.
 */
export async function notificarCambioEstadoN8n(
    deps: DependenciasN8n,
    pedido: PedidoParaN8n,
    estadoNuevo: string,
): Promise<void> {
    const estadoN8n = mapearEstadoN8n(estadoNuevo);
    if (!estadoN8n) {
        console.info(
            JSON.stringify({
                nivel: "info",
                mensaje: "n8n_omitido",
                motivo: "estado_sin_mapeo",
                pedidoId: pedido.id,
                estado: estadoNuevo,
            }),
        );
        return;
    }

    const telefono = telefonoInternacionalN8n(pedido.telefonoComprador);
    const numeroPedido = `NX-${pedido.id.slice(0, 8).toUpperCase()}`;

    const resultados: Promise<unknown>[] = [
        emitirEvento(deps, {
            eventId: `order-status:${pedido.id}:${estadoNuevo}`,
            tipo: "order-status",
            ruta: "order-status",
            pedidoId: pedido.id,
            empresaId: pedido.empresaId,
            payload: {
                eventId: `order-status:${pedido.id}:${estadoNuevo}`,
                type: "order.status_changed",
                orderId: pedido.id,
                status: estadoN8n,
                order: { id: pedido.id, number: numeroPedido },
                customer: {
                    name: pedido.nombreComprador,
                    phone: telefono,
                },
                actualizadaEn: pedido.actualizadaEn.toISOString(),
            },
        }),
    ];

    if (estadoNuevo === "PAGO_CONFIRMADO") {
        resultados.push(
            emitirEvento(deps, {
                eventId: `payment-confirmed:${pedido.id}`,
                tipo: "payment-confirmed",
                ruta: "payment-confirmed",
                pedidoId: pedido.id,
                empresaId: pedido.empresaId,
                payload: {
                    eventId: `payment-confirmed:${pedido.id}`,
                    type: "payment.confirmed",
                    payment: {
                        id:
                            pedido.paypalCaptureId ??
                            pedido.paypalOrderId ??
                            pedido.id,
                        status: "paid",
                        amount: Number(pedido.paypalAmount ?? pedido.total),
                        currency: pedido.paypalCurrency ?? "UYU",
                        confirmedAt: pedido.pagadaEn?.toISOString() ?? null,
                    },
                    order: {
                        id: pedido.id,
                        number: numeroPedido,
                        items: pedido.detalles.map((d) => ({
                            name: d.nombre,
                            quantity: d.cantidad,
                        })),
                    },
                    customer: {
                        name: pedido.nombreComprador,
                        phone: telefono,
                    },
                },
            }),
        );
    }

    await Promise.all(resultados);
}

/** Máximo de reintentos del worker antes de dar el evento por perdido. */
const MAX_INTENTOS_REINTENTO_N8N = 8;
// Espera mínima desde la última actualización para reintentar: evita
// competir con un envío en curso del request que originó el evento.
const ANTIGUEDAD_MINIMA_REINTENTO_MS = 2 * 60 * 1000;

const RUTA_POR_TIPO: Record<string, string> = {
    "payment-confirmed": "payment-confirmed",
    "order-status": "order-status",
};

/**
 * Reintenta eventos cuya entrega a n8n falló (sin respuesta o HTTP de
 * error) y que tienen el payload persistido. La corre el worker cada
 * minuto: cubre caídas de n8n, timeouts y reinicios del backend, sin
 * depender de que la transición de estado se vuelva a disparar.
 *
 * Solo reintenta errores transitorios: respuestas 4xx (p. ej. payload
 * rechazado por validación) no se reintentan porque no van a cambiar.
 */
export async function reintentarEventosN8nPendientes(
    deps: DependenciasN8n,
    opciones: { limite?: number } = {},
): Promise<{ revisados: number; entregados: number }> {
    const { prisma, config } = deps;
    const limite = opciones.limite ?? 20;
    if (!config.n8nWebhookBaseUrl) {
        return { revisados: 0, entregados: 0 };
    }

    const antiguedadMinima = new Date(
        Date.now() - ANTIGUEDAD_MINIMA_REINTENTO_MS,
    );
    const pendientes = await prisma.eventoNotificacionN8n.findMany({
        where: {
            intentos: { lt: MAX_INTENTOS_REINTENTO_N8N },
            actualizadoEn: { lt: antiguedadMinima },
            OR: [
                { estadoHttp: null },
                { estadoHttp: { gte: 500 } },
            ],
        },
        orderBy: { actualizadoEn: "asc" },
        take: limite,
        select: {
            eventId: true,
            tipo: true,
            estadoHttp: true,
            payload: true,
        },
    });

    let entregados = 0;
    for (const evento of pendientes) {
        const ruta = RUTA_POR_TIPO[evento.tipo];
        const payload = evento.payload;
        if (!ruta || !payload || typeof payload !== "object" || Array.isArray(payload)) {
            continue;
        }
        const url = `${config.n8nWebhookBaseUrl}/webhook/nexo/${ruta}`;
        const resultado = await postN8n(
            deps,
            url,
            payload as Record<string, unknown>,
        );
        await prisma.eventoNotificacionN8n
            .update({
                where: { eventId: evento.eventId },
                data: {
                    intentos: { increment: 1 },
                    estadoHttp: resultado.estadoHttp,
                    error: resultado.detalle,
                },
            })
            .catch(() => {});
        if (resultado.ok) entregados += 1;
    }
    return { revisados: pendientes.length, entregados };
}
