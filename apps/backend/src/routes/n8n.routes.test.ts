import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config.js";
import { errorHandler } from "../middleware/error-handler.js";
import { createN8nRoutes } from "./n8n.routes.js";

const SECRETO = "secreto-compartido-de-prueba";
const PEDIDO_ID = "a10c2c52-f05f-45ea-944b-dc29bb215521";

const configConSecreto = {
    nexoWebhookSecret: SECRETO,
} as AppConfig;

function prismaFalso(estado: string | null = "ENTREGADO") {
    return {
        pedidoMarketplace: {
            findUnique: async () =>
                estado === null
                    ? null
                    : {
                          id: PEDIDO_ID,
                          estado,
                          actualizadaEn: new Date("2026-11-30T12:00:00.000Z"),
                      },
        },
    } as unknown as PrismaClient;
}

async function conServidor(
    config: AppConfig,
    prisma: PrismaClient,
    ejecutar: (base: string) => Promise<void>,
) {
    const app = express();
    app.use("/api/n8n", createN8nRoutes(config, prisma));
    app.use(errorHandler);
    const server: Server = app.listen(0);
    try {
        const { port } = server.address() as AddressInfo;
        await ejecutar(`http://127.0.0.1:${port}`);
    } finally {
        server.close();
    }
}

describe("GET /api/n8n/pedidos/:orderId/estado", () => {
    it("rechaza sin cabecera de secreto", async () => {
        await conServidor(configConSecreto, prismaFalso(), async (base) => {
            const res = await fetch(
                `${base}/api/n8n/pedidos/${PEDIDO_ID}/estado`,
            );
            assert.equal(res.status, 401);
        });
    });

    it("rechaza con secreto incorrecto", async () => {
        await conServidor(configConSecreto, prismaFalso(), async (base) => {
            const res = await fetch(
                `${base}/api/n8n/pedidos/${PEDIDO_ID}/estado`,
                { headers: { "x-nexo-webhook-secret": "incorrecto" } },
            );
            assert.equal(res.status, 401);
        });
    });

    it("devuelve 503 si el servidor no tiene secreto configurado", async () => {
        await conServidor(
            { nexoWebhookSecret: "" } as AppConfig,
            prismaFalso(),
            async (base) => {
                const res = await fetch(
                    `${base}/api/n8n/pedidos/${PEDIDO_ID}/estado`,
                    {
                        headers: {
                            "x-nexo-webhook-secret": SECRETO,
                        },
                    },
                );
                assert.equal(res.status, 503);
            },
        );
    });

    it("devuelve el estado real del pedido mapeado al contrato n8n", async () => {
        await conServidor(configConSecreto, prismaFalso("ENTREGADO"), async (base) => {
            const res = await fetch(
                `${base}/api/n8n/pedidos/${PEDIDO_ID}/estado`,
                { headers: { "x-nexo-webhook-secret": SECRETO } },
            );
            assert.equal(res.status, 200);
            const cuerpo = (await res.json()) as {
                datos: { estado: string; estadoN8n: string | null };
            };
            assert.equal(cuerpo.datos.estado, "ENTREGADO");
            assert.equal(cuerpo.datos.estadoN8n, "delivered");
        });
    });

    it("estadoN8n es null para estados sin equivalente en el workflow", async () => {
        await conServidor(configConSecreto, prismaFalso("INCIDENCIA"), async (base) => {
            const res = await fetch(
                `${base}/api/n8n/pedidos/${PEDIDO_ID}/estado`,
                { headers: { "x-nexo-webhook-secret": SECRETO } },
            );
            assert.equal(res.status, 200);
            const cuerpo = (await res.json()) as {
                datos: { estadoN8n: string | null };
            };
            assert.equal(cuerpo.datos.estadoN8n, null);
        });
    });

    it("devuelve 404 si el pedido no existe", async () => {
        await conServidor(configConSecreto, prismaFalso(null), async (base) => {
            const res = await fetch(
                `${base}/api/n8n/pedidos/${PEDIDO_ID}/estado`,
                { headers: { "x-nexo-webhook-secret": SECRETO } },
            );
            assert.equal(res.status, 404);
        });
    });
});
