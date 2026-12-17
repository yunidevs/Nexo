import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { AppConfig } from "../../config.js";
import {
    mapearEstadoN8n,
    notificarCambioEstadoN8n,
    reintentarEventosN8nPendientes,
    telefonoInternacionalN8n,
    type DependenciasN8n,
} from "./n8n.service.js";
import { createAutomatizacionService } from "../ia/automatizacion.service.js";

const SECRETO = "secreto-compartido-de-prueba";

const configBase = {
    n8nWebhookBaseUrl: "http://n8n.test:5678",
    nexoWebhookSecret: SECRETO,
} as AppConfig;

function pedidoBase(overrides: Record<string, unknown> = {}) {
    return {
        id: "a10c2c52-f05f-45ea-944b-dc29bb215521",
        empresaId: "5b835323-e18f-4191-bf6b-70f7db6d306a",
        estado: "PAGO_CONFIRMADO",
        nombreComprador: "Yunier Lima Ricardo",
        telefonoComprador: "095227806",
        total: "104",
        paypalCaptureId: "CAPTURE123",
        paypalOrderId: "ORDER123",
        paypalAmount: "104",
        paypalCurrency: "USD",
        pagadaEn: new Date("2026-11-30T12:00:00.000Z"),
        actualizadaEn: new Date("2026-11-30T12:00:01.000Z"),
        detalles: [{ nombre: "Audifonos", cantidad: 1 }],
        ...overrides,
    };
}

interface LlamadaFetch {
    url: string;
    init: RequestInit;
    body: Record<string, unknown>;
}

/** Prisma mínimo: create registra eventIds; update/findMany simulan la tabla. */
function prismaFalso(eventos?: Set<string>) {
    const creados = eventos ?? new Set<string>();
    const filas: {
        eventId: string;
        error: string | null;
        estadoHttp: number | null;
    }[] = [];
    return {
        eventoNotificacionN8n: {
            create: async ({ data }: { data: { eventId: string } }) => {
                if (creados.has(data.eventId)) {
                    throw new Prisma.PrismaClientKnownRequestError(
                        "Unique constraint failed",
                        { code: "P2002", clientVersion: "test" },
                    );
                }
                creados.add(data.eventId);
                filas.push({
                    eventId: data.eventId,
                    error: null,
                    estadoHttp: null,
                });
                return data;
            },
            findUnique: async ({
                where,
            }: {
                where: { eventId: string };
            }) =>
                filas.find((f) => f.eventId === where.eventId) ?? null,
            update: async ({
                where,
                data,
            }: {
                where: { eventId: string };
                data: { error?: string | null; estadoHttp?: number | null };
            }) => {
                const fila = filas.find((f) => f.eventId === where.eventId);
                if (fila) {
                    if (data.error !== undefined) fila.error = data.error;
                    if (data.estadoHttp !== undefined) {
                        fila.estadoHttp = data.estadoHttp;
                    }
                }
                return {};
            },
            findMany: async () => filas,
        },
    } as unknown as PrismaClient;
}

function fetcherQueRegistra(responder?: () => Response | Promise<Response>) {
    const llamadas: LlamadaFetch[] = [];
    const fetcher = (async (url: unknown, init?: RequestInit) => {
        llamadas.push({
            url: String(url),
            init: init ?? {},
            body: JSON.parse(String(init?.body ?? "{}")),
        });
        return responder ? responder() : new Response("ok", { status: 200 });
    }) as typeof fetch;
    return { llamadas, fetcher };
}

describe("n8n.service — mapeo y normalización", () => {
    it("mapea los estados del ERP al contrato de n8n", () => {
        assert.equal(mapearEstadoN8n("PAGO_CONFIRMADO"), "processing");
        assert.equal(mapearEstadoN8n("DESPACHADO"), "shipped");
        assert.equal(mapearEstadoN8n("EN_REPARTO"), "out_for_delivery");
        assert.equal(mapearEstadoN8n("ENTREGADO"), "delivered");
        assert.equal(mapearEstadoN8n("CANCELADO"), "cancelled");
        assert.equal(mapearEstadoN8n("REEMBOLSADO"), "refunded");
        assert.equal(mapearEstadoN8n("INCIDENCIA"), null);
        assert.equal(mapearEstadoN8n("PAGO_RECHAZADO"), null);
    });

    it("normaliza teléfonos uruguayos a formato internacional", () => {
        assert.equal(telefonoInternacionalN8n("095227806"), "59895227806");
        assert.equal(telefonoInternacionalN8n("+598 95 227 806"), "59895227806");
        assert.equal(telefonoInternacionalN8n("59899123456"), "59899123456");
        assert.equal(telefonoInternacionalN8n(""), "");
    });
});

