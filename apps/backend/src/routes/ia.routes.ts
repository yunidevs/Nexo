import { Router } from "express";
import type { AppConfig } from "../config.js";
import { createIaController } from "../controllers/ia.controller.js";
import { createAuthMiddleware } from "../middleware/auth.middleware.js";
import type { AuthService } from "../modules/auth/auth.service.js";
import type { AutomatizacionService } from "../modules/ia/automatizacion.service.js";
import type { IaAdminService } from "../modules/ia/ia-admin.service.js";
import type { WebhookWhatsappHandler } from "../modules/ia/whatsapp-webhook.service.js";

/**
 * Rutas del módulo Nexo AI Automation.
 *
 * - /webhook/whatsapp  → público, lo invoca Meta (verificación GET + eventos POST).
 * - /gestion/*         → panel del ERP, requiere sesión y aísla por empresaId.
 */
export function createIaRoutes(
    config: AppConfig,
    admin: IaAdminService,
    webhook: WebhookWhatsappHandler,
    automatizacion: AutomatizacionService | undefined,
    authService: AuthService,
) {
    const router = Router();
    const controller = createIaController(admin, webhook, automatizacion);

    // Webhook público de WhatsApp Cloud API.
    router.get("/webhook/whatsapp", controller.verificarWebhook);
    router.post("/webhook/whatsapp", controller.recibirWebhook);

    // Resto de endpoints: autenticados.
    router.use(
        createAuthMiddleware(
            config.jwtSecret,
            (id, empresaId) => authService.validarSesion(id, empresaId),
        ),
    );

    router.get("/configuracion", controller.obtenerConfiguracion);
    router.patch("/configuracion", controller.actualizarConfiguracion);

    router.get("/whatsapp", controller.obtenerCuentaWhatsapp);
    router.put("/whatsapp", controller.guardarCuentaWhatsapp);
    router.post("/whatsapp/verificar", controller.verificarWhatsapp);
    router.post(
        "/whatsapp/verify-token",
        controller.generarVerifyToken,
    );

    router.get("/proveedores/uso", controller.obtenerUsoProveedores);
    router.post(
        "/proveedores/:proveedor/probar",
        controller.probarProveedor,
    );

    router.get("/conversaciones", controller.listarConversaciones);
    router.get(
        "/conversaciones/:id",
        controller.obtenerConversacion,
    );
    router.patch(
        "/conversaciones/:id/estado",
        controller.cambiarEstadoConversacion,
    );
    router.post(
        "/conversaciones/:id/responder",
        controller.responderConversacion,
    );

    router.get("/automatizaciones", controller.listarReglas);
    router.post("/automatizaciones", controller.crearRegla);
    router.patch("/automatizaciones/:id", controller.actualizarRegla);
    router.delete("/automatizaciones/:id", controller.eliminarRegla);

    router.get("/transferencias", controller.listarTransferencias);
    router.get("/oportunidades", controller.listarOportunidades);
    router.patch(
        "/oportunidades/:id",
        controller.actualizarOportunidad,
    );

    router.get("/registros", controller.listarEjecuciones);
    router.get("/estadisticas", controller.obtenerEstadisticas);
    router.post("/automatizaciones/evento", controller.dispararEvento);

    return router;
}
