import { Router } from "express";
import type { AppConfig } from "../config.js";
import { createFacturacionController } from "../controllers/facturacion.controller.js";
import { createAuthMiddleware } from "../middleware/auth.middleware.js";
import type { AuthService } from "../modules/auth/auth.service.js";
import {
    createFacturacionService,
    type FacturacionService,
} from "../modules/facturacion/facturacion.service.js";
import { prisma } from "../database.js";

export function createFacturacionRoutes(
    config: AppConfig,
    authService: AuthService,
    service: FacturacionService = createFacturacionService(prisma),
) {
    const router = Router();
    const controller = createFacturacionController(service);
    router.use(
        createAuthMiddleware(
            config.jwtSecret,
            (id, empresaId) => authService.validarSesion(id, empresaId),
        ),
    );
    router.get("/", controller.listar);
    router.get("/:id", controller.obtener);
    return router;
}