describe("n8n.service — emisión de eventos", () => {
    it("pago confirmado emite order-status + payment-confirmed con datos reales", async () => {
        const { llamadas, fetcher } = fetcherQueRegistra();
        const deps: DependenciasN8n = {
            prisma: prismaFalso(),
            config: configBase,
            fetcher,
        };
        await notificarCambioEstadoN8n(deps, pedidoBase(), "PAGO_CONFIRMADO");

        assert.equal(llamadas.length, 2);
        const porRuta = Object.fromEntries(
            llamadas.map((l) => [l.url.split("/").pop(), l]),
        );
        const estado = porRuta["order-status"]!.body;
        assert.equal(estado.orderId, pedidoBase().id);
        assert.equal(estado.status, "processing");
        assert.equal(estado.eventId, `order-status:${pedidoBase().id}:PAGO_CONFIRMADO`);
        const cliente = estado.customer as Record<string, unknown>;
        assert.equal(cliente.phone, "59895227806");
        const pago = porRuta["payment-confirmed"]!.body;
        assert.equal(pago.type, "payment.confirmed");
        assert.equal(pago.eventId, `payment-confirmed:${pedidoBase().id}`);
        const payment = pago.payment as Record<string, unknown>;
        assert.equal(payment.status, "paid");
        assert.equal(payment.id, "CAPTURE123");
        const order = pago.order as Record<string, unknown>;
        assert.deepEqual(order.items, [{ name: "Audifonos", quantity: 1 }]);
        const customer = pago.customer as Record<string, unknown>;
        assert.equal(customer.phone, "59895227806");
        assert.equal(customer.name, "Yunier Lima Ricardo");
    });

    it("envía el secreto en x-nexo-webhook-secret y nunca en el body", async () => {
        const { llamadas, fetcher } = fetcherQueRegistra();
        await notificarCambioEstadoN8n(
            { prisma: prismaFalso(), config: configBase, fetcher },
            pedidoBase(),
            "PAGO_CONFIRMADO",
        );
        for (const llamada of llamadas) {
            const headers = llamada.init.headers as Record<string, string>;
            assert.equal(headers["x-nexo-webhook-secret"], SECRETO);
            assert.ok(!JSON.stringify(llamada.body).includes(SECRETO));
        }
    });

    it("un estado sin mapeo no genera ninguna llamada", async () => {
        const { llamadas, fetcher } = fetcherQueRegistra();
        await notificarCambioEstadoN8n(
            { prisma: prismaFalso(), config: configBase, fetcher },
            pedidoBase({ estado: "INCIDENCIA" }),
            "INCIDENCIA",
        );
        assert.equal(llamadas.length, 0);
    });

    it("un pago pendiente no emite payment-confirmed", async () => {
        const { llamadas, fetcher } = fetcherQueRegistra();
        await notificarCambioEstadoN8n(
            { prisma: prismaFalso(), config: configBase, fetcher },
            pedidoBase({ estado: "PENDIENTE_PAGO", paypalCaptureId: null }),
            "PENDIENTE_PAGO",
        );
        assert.equal(llamadas.length, 1);
        assert.ok(llamadaEsOrderStatus(llamadas[0]!));
    });

    it("deduplica: la misma transición dos veces genera una sola llamada", async () => {
        const prisma = prismaFalso();
        const { llamadas, fetcher } = fetcherQueRegistra();
        const deps: DependenciasN8n = { prisma, config: configBase, fetcher };
        const pedido = pedidoBase();
        await notificarCambioEstadoN8n(deps, pedido, "ENTREGADO");
        await notificarCambioEstadoN8n(deps, pedido, "ENTREGADO");
        assert.equal(llamadas.length, 1);
        assert.equal(
            (llamadas[0]!.body as { status?: string }).status,
            "delivered",
        );
    });

    it("estados distintos del mismo pedido sí generan eventos", async () => {
        const prisma = prismaFalso();
        const { llamadas, fetcher } = fetcherQueRegistra();
        const deps: DependenciasN8n = { prisma, config: configBase, fetcher };
        const pedido = pedidoBase();
        await notificarCambioEstadoN8n(deps, pedido, "PREPARANDO");
        await notificarCambioEstadoN8n(deps, pedido, "ENTREGADO");
        assert.equal(llamadas.length, 2);
    });

    it("si n8n no responde, no lanza y registra el error", async () => {
        const { fetcher } = fetcherQueRegistra(() => {
            throw new Error("ECONNREFUSED");
        });
        const prisma = prismaFalso();
        await assert.doesNotReject(() =>
            notificarCambioEstadoN8n(
                { prisma, config: configBase, fetcher },
                pedidoBase(),
                "PAGO_CONFIRMADO",
            ),
        );
        // Los intentos quedaron registrados con error en la tabla.
        const filas = await prisma.eventoNotificacionN8n.findMany();
        assert.ok(filas.length >= 1);
    });

    it("un evento fallido se reintenta en la siguiente llamada", async () => {
        const prisma = prismaFalso();
        let fallar = true;
        const { llamadas, fetcher } = fetcherQueRegistra(() => {
            if (fallar) throw new Error("ECONNREFUSED");
            return new Response("ok", { status: 200 });
        });
        const deps: DependenciasN8n = { prisma, config: configBase, fetcher };
        const pedido = pedidoBase();
        await notificarCambioEstadoN8n(deps, pedido, "ENTREGADO");
        assert.equal(llamadas.length, 1);
        fallar = false;
        await notificarCambioEstadoN8n(deps, pedido, "ENTREGADO");
        assert.equal(llamadas.length, 2);
        // Y una vez entregado, no vuelve a enviarse.
        await notificarCambioEstadoN8n(deps, pedido, "ENTREGADO");
        assert.equal(llamadas.length, 2);
    });

    it("sin N8N_WEBHOOK_BASE_URL no hace ninguna llamada", async () => {
        const { llamadas, fetcher } = fetcherQueRegistra();
        await notificarCambioEstadoN8n(
            {
                prisma: prismaFalso(),
                config: { ...configBase, n8nWebhookBaseUrl: "" },
                fetcher,
            },
            pedidoBase(),
            "PAGO_CONFIRMADO",
        );
        assert.equal(llamadas.length, 0);
    });
});

