# Backend NexoERP

Express 5 + TypeScript (ESM) + Prisma 6 + PostgreSQL. Tests: `npm test`
(tsx --test). Typecheck: `npx tsc --noEmit`.

## Notificaciones de pedidos — n8n + Baileys (canal oficial)

- Arquitectura: **Nexo ERP → webhook n8n → whatsapp-gateway (Baileys) →
  WhatsApp**. El backend NUNCA habla con Baileys ni con proveedores de
  WhatsApp directamente para notificaciones de pedidos.
- Módulo `src/modules/n8n/n8n.service.ts`:
  - `POST {N8N_WEBHOOK_BASE_URL}/webhook/nexo/payment-confirmed` cuando el
    pedido queda `PAGO_CONFIRMADO` (capture PayPal o webhook
    PAYMENT.CAPTURE.COMPLETED — nunca por dato del frontend).
  - `POST {N8N_WEBHOOK_BASE_URL}/webhook/nexo/order-status` en cada
    transición real (`mapearEstadoN8n`: processing/shipped/
    out_for_delivery/delivered/cancelled/refunded…).
  - Cabecera `x-nexo-webhook-secret` = `NEXO_WEBHOOK_SECRET` (mismo valor
    que valida el workflow de n8n). Timeout 15 s; nunca propaga errores.
- Dedupe durable: tabla `EventoNotificacionN8n` (`eventId` único
  determinista, `payload` JSONB persistido). Un evento entregado (2xx)
  no se repite; uno fallido lo reintenta `reintentarEventosN8nPendientes`
  desde el worker (`n8n-eventos-pendientes`, cada 60 s, máx. 8 intentos,
  solo errores transitorios: sin respuesta o HTTP >= 500).
- Consulta de estado para n8n: `GET /api/n8n/pedidos/:orderId/estado`
  (`src/routes/n8n.routes.ts`), autenticado con la cabecera
  `x-nexo-webhook-secret` (timing-safe). Devuelve `estado` del ERP y
  `estadoN8n` mapeado. El workflow lo usa antes del seguimiento.
- Workflow de referencia corregido: `n8n/nexo-whatsapp-baileys.workflow.json`
  (ver `n8n/README.md` para credenciales y variables).
- Emisión: `automatizacionService.notificarCambioEstadoPedido` (embudo
  único de cambios de estado: capture, webhook PayPal, operador,
  cancelación). Guard anti-duplicados por historial + eventId.
- En producción `N8N_WEBHOOK_BASE_URL` debe ser una URL HTTPS pública de
  n8n (no localhost).

## WhatsApp (Twilio) — LEGADO, fuera del flujo de pedidos

> Las notificaciones de pedidos ya NO usan este módulo (ver sección n8n).
> Queda solo como bandeja del operador y canal del asistente IA hasta que
> se migre a Baileys. No usar como fallback de notificaciones.

- Bandeja del operador + canal alternativo del asistente IA

- Bandeja del operador + canal alternativo del asistente IA
  (`ConversacionIA.canal = TWILIO`).
- Modelos: `CuentaTwilioWhatsapp` (credenciales por empresa, token cifrado
  con `modules/comun/cifrado.ts`), `ConversacionWhatsapp`, `MensajeWhatsapp`.
- Webhooks públicos (firma `X-Twilio-Signature`, sin JWT):
  - `POST /api/whatsapp/webhook` — mensajes entrantes.
  - `POST /api/whatsapp/status` — estados de entrega.
- La firma se valida probando el auth token de cada cuenta activa; el token
  que valida identifica la empresa. `TWILIO_WEBHOOK_URL` debe coincidir
  exactamente con la URL pública configurada en Twilio (usar túnel HTTPS en
  local, p. ej. ngrok).
- Endpoints privados: `/api/whatsapp/conversaciones*`, `/api/whatsapp/cuenta*`.
- Envíos: texto libre solo dentro de la ventana de sesión de 24 h. Los
  mensajes iniciados por la empresa (OTP de verificación, notificaciones de
  pedido en `notificaciones.ts`) requieren Content Templates aprobados en
  Twilio (error 21654 si falta).
- `TWILIO_ENVIRONMENT=sandbox|production` selecciona el juego de plantillas
  (`modules/whatsapp/plantillas.ts`):
  - sandbox → `TWILIO_SANDBOX_*_TEMPLATE_SID` con las variables FIJAS de las
    plantillas preaprobadas del Sandbox (Verification Codes: 2 vars;
    Order Notifications: 4 vars).
  - production → `TWILIO_*_TEMPLATE_SID` con plantillas propias
    (OTP {{1}}=código; notificación {{1}}=texto).
- Normalización: teléfonos uruguayos con 0 inicial (`095…`) se corrigen a
  `+59895…` antes de enviar (`normalizarTelefonoE164` en `twilio.ts`).

## Nexo AI Automation — `src/modules/ia/`

- Proveedores: Gemini → OpenRouter → Ollama (fallback), API keys por empresa
  cifradas o globales por env.
- Webhook Meta: `GET|POST /api/ia/webhook/whatsapp` (rawBody + HMAC).
- Mensajes entrantes quedan en `MensajeIA` (`procesadoEn = null`) y los
  procesan el worker y/o `asistenteService.procesarMensaje` con claim atómico.
