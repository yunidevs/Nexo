import { Router, urlencoded } from "express";
import type { AppConfig } from "../config.js";
import { createWhatsappController } from "../controllers/whatsapp.controller.js";
import { createAuthMiddleware } from "../middleware/auth.middleware.js";
import type { AuthService } from "../modules/auth/auth.service.js";
import type { WhatsappService } from "../modules/whatsapp/whatsapp.service.js";

/**
 * Rutas del módulo WhatsApp (Twilio).
 *
 * - POST /webhook  → público, mensajes entrantes (firma X-Twilio-Signature).
 * - POST /status   → público, actualizaciones de estado de entrega.
 * - /*            → bandeja y configuración, requiere sesión JWT.
 *
 * Twilio envía los webhooks como application/x-www-form-urlencoded, por lo
 * que esas rutas llevan su propio parser (el JSON global no aplica).
 */
export function createWhatsappRoutes(
    config: AppConfig,
    servicio: WhatsappService,
    authService: AuthService,
) {
    const router = Router();
    const controller = createWhatsappController(servicio);
    const parserFormulario = urlencoded({ extended: false, limit: "64kb" });

    router.post("/webhook", parserFormulario, controller.recibirWebhook);
    router.post("/status", parserFormulario, controller.recibirEstado);

    router.use(
        createAuthMiddleware(
            config.jwtSecret,
            (id, empresaId) => authService.validarSesion(id, empresaId),
        ),
    );

    router.get("/conversaciones", controller.listarConversaciones);
    router.get("/conversaciones/:id", controller.obtenerConversacion);
    router.post("/conversaciones/:id/mensajes", controller.enviarMensaje);
    router.post("/conversaciones/:id/leida", controller.marcarLeida);
    router.patch("/conversaciones/:id", controller.actualizarConversacion);

    router.get("/cuenta", controller.obtenerCuenta);
    router.put("/cuenta", controller.guardarCuenta);
    router.post("/cuenta/verificar", controller.verificarCuenta);
    router.post("/cuenta/probar", controller.probarEnvio);

    return router;
}
