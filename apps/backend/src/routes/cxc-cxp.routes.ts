import { Router } from "express";
import type { AppConfig } from "../config.js";
import { createCxcCxpController } from "../controllers/cxc-cxp.controller.js";
import { createAuthMiddleware } from "../middleware/auth.middleware.js";
import type { AuthService } from "../modules/auth/auth.service.js";
import {
    createCxcCxpService,
    type CxcCxpService,
} from "../modules/cxc-cxp/cxc-cxp.service.js";
import { prisma } from "../database.js";

export function createCxcCxpRoutes(
    config: AppConfig,
    authService: AuthService,
    service: CxcCxpService = createCxcCxpService(prisma),
) {
    const router = Router();
    const controller = createCxcCxpController(service);
    router.use(
        createAuthMiddleware(
            config.jwtSecret,
            (id, empresaId) => authService.validarSesion(id, empresaId),
        ),
    );
    router.get("/cxc", controller.listarCxc);
    router.get("/cxp", controller.listarCxp);
    return router;
}
