import { timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { AppError } from "../errors/app-error.js";
import { mapearEstadoN8n } from "../modules/n8n/n8n.service.js";

/**
 * Endpoints internos para n8n (workflow de notificaciones WhatsApp).
 *
 * No usan JWT: la autenticación es el secreto compartido
 * `x-nexo-webhook-secret` (NEXO_WEBHOOK_SECRET), el mismo que valida el
 * workflow de n8n en sentido contrario. Nexo ERP sigue siendo la fuente
 * de verdad del estado del pedido: el seguimiento programado de n8n
 * consulta aquí antes de enviar recordatorios.
 */

const pedidoIdSchema = z.string().uuid();

function secretoValido(recibido: string, esperado: string): boolean {
    const a = Buffer.from(recibido);
    const b = Buffer.from(esperado);
    return a.length === b.length && timingSafeEqual(a, b);
}

export function createN8nRoutes(
    config: AppConfig,
    prisma: PrismaClient,
): Router {
    const router = Router();

    router.use((req, _res, next) => {
        if (!config.nexoWebhookSecret) {
            next(
                new AppError(
                    "INTEGRACION_NO_CONFIGURADA",
                    "La integración con n8n no está configurada en el servidor.",
                    503,
                ),
            );
            return;
        }
        const recibido = req.header("x-nexo-webhook-secret") ?? "";
        if (!secretoValido(recibido, config.nexoWebhookSecret)) {
            next(
                new AppError(
                    "NO_AUTORIZADO",
                    "La credencial de integración no es válida.",
                    401,
                ),
            );
            return;
        }
        next();
    });

    /**
     * Estado real del pedido para el workflow de n8n. Devuelve el estado
     * interno del ERP y su equivalente en el contrato del workflow
     * (`estadoN8n`: processing/shipped/out_for_delivery/delivered/
     * cancelled/refunded; null si el estado no tiene equivalente).
     */
    router.get("/pedidos/:orderId/estado", async (req, res, next) => {
        try {
            const orderId = pedidoIdSchema.safeParse(req.params.orderId);
            if (!orderId.success) {
                throw new AppError(
                    "PEDIDO_NO_ENCONTRADO",
                    "El identificador del pedido no es válido.",
                    404,
                );
            }
            const pedido = await prisma.pedidoMarketplace.findUnique({
                where: { id: orderId.data },
                select: {
                    id: true,
                    estado: true,
                    actualizadaEn: true,
                },
            });
            if (!pedido) {
                throw new AppError(
                    "PEDIDO_NO_ENCONTRADO",
                    "El pedido no existe.",
                    404,
                );
            }
            res.json({
                exito: true,
                datos: {
                    orderId: pedido.id,
                    numero: `NX-${pedido.id.slice(0, 8).toUpperCase()}`,
                    estado: pedido.estado,
                    estadoN8n: mapearEstadoN8n(pedido.estado),
                    actualizadaEn: pedido.actualizadaEn.toISOString(),
                },
            });
        } catch (error) {
            next(error);
        }
    });

    return router;
}
