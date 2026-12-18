# Arquitectura de NexoERP

NexoERP es un monolito modular: un único repositorio npm workspaces con dos
aplicaciones que comparten el contrato implícito de la API REST.

```
apps/
  backend/    API Express 5 + Prisma 6 + PostgreSQL (TypeScript, ESM)
  frontend/   Next.js 16 App Router + Tailwind CSS 4 (TypeScript)
docs/         Documentación del proyecto
```

## Backend (`apps/backend`)

Capas por módulo en `src/modules/<dominio>/`:

- `routes/` — definición de endpoints Express y validación Zod de entrada.
- `controllers/` — traducción HTTP ↔ servicio (status codes, envelope).
- `services/` (o `*.service.ts`) — lógica de negocio y acceso a datos vía Prisma.
- `middleware/` — autenticación JWT en cookie, rate limiting, manejo de errores.
- `app.ts` — composición: `createApp(config, ...dependencias)` con inyección
  para tests; monta rutas y middleware globales (helmet, cors, cookies).
- `server.ts` — entrypoint HTTP.
- `worker.ts` — entrypoint de tareas programadas (ver `operacion.md`).

### Convenciones de API

Toda respuesta usa el mismo envelope:

```json
{ "exito": true, "datos": { }, "mensaje": "opcional" }
{ "exito": false, "error": { "codigo": "...", "mensaje": "..." } }
```

- Autenticación ERP: cookie HttpOnly `nexo_sesion` con JWT de 8 h
  (`Usuario`, roles ADMINISTRADOR/VENDEDOR/ALMACENERO). La sesión se
  renueva de forma deslizante: el workspace llama a
  `POST /api/autenticacion/renovar-sesion` cada 20 min y al recuperar el
  foco; si la sesión ya no es válida el frontend redirige al login con
  `?volver=<ruta>` para regresar tras re-autenticarse.
- Autenticación de comprador del marketplace: cookie `nexo_cliente` con JWT
  propio (`tipo: "cliente"`, misma duración), cuenta global `CuentaCliente`,
  con renovación equivalente en `POST /api/cuenta-clientes/renovar-sesion`.
- Cerrar sesión limpia ambas cookies en ambos flujos.
- Multi-tenancy: todo dato de negocio lleva `empresaId`; los servicios lo
  filtran siempre. Nunca confiar en ids sin empresa.
- Seguridad de mutaciones: `middleware/csrf.middleware.ts` exige, en
  métodos no seguros que portan cookie de sesión, un `Origin` permitido
  (CORS_ORIGIN/FRONTEND_URL) o `Sec-Fetch-Site: same-origin|same-site`.
  En producción las cookies usan `SameSite=None; Secure` porque frontend
  y API viven en dominios distintos; las respuestas `/api` se sirven con
  `Cache-Control: no-store`.

### Estado actual y dirección

- Pagos: PayPal Orders API con verificación de firma en webhooks e
  idempotencia por `paypalCaptureId`.
- Marketplace: checkout con reserva de stock (`stockReservado`), pedidos
  multi-estado con `SeguimientoPedido`, comisión configurable.
- Pagos del marketplace: PayPal Orders API con webhooks firmados e
  idempotencia, más métodos locales por tienda (`aceptaTransferencia`,
  `aceptaEfectivo`, `instruccionesPagoLocal` en `Empresa`). Los pedidos
  locales quedan `PENDIENTE_PAGO` hasta 72 h y el vendedor los confirma o
  rechaza desde `/marketplace/gestion` (`confirmar-pago`/`rechazar-pago`),
  ejecutando la misma confirmación de venta que la captura de PayPal.
- Tareas programadas: `worker.ts` (pedidos vencidos cada 60 s). El barrido
  perezoso dentro de requests se mantiene como fallback.
- Cache/opcional: `src/lib/redis.ts`, cliente RESP mínimo sin dependencias,
  activo solo con `REDIS_URL`.
