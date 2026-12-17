# Nexo ERP → n8n → WhatsApp Gateway (Baileys)

Workflow corregido y listo para importar en n8n Community Edition.

**Flujo:** `Nexo ERP → webhook n8n → whatsapp-gateway (Baileys) → WhatsApp`

Nexo ERP es la fuente de verdad de los pedidos. El gateway solo envía
mensajes; nunca decide estados.

## Webhooks (los llama Nexo ERP)

| Ruta n8n | Evento | Payload (resumen) |
|---|---|---|
| `POST /webhook/nexo/payment-confirmed` | Pago verificado (`PAGO_CONFIRMADO`) | `eventId`, `type`, `payment{id,status,amount,currency,confirmedAt}`, `order{id,number,items[]}`, `customer{name,phone}` |
| `POST /webhook/nexo/order-status` | Cambio de estado | `eventId`, `type`, `orderId`, `status`, `order.number`, `customer{name,phone}`, `actualizadaEn` |

Ambos exigen la cabecera `x-nexo-webhook-secret` (la valida la
credencial del nodo Webhook, no código embebido).

## Endpoint que n8n consulta en Nexo

`GET {NEXO_API_BASE_URL}/api/n8n/pedidos/{orderId}/estado`
con la misma cabecera `x-nexo-webhook-secret`.

Devuelve `{ exito, datos: { orderId, numero, estado, estadoN8n,
actualizadaEn } }`. El seguimiento de 24 h solo se envía si
`estadoN8n` es `processing`, `shipped` u `out_for_delivery`.

## Configuración en n8n (tras importar)

### 1. Credenciales (Credentials → Header Auth)

Crear dos credenciales de tipo **Header Auth**:

- **Nexo Webhook Secret**
  - Header Name: `x-nexo-webhook-secret`
  - Header Value: el mismo valor de `NEXO_WEBHOOK_SECRET` del backend.
  - Se usa en: ambos Webhooks y en "Consultar estado del pedido".
- **WhatsApp Gateway API Key**
  - Header Name: `x-api-key`
  - Header Value: la `WHATSAPP_GATEWAY_API_KEY` del gateway.
  - Se usa en los tres nodos "Enviar … Baileys / aviso de estado".

En cada nodo con credencial aparece "REEMPLAZAR-CON-ID-CREDENCIAL":
abrir el nodo y seleccionar la credencial creada.

### 2. Variables de n8n (Settings → Variables) o variables de entorno

| Nombre | Valor | Uso |
|---|---|---|
| `NEXO_API_BASE_URL` | URL pública del backend | Consulta de estado del pedido |
| `WHATSAPP_GATEWAY_URL` | URL del gateway, p. ej. `http://whatsapp-gateway:3000` | Envío de mensajes |
| `SEGUIMIENTO_HORAS` | `24` (opcional) | Horas hasta el recordatorio |

Se leen como `$vars.NOMBRE` con respaldo `$env.NOMBRE`. Si se definen
como variables de entorno del contenedor n8n, también funcionan.

## Configuración del backend

```env
N8N_WEBHOOK_BASE_URL=http://localhost:5678   # dev local
# o http://n8n:5678 si el backend corre en la red Docker de Compose
NEXO_WEBHOOK_SECRET=<secreto-aleatorio-largo>
```

Producción (Render): `N8N_WEBHOOK_BASE_URL` debe ser la URL HTTPS
pública de tu n8n (no `localhost`).

## Notas

- Idempotencia: el backend deduplica por `eventId` (tabla
  `eventos_notificacion_n8n`) y el gateway por `idempotencyKey`.
- Si un evento falla al entregarse a n8n, el worker del backend lo
  reintenta automáticamente (payload persistido, máx. 8 intentos).
- El follow-up espera `SEGUIMIENTO_HORAS` (24 h por defecto) y consulta
  el estado real en Nexo antes de escribir.
- Activar el workflow solo después de configurar credenciales y
  variables. Configurar un **Error Workflow** en n8n para alertas.
