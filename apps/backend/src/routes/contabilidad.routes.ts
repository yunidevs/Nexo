import { Router } from "express";
import type { AppConfig } from "../config.js";
import { createContabilidadController } from "../controllers/contabilidad.controller.js";
import { createAuthMiddleware } from "../middleware/auth.middleware.js";
import type { AuthService } from "../modules/auth/auth.service.js";
import {
    createContabilidadService,
    type ContabilidadService,
} from "../modules/contabilidad/contabilidad.service.js";
import { prisma } from "../database.js";

export function createContabilidadRoutes(
    config: AppConfig,
    authService: AuthService,
    service: ContabilidadService = createContabilidadService(prisma),
) {
    const router = Router();
    const controller = createContabilidadController(service);
    router.use(
        createAuthMiddleware(
            config.jwtSecret,
            (id, empresaId) => authService.validarSesion(id, empresaId),
        ),
    );
    router.get("/cuentas", controller.listarCuentas);
    router.get("/saldos", controller.obtenerSaldos);
    router.get("/balance", controller.obtenerBalance);
    router.get("/resultados", controller.obtenerResultados);
    router.get("/asientos", controller.listarAsientos);
    return router;
}