describe("n8n.service — reintento de eventos pendientes", () => {
    interface FilaReintento {
        eventId: string;
        tipo: string;
        estadoHttp: number | null;
        error: string | null;
        intentos: number;
        payload: Record<string, unknown> | null;
        actualizadoEn: Date;
    }

    /** Prisma mínimo que emula el filtro del findMany de reintentos. */
    function prismaReintento(filas: FilaReintento[]) {
        const corte = Date.now() - 2 * 60 * 1000;
        return {
            eventoNotificacionN8n: {
                findMany: async () =>
                    filas.filter(
                        (f) =>
                            f.intentos < 8 &&
                            f.actualizadoEn.getTime() < corte &&
                            f.payload !== null &&
                            (f.estadoHttp === null || f.estadoHttp >= 500),
                    ),
                update: async ({
                    where,
                    data,
                }: {
                    where: { eventId: string };
                    data: {
                        estadoHttp?: number | null;
                        error?: string | null;
                        intentos?: { increment: number };
                    };
                }) => {
                    const fila = filas.find((f) => f.eventId === where.eventId);
                    if (fila) {
                        if (data.estadoHttp !== undefined) {
                            fila.estadoHttp = data.estadoHttp;
                        }
                        if (data.error !== undefined) fila.error = data.error;
                        if (data.intentos) fila.intentos += data.intentos.increment;
                    }
                    return {};
                },
            },
        } as unknown as PrismaClient;
    }

    function filaBase(overrides: Partial<FilaReintento> = {}): FilaReintento {
        return {
            eventId: "order-status:abc:ENTREGADO",
            tipo: "order-status",
            estadoHttp: null,
            error: "ECONNREFUSED",
            intentos: 1,
            payload: { orderId: "abc", status: "delivered" },
            actualizadoEn: new Date(Date.now() - 10 * 60 * 1000),
            ...overrides,
        };
    }

    it("reenvía un evento fallido al webhook correcto y marca el resultado", async () => {
        const filas = [filaBase()];
        const { llamadas, fetcher } = fetcherQueRegistra();
        const resultado = await reintentarEventosN8nPendientes(
            { prisma: prismaReintento(filas), config: configBase, fetcher },
        );
        assert.equal(resultado.revisados, 1);
        assert.equal(resultado.entregados, 1);
        assert.equal(llamadas.length, 1);
        assert.ok(llamadas[0]!.url.endsWith("/webhook/nexo/order-status"));
        assert.equal(filas[0]!.estadoHttp, 200);
        assert.equal(filas[0]!.error, null);
    });

    it("no reintenta eventos entregados ni rechazados con 4xx", async () => {
        const filas = [
            filaBase({ eventId: "a", estadoHttp: 202 }),
            filaBase({ eventId: "b", estadoHttp: 400, error: "HTTP 400" }),
        ];
        const { llamadas, fetcher } = fetcherQueRegistra();
        const resultado = await reintentarEventosN8nPendientes(
            { prisma: prismaReintento(filas), config: configBase, fetcher },
        );
        assert.equal(resultado.revisados, 0);
        assert.equal(llamadas.length, 0);
    });

    it("un fallo del reintento queda registrado y se puede volver a intentar", async () => {
        const filas = [filaBase({ estadoHttp: 503, error: "HTTP 503" })];
        const { llamadas, fetcher } = fetcherQueRegistra(() => {
            throw new Error("timeout");
        });
        const resultado = await reintentarEventosN8nPendientes(
            { prisma: prismaReintento(filas), config: configBase, fetcher },
        );
        assert.equal(resultado.entregados, 0);
        assert.equal(llamadas.length, 1);
        assert.equal(filas[0]!.estadoHttp, null);
        assert.match(filas[0]!.error ?? "", /timeout/);
    });

    it("sin N8N_WEBHOOK_BASE_URL no hace llamadas", async () => {
        const { llamadas, fetcher } = fetcherQueRegistra();
        const resultado = await reintentarEventosN8nPendientes(
            {
                prisma: prismaReintento([filaBase()]),
                config: { ...configBase, n8nWebhookBaseUrl: "" },
                fetcher,
            },
        );
        assert.equal(resultado.revisados, 0);
        assert.equal(llamadas.length, 0);
    });
});

function llamadaEsOrderStatus(llamada: LlamadaFetch): boolean {
    return llamada.url.endsWith("/webhook/nexo/order-status");
}

describe("automatizacion → n8n", () => {
    function prismaAutomatizacion(historial: { estado: string }[]) {
        return {
            pedidoMarketplace: {
                findFirst: async () => pedidoBase({ historial }),
            },
            reglaAutomatizacionIA: { findMany: async () => [] },
            eventoNotificacionN8n: {
                create: async ({ data }: { data: { eventId: string } }) => data,
                update: async () => ({}),
            },
        } as unknown as PrismaClient;
    }

    it("estado sin cambio (historial idéntico) no emite eventos", async () => {
        const { llamadas, fetcher } = fetcherQueRegistra();
        const svc = createAutomatizacionService({
            prisma: prismaAutomatizacion([
                { estado: "PAGO_CONFIRMADO" },
                { estado: "PAGO_CONFIRMADO" },
            ]),
            config: configBase,
            marketplace: {} as never,
            fetcher,
        });
        await svc.notificarCambioEstadoPedido(
            "emp-1",
            pedidoBase().id,
            "PAGO_CONFIRMADO",
        );
        assert.equal(llamadas.length, 0);
    });
});
