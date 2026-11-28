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

## Nexo AI Automation — `src/modules/ia/`

- Proveedores: Gemini → OpenRouter → Ollama (fallback), API keys por empresa
  cifradas o globales por env.
- Webhook Meta: `GET|POST /api/ia/webhook/whatsapp` (rawBody + HMAC).
- Mensajes entrantes quedan en `MensajeIA` (`procesadoEn = null`) y los
  procesan el worker y/o `asistenteService.procesarMensaje` con claim atómico.
