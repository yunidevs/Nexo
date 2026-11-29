# Backend NexoERP

Express 5 + TypeScript (ESM) + Prisma 6 + PostgreSQL. Tests: `npm test`
(tsx --test). Typecheck: `npx tsc --noEmit`.

## WhatsApp (Twilio) — módulo `src/modules/whatsapp/`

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