- Contabilidad: partida doble en `CuentaContable`/`AsientoContable`/
  `LineaAsiento`. Plan de cuentas estándar por empresa y asientos
  automáticos e idempotentes desde ventas, compras y pagos (módulo
  `modules/contabilidad`). Endpoints en `/api/contabilidad/*`.
- Facturación: documento fiscal por venta (`Factura`, numeración correlativa
  por empresa con lock `FOR UPDATE`, idempotente por `ventaId`). Se emite en
  la misma transacción de la venta y se anula al cancelarla. Endpoints en
  `/api/facturas/*` (solo lectura; la emisión es automática).
- Impuestos: IVA por producto (`Producto.tasaIva`, `null` = tasa general de
  la empresa) con discriminación por línea en `detalles_ventas`,
  `detalles_compras` y `detalles_pedidos_marketplace` (`tasaIva`+`impuesto`).
  El descuento de venta se prorratea por línea; `Venta.tasaImpuesto` guarda
  la tasa efectiva resultante.
- Facturación electrónica: `modules/fiscal` define el contrato
  `AdaptadorFiscal` por país (`Empresa.pais`, default `UY`). El adaptador
  HTTP genérico envía la factura al proveedor configurado por
  `CFE_PROVEEDOR_URL`/`CFE_PROVEEDOR_TOKEN` post-commit (best-effort); el
  resultado queda en `Factura.cfeEstado`/`cfeNumero`/`cfeFecha`
  (TIMBRADO/PENDIENTE/ERROR). Sin proveedor configurado queda PENDIENTE.
- Cartera (CxC/CxP): `modules/cxc-cxp` calcula saldos pendientes desde
  `ventas`/`compras` + `pagos` (sin tablas nuevas), con aging por antigüedad
  del documento (corriente ≤30 días, 31-60, 61-90, +90). Endpoints en
  `/api/cxc-cxp/cxc` y `/api/cxc-cxp/cxp`; página `/cartera` en el frontend.

## Frontend (`apps/frontend`)

Next.js 16 App Router, React 19, Tailwind v4, componentes mayormente
`"use client"` con estado local. Páginas públicas del marketplace
(`app/marketplace/(catalogo)/*`), zona de comprador (`app/cuenta/*`),
páginas transaccionales (`app/marketplace/gestion|resultado|seguimiento`),
panel ERP (páginas de primer nivel: `dashboard`, `clientes`, `ventas`,
etc.) y landing (`app/page.tsx`).

`app/proxy.ts` (convención `proxy` de Next 16, antes `middleware`) añade
`X-Robots-Tag: noindex, nofollow` a todas las rutas privadas y
transaccionales; `robots.ts` además las excluye del rastreo. Las páginas
del ERP son client components: su título de pestaña lo fija
`WorkspaceShell` según la ruta activa.

SEO del marketplace: las páginas públicas del catálogo
(`marketplace`, `productos`, `categorias`, `empresas`, `producto/[id]`,
`tienda/[slug]`) son Server Components que fetchean la API en el servidor.
Las interactivas (`producto`, `tienda`, `productos`) separan la vista
cliente en archivos `vista-*.tsx`/`catalogo-cliente.tsx` que reciben datos
por props. Todas exportan `generateMetadata` (título, descripción,
canonical, OG) y las fichas incluyen JSON-LD (`Product`+`Offer`+
`BreadcrumbList`, `Store`); la portada añade `Organization`+`WebSite`.
`app/opengraph-image.tsx` genera la imagen OG de marca.
`sitemap.ts` y `robots.ts` generan `sitemap.xml`/`robots.txt`
dinámicos desde la API pública; la base del sitio se configura con
`NEXT_PUBLIC_SITE_URL` (obligatoria en producción para canonicals,
sitemap y JSON-LD absolutos).

## Infraestructura (sin contenedores)

- PostgreSQL local o Supabase vía `DATABASE_URL` (ver `operacion.md`).
- Redis opcional vía `REDIS_URL`.
- CI: `.github/workflows/ci.yml` (typecheck, lint, tests, build).
- Despliegue: procesos Node nativos (PM2, systemd, Task Scheduler, etc.).
