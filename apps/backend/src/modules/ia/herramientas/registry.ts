import { randomUUID } from "node:crypto";
import {
    EstadoConversacionIA,
    EstadoOportunidadIA,
    EstadoTransferenciaIA,
    Prisma,
    type PrismaClient,
} from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../../../config.js";
import { AppError } from "../../../errors/app-error.js";
import type { MarketplaceService } from "../../marketplace/marketplace.service.js";
import type {
    ContextoConversacionIa,
    HerramientaIaSpec,
    ItemBorradorPedido,
    PedidoBorradorIa,
} from "../ia.types.js";

/**
 * Registro de herramientas controladas que el asistente puede invocar.
 * El modelo solo propone la llamada; aquí se valida con zod, se ejecuta
 * contra los servicios reales del ERP y se registra la ejecución. La IA
 * nunca toca la base de datos directamente ni ejecuta código arbitrario.
 */

export interface CapabilitiesIa {
    pedidos: boolean;
    seguimiento: boolean;
    recomendaciones: boolean;
    crearClientes: boolean;
}

export interface ContextoHerramientaIa {
    prisma: PrismaClient;
    config: AppConfig;
    empresaId: string;
    conversacionId: string;
    telefono: string;
    clienteId: string | null;
    contexto: ContextoConversacionIa;
    guardarContexto: (contexto: ContextoConversacionIa) => Promise<void>;
    marketplace: MarketplaceService;
    capacidades: CapabilitiesIa;
}

export interface HerramientaIa {
    spec: HerramientaIaSpec;
    ejecutar: (
        argumentos: Record<string, unknown>,
        contexto: ContextoHerramientaIa,
    ) => Promise<unknown>;
}

const productoPublicoSelect = {
    id: true,
    sku: true,
    nombre: true,
    precioVenta: true,
    costo: true,
    categoria: true,
    imagenUrl: true,
    stock: true,
    stockReservado: true,
    tasaIva: true,
    activo: true,
    publicadoMarketplace: true,
} satisfies Prisma.ProductoSelect;

type ProductoFila = Prisma.ProductoGetPayload<{
    select: typeof productoPublicoSelect;
}>;

function productoParaIa(producto: ProductoFila) {
    return {
        id: producto.id,
        sku: producto.sku,
        nombre: producto.nombre,
        precio: Number(producto.precioVenta).toFixed(2),
        categoria: producto.categoria,
        imagenUrl: producto.imagenUrl,
        disponible: Math.max(
            0,
            producto.stock - producto.stockReservado,
        ),
    };
}

const esquemaProductoId = z.object({
    productoId: z.string().uuid(),
});

const esquemaBusqueda = z.object({
    consulta: z.string().trim().min(1).max(160),
    limite: z.number().int().min(1).max(10).optional(),
});

const esquemaItemsPedido = z.object({
    items: z
        .array(
            z.object({
                productoId: z.string().uuid(),
                cantidad: z.number().int().min(1).max(100),
            }),
        )
        .min(1)
        .max(30),
    datosCliente: z
        .object({
            nombre: z.string().trim().min(2).max(100).optional(),
            correo: z.string().trim().email().max(254).optional(),
            departamento: z.string().trim().min(1).max(80).optional(),
            localidad: z.string().trim().min(2).max(120).optional(),
            direccion: z.string().trim().min(5).max(300).optional(),
        })
        .optional(),
});

const esquemaTexto = (max: number) =>
    z.object({ texto: z.string().trim().min(1).max(max) });

const VIGENCIA_BORRADOR_MS = 30 * 60 * 1000;

const CAMPOS_REQUERIDOS_CHECKOUT = [
    "nombre",
    "correo",
    "departamento",
    "localidad",
    "direccion",
] as const;

function borradorVigente(borrador: PedidoBorradorIa): boolean {
    const actualizado = new Date(borrador.actualizadoEn).getTime();
    return Date.now() - actualizado < VIGENCIA_BORRADOR_MS;
}

async function cargarProductosParaPedido(
    prisma: PrismaClient,
    empresaId: string,
    items: { productoId: string; cantidad: number }[],
): Promise<{
    items: ItemBorradorPedido[];
    problemas: string[];
    subtotal: Prisma.Decimal;
    impuesto: Prisma.Decimal;
    totalEstimado: Prisma.Decimal;
}> {
    const empresa = await prisma.empresa.findUnique({
        where: { id: empresaId },
        select: { tasaImpuesto: true, costoEnvio: true },
    });
    if (!empresa) {
        throw new AppError(
            "EMPRESA_NO_ENCONTRADA",
            "La empresa no existe.",
            404,
        );
    }
    const ids = items.map((item) => item.productoId);
    const productos = await prisma.producto.findMany({
        where: {
            id: { in: ids },
            empresaId,
            activo: true,
            publicadoMarketplace: true,
        },
        select: productoPublicoSelect,
    });
    const porId = new Map(productos.map((p) => [p.id, p]));

    const lineas: ItemBorradorPedido[] = [];
    const problemas: string[] = [];
    let subtotal = new Prisma.Decimal(0);
    let impuesto = new Prisma.Decimal(0);

    for (const item of items) {
        const producto = porId.get(item.productoId);
        if (!producto) {
            problemas.push(
                `El producto ${item.productoId} no está disponible en el catálogo publicado.`,
            );
            continue;
        }
        const disponible = Math.max(
            0,
            producto.stock - producto.stockReservado,
        );
        if (disponible < item.cantidad) {
            problemas.push(
                `No hay existencias suficientes de "${producto.nombre}" (disponible: ${disponible}).`,
            );
        }
        const subtotalLinea = producto.precioVenta.mul(item.cantidad);
        const tasa = producto.tasaIva ?? empresa.tasaImpuesto;
        const impuestoLinea = subtotalLinea
            .mul(tasa)
            .div(100)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        subtotal = subtotal.add(subtotalLinea);
        impuesto = impuesto.add(impuestoLinea);
        lineas.push({
            productoId: producto.id,
            nombre: producto.nombre,
            cantidad: item.cantidad,
            precioUnitario: producto.precioVenta.toFixed(2),
            disponible,
        });
    }

    const totalEstimado = subtotal
        .add(impuesto)
        .add(empresa.costoEnvio);

    return { items: lineas, problemas, subtotal, impuesto, totalEstimado };
}

function construirResumenBorrador(
    borrador: PedidoBorradorIa,
): string {
    const lineas = borrador.items.map(
        (item) =>
            `• ${item.cantidad} x ${item.nombre} — ${item.precioUnitario} c/u`,
    );
    return [
        "RESUMEN DEL PEDIDO:",
        ...lineas,
        "",
        `Estado: ${borrador.estado === "LISTO_PARA_CONFIRMAR" ? "LISTO PARA CONFIRMAR" : "RECOLECTANDO DATOS"}`,
        borrador.faltantes.length > 0
            ? `Datos faltantes: ${borrador.faltantes.join(", ")}`
            : "Todos los datos completos.",
    ].join("\n");
}

export function crearRegistroHerramientas(): HerramientaIa[] {
    return [
        {
            spec: {
                nombre: "buscarProductos",
                descripcion:
                    "Busca productos del catálogo publicado de la empresa por nombre, SKU o categoría. Devuelve precio, disponibilidad y datos reales del ERP. Úsala siempre antes de recomendar o agregar productos a un pedido.",
                parametros: {
                    type: "object",
                    properties: {
                        consulta: {
                            type: "string",
                            description:
                                "Texto a buscar: nombre del producto, SKU, categoría o descripción.",
                        },
                        limite: {
                            type: "integer",
                            description: "Máximo de resultados (1-10).",
                        },
                    },
                    required: ["consulta"],
                },
            },
            ejecutar: async (argumentos, contexto) => {
                const args = esquemaBusqueda.parse(argumentos);
                const { prisma, empresaId } = contexto;
                const consulta = args.consulta.trim();
                const productos = await prisma.producto.findMany({
                    where: {
                        empresaId,
                        activo: true,
                        publicadoMarketplace: true,
                        OR: [
                            {
                                nombre: {
                                    contains: consulta,
                                    mode: "insensitive",
                                },
                            },
                            {
                                sku: {
                                    contains: consulta,
                                    mode: "insensitive",
                                },
                            },
                            {
                                categoria: {
                                    contains: consulta,
                                    mode: "insensitive",
                                },
                            },
                        ],
                    },
                    select: productoPublicoSelect,
                    orderBy: [{ stock: "desc" }, { nombre: "asc" }],
                    take: args.limite ?? 5,
                });
                return {
                    productos: productos.map(productoParaIa),
                    total: productos.length,
                };
            },
        },
        {
            spec: {
                nombre: "verProducto",
                descripcion:
                    "Obtiene el detalle completo de un producto del catálogo (precio, stock disponible, categoría).",
                parametros: {
                    type: "object",
                    properties: {
                        productoId: {
                            type: "string",
                            description: "UUID del producto.",
                        },
                    },
                    required: ["productoId"],
                },
            },
            ejecutar: async (argumentos, contexto) => {
                const args = esquemaProductoId.parse(argumentos);
                const producto = await contexto.prisma.producto.findFirst({
                    where: {
                        id: args.productoId,
                        empresaId: contexto.empresaId,
                        activo: true,
                        publicadoMarketplace: true,
                    },
                    select: productoPublicoSelect,
                });
                if (!producto) {
                    return {
                        encontrado: false,
                        mensaje:
                            "El producto no existe o no está publicado en el catálogo.",
                    };
                }
                return { encontrado: true, producto: productoParaIa(producto) };
            },
        },
        {
            spec: {
                nombre: "consultarStock",
                descripcion:
                    "Consulta la disponibilidad exacta de un producto (stock físico menos reservas).",
                parametros: {
                    type: "object",
                    properties: {
                        productoId: { type: "string" },
                    },
                    required: ["productoId"],
                },
            },
            ejecutar: async (argumentos, contexto) => {
                const args = esquemaProductoId.parse(argumentos);
                const producto = await contexto.prisma.producto.findFirst({
                    where: {
                        id: args.productoId,
                        empresaId: contexto.empresaId,
                        activo: true,
                    },
                    select: {
                        id: true,
                        nombre: true,
                        stock: true,
                        stockReservado: true,
                    },
                });
                if (!producto) {
                    return { encontrado: false };
                }
                return {
                    encontrado: true,
                    nombre: producto.nombre,
                    disponible: Math.max(
                        0,
                        producto.stock - producto.stockReservado,
                    ),
                };
            },
        },
        {
            spec: {
                nombre: "datosCliente",
                descripcion:
                    "Obtiene los datos del cliente vinculado a esta conversación y su historial de compras.",
                parametros: { type: "object", properties: {} },
            },
            ejecutar: async (_argumentos, contexto) => {
                const { prisma, empresaId, telefono, clienteId } = contexto;
                const cliente = clienteId
                    ? await prisma.cliente.findFirst({
                          where: { id: clienteId, empresaId },
                          select: {
                              id: true,
                              nombre: true,
                              apellido: true,
                              correo: true,
                              telefono: true,
                              direccion: true,
                          },
                      })
                    : await prisma.cliente.findFirst({
                          where: {
                              empresaId,
                              telefonoNormalizado: telefono,
                              activo: true,
                          },
                          select: {
                              id: true,
                              nombre: true,
                              apellido: true,
                              correo: true,
                              telefono: true,
                              direccion: true,
                          },
                      });
                const pedidos = await prisma.pedidoMarketplace.findMany({
                    where: {
                        empresaId,
                        telefonoComprador: telefono,
                        estado: { not: "CANCELADO" },
                    },
                    select: {
                        id: true,
                        estado: true,
                        total: true,
                        creadaEn: true,
                    },
                    orderBy: { creadaEn: "desc" },
                    take: 5,
                });
                return {
                    cliente: cliente
                        ? {
                              nombre: `${cliente.nombre} ${cliente.apellido ?? ""}`.trim(),
                              correo: cliente.correo,
                              telefono: cliente.telefono,
                              direccion: cliente.direccion,
                          }
                        : null,
                    pedidosRecientes: pedidos.map((pedido) => ({
                        id: pedido.id.slice(0, 8),
                        estado: pedido.estado,
                        total: Number(pedido.total).toFixed(2),
                        fecha: pedido.creadaEn.toISOString(),
                    })),
                };
            },
        },
        {
            spec: {
                nombre: "pedidosCliente",
                descripcion:
                    "Lista los pedidos recientes del cliente que escribe por este número de WhatsApp.",
                parametros: {
                    type: "object",
                    properties: {
                        limite: {
                            type: "integer",
                            description: "Cantidad de pedidos (1-10).",
                        },
                    },
                },
            },
            ejecutar: async (argumentos, contexto) => {
                const args = z
                    .object({
                        limite: z.number().int().min(1).max(10).optional(),
                    })
                    .parse(argumentos ?? {});
                const pedidos = await contexto.prisma.pedidoMarketplace.findMany({
                    where: {
                        empresaId: contexto.empresaId,
                        telefonoComprador: contexto.telefono,
                    },
                    select: {
                        id: true,
                        estado: true,
                        total: true,
                        metodoPago: true,
                        creadaEn: true,
                        detalles: {
                            select: { nombre: true, cantidad: true },
                            take: 5,
                        },
                    },
                    orderBy: { creadaEn: "desc" },
                    take: args.limite ?? 5,
                });
                return {
                    pedidos: pedidos.map((pedido) => ({
                        id: pedido.id,
                        idCorto: pedido.id.slice(0, 8),
                        estado: pedido.estado,
                        total: Number(pedido.total).toFixed(2),
                        metodoPago: pedido.metodoPago,
                        fecha: pedido.creadaEn.toISOString(),
                        productos: pedido.detalles.map(
                            (d) => `${d.cantidad} x ${d.nombre}`,
                        ),
                    })),
                };
            },
        },
        {
            spec: {
                nombre: "estadoPedido",
                descripcion:
                    "Consulta el estado y seguimiento de un pedido del cliente. Sin pedidoId devuelve el más reciente.",
                parametros: {
                    type: "object",
                    properties: {
                        pedidoId: {
                            type: "string",
                            description:
                                "UUID o prefijo del pedido; opcional.",
                        },
                    },
                },
            },
            ejecutar: async (argumentos, contexto) => {
                const args = z
                    .object({ pedidoId: z.string().trim().max(60).optional() })
                    .parse(argumentos ?? {});
                const { prisma, empresaId, telefono } = contexto;
                const camposPedido = {
                    id: true,
                    estado: true,
                    total: true,
                    metodoPago: true,
                    creadaEn: true,
                    actualizadaEn: true,
                    nombreComprador: true,
                    detalles: {
                        select: { nombre: true, cantidad: true },
                    },
                    historial: {
                        orderBy: { creadaEn: "desc" as const },
                        take: 5,
                        select: {
                            estado: true,
                            detalle: true,
                            creadaEn: true,
                        },
                    },
                };
                let pedido = null;
                if (args.pedidoId) {
                    // Los pedidos se filtran siempre por el teléfono de la
                    // conversación: un cliente no puede consultar pedidos
                    // ajenos aunque adivine el identificador.
                    const candidatos = await prisma.pedidoMarketplace.findMany({
                        where: {
                            empresaId,
                            telefonoComprador: telefono,
                        },
                        orderBy: { creadaEn: "desc" },
                        take: 50,
                        select: camposPedido,
                    });
                    const buscado = args.pedidoId.toLowerCase();
                    pedido =
                        candidatos.find(
                            (c) =>
                                c.id.toLowerCase() === buscado ||
                                c.id.toLowerCase().startsWith(buscado),
                        ) ?? null;
                } else {
                    pedido = await prisma.pedidoMarketplace.findFirst({
                        where: {
                            empresaId,
                            telefonoComprador: telefono,
                        },
                        orderBy: { creadaEn: "desc" },
                        select: camposPedido,
                    });
                }
                if (!pedido) {
                    return {
                        encontrado: false,
                        mensaje:
                            "No se encontró ningún pedido para este número.",
                    };
                }
                return {
                    encontrado: true,
                    pedido: {
                        id: pedido.id,
                        idCorto: pedido.id.slice(0, 8),
                        estado: pedido.estado,
                        total: Number(pedido.total).toFixed(2),
                        metodoPago: pedido.metodoPago,
                        comprador: pedido.nombreComprador,
                        creadaEn: pedido.creadaEn.toISOString(),
                        actualizadaEn: pedido.actualizadaEn.toISOString(),
                        productos: pedido.detalles.map(
                            (d) => `${d.cantidad} x ${d.nombre}`,
                        ),
                        historial: pedido.historial.map((h) => ({
                            estado: h.estado,
                            detalle: h.detalle,
                            fecha: h.creadaEn.toISOString(),
                        })),
                    },
                };
            },
        },
        {
            spec: {
                nombre: "informacionEmpresa",
                descripcion:
                    "Devuelve información pública de la empresa: nombre, sitio web, métodos de pago y condiciones de envío.",
                parametros: { type: "object", properties: {} },
            },
            ejecutar: async (_argumentos, contexto) => {
                const empresa = await contexto.prisma.empresa.findUnique({
                    where: { id: contexto.empresaId },
                    select: {
                        nombre: true,
                        sitioWeb: true,
                        costoEnvio: true,
                        aceptaTransferencia: true,
                        aceptaEfectivo: true,
                        instruccionesPagoLocal: true,
                        tiendaActiva: true,
                    },
                });
                if (!empresa) {
                    return { encontrado: false };
                }
                return {
                    nombre: empresa.nombre,
                    sitioWeb: empresa.sitioWeb,
                    tiendaActiva: empresa.tiendaActiva,
                    costoEnvio: Number(empresa.costoEnvio).toFixed(2),
                    aceptaTransferencia: empresa.aceptaTransferencia,
                    aceptaEfectivo: empresa.aceptaEfectivo,
                    instruccionesPagoLocal: empresa.instruccionesPagoLocal,
                };
            },
        },
        {
            spec: {
                nombre: "prepararPedido",
                descripcion:
                    "Prepara un borrador de pedido con los productos y cantidades indicados. Valida existencias y precios reales, y completa los datos del cliente que falten. Llama primero a buscarProductos para obtener los IDs correctos. No confirma la compra: solo deja el pedido listo para que el cliente lo apruebe.",
                parametros: {
                    type: "object",
                    properties: {
                        items: {
                            type: "array",
                            description:
                                "Productos y cantidades del pedido.",
                            items: {
                                type: "object",
                                properties: {
                                    productoId: { type: "string" },
                                    cantidad: { type: "integer" },
                                },
                                required: ["productoId", "cantidad"],
                            },
                        },
                        datosCliente: {
                            type: "object",
                            description:
                                "Datos de entrega que el cliente haya proporcionado.",
                            properties: {
                                nombre: { type: "string" },
                                correo: { type: "string" },
                                departamento: { type: "string" },
                                localidad: { type: "string" },
                                direccion: { type: "string" },
                            },
                        },
                    },
                    required: ["items"],
                },
            },
            ejecutar: async (argumentos, contexto) => {
                if (!contexto.capacidades.pedidos) {
                    return {
                        error:
                            "La recepción de pedidos está deshabilitada para este asistente.",
                    };
                }
                const args = esquemaItemsPedido.parse(argumentos);
                const calculo = await cargarProductosParaPedido(
                    contexto.prisma,
                    contexto.empresaId,
                    args.items,
                );

                const borradorPrevio = contexto.contexto.pedidoBorrador;
                const datosCliente: PedidoBorradorIa["datosCliente"] = {
                    ...(borradorPrevio?.datosCliente ?? {}),
                    ...(args.datosCliente ?? {}),
                };
                // El teléfono siempre viene de la conversación verificada.
                datosCliente.telefono = contexto.telefono;

                const faltantes: string[] = [...calculo.problemas];
                for (const campo of CAMPOS_REQUERIDOS_CHECKOUT) {
                    const valor = datosCliente[campo];
                    if (!valor || valor.trim() === "") {
                        faltantes.push(campo);
                    }
                }

                const ahora = new Date().toISOString();
                const borrador: PedidoBorradorIa = {
                    estado:
                        faltantes.length === 0
                            ? "LISTO_PARA_CONFIRMAR"
                            : "RECOLECTANDO",
                    items: calculo.items,
                    datosCliente,
                    faltantes,
                    resumen: "",
                    claveIdempotencia:
                        borradorPrevio?.claveIdempotencia ??
                        `ia:${contexto.conversacionId}:${randomUUID()}`,
                    creadoEn: borradorPrevio?.creadoEn ?? ahora,
                    actualizadoEn: ahora,
                };
                borrador.resumen = construirResumenBorrador(borrador);

                const nuevoContexto: ContextoConversacionIa = {
                    ...contexto.contexto,
                    pedidoBorrador: borrador,
                };
                await contexto.guardarContexto(nuevoContexto);

                return {
                    borrador,
                    subtotal: calculo.subtotal.toFixed(2),
                    impuesto: calculo.impuesto.toFixed(2),
                    totalEstimado: calculo.totalEstimado.toFixed(2),
                    instruccion:
                        faltantes.length === 0
                            ? "El pedido está completo. Muestra el resumen al cliente y pide confirmación explícita. Solo cuando confirme, llama a confirmarPedido."
                            : "Faltan datos o hay problemas de stock. Pide al cliente los datos faltantes o ajusta los productos antes de confirmar.",
                };
            },
        },
        {
            spec: {
                nombre: "confirmarPedido",
                descripcion:
                    "Confirma y registra el pedido preparado cuando el cliente lo aprobó explícitamente. Crea el pedido real en el ERP y devuelve el enlace de pago. Nunca la llames sin confirmación clara del cliente.",
                parametros: { type: "object", properties: {} },
            },
            ejecutar: async (_argumentos, contexto) => {
                if (!contexto.capacidades.pedidos) {
                    return {
                        error:
                            "La recepción de pedidos está deshabilitada para este asistente.",
                    };
                }
                const borrador = contexto.contexto.pedidoBorrador;
                if (!borrador || borrador.estado !== "LISTO_PARA_CONFIRMAR") {
                    return {
                        error:
                            "No hay un pedido listo para confirmar. Usa prepararPedido primero.",
                    };
                }
                if (!borradorVigente(borrador)) {
                    return {
                        error:
                            "El borrador de pedido expiró. Vuelve a preparar el pedido con prepararPedido.",
                    };
                }
                const empresa = await contexto.prisma.empresa.findUnique({
                    where: { id: contexto.empresaId },
                    select: { tiendaSlug: true, tiendaActiva: true },
                });
                if (!empresa?.tiendaActiva || !empresa.tiendaSlug) {
                    return {
                        error:
                            "La tienda no está disponible para pedidos en línea. Deriva al cliente a un operador con derivarHumano.",
                    };
                }
                const datos = borrador.datosCliente;
                const checkout = await contexto.marketplace.crearCheckout(
                    {
                        tiendaSlug: empresa.tiendaSlug,
                        nombre: datos.nombre ?? "",
                        correo: datos.correo ?? "",
                        telefono: datos.telefono ?? contexto.telefono,
                        departamento: datos.departamento ?? "",
                        localidad: datos.localidad ?? "",
                        direccion: datos.direccion ?? "",
                        metodoPago: "PAYPAL",
                        detalles: borrador.items.map((item) => ({
                            productoId: item.productoId,
                            cantidad: item.cantidad,
                        })),
                    },
                    borrador.claveIdempotencia,
                );
                const creado: PedidoBorradorIa = {
                    ...borrador,
                    estado: "CREADO",
                    pedidoId: checkout.pedidoId,
                    urlPago: checkout.urlPago ?? undefined,
                    actualizadoEn: new Date().toISOString(),
                };
                await contexto.guardarContexto({
                    ...contexto.contexto,
                    pedidoBorrador: creado,
                });
                return {
                    pedidoId: checkout.pedidoId,
                    enlacePago: checkout.urlPago,
                    instruccion:
                        "El pedido quedó registrado. Informa al cliente su número de pedido y envíale el enlace de pago. El pedido se confirma cuando el pago se acredita.",
                };
            },
        },
        {
            spec: {
                nombre: "derivarHumano",
                descripcion:
                    "Transfiere la conversación a un operador humano cuando no puedas resolver la solicitud (reclamos, casos especiales, decisiones fuera de tu alcance).",
                parametros: {
                    type: "object",
                    properties: {
                        motivo: {
                            type: "string",
                            description: "Motivo breve de la transferencia.",
                        },
                    },
                    required: ["motivo"],
                },
            },
            ejecutar: async (argumentos, contexto) => {
                const args = esquemaTexto(300).parse(argumentos);
                await contexto.prisma.transferenciaHumanaIA.create({
                    data: {
                        empresaId: contexto.empresaId,
                        conversacionId: contexto.conversacionId,
                        motivo: args.texto,
                        estado: EstadoTransferenciaIA.PENDIENTE,
                    },
                });
                await contexto.prisma.conversacionIA.update({
                    where: { id: contexto.conversacionId },
                    data: {
                        estado: EstadoConversacionIA.HUMANO_PENDIENTE,
                    },
                });
                const oportunidadAbierta =
                    await contexto.prisma.oportunidadComercialIA.findFirst({
                        where: {
                            empresaId: contexto.empresaId,
                            telefono: contexto.telefono,
                            estado: EstadoOportunidadIA.ABIERTA,
                        },
                        select: { id: true },
                    });
                if (oportunidadAbierta) {
                    await contexto.prisma.oportunidadComercialIA.update({
                        where: { id: oportunidadAbierta.id },
                        data: {
                            motivo: `Derivación a humano: ${args.texto}`,
                            ultimaActividadEn: new Date(),
                        },
                    });
                }
                return {
                    transferida: true,
                    instruccion:
                        "La conversación quedó marcada para atención humana. Despídete indicando que un asesor continuará la atención.",
                };
            },
        },
        {
            spec: {
                nombre: "registrarOportunidad",
                descripcion:
                    "Registra una oportunidad comercial cuando el cliente muestra intención de compra pero no concreta (stock agotado, duda de precio, consulta frecuente).",
                parametros: {
                    type: "object",
                    properties: {
                        motivo: {
                            type: "string",
                            description:
                                "Motivo de la oportunidad comercial.",
                        },
                    },
                    required: ["motivo"],
                },
            },
            ejecutar: async (argumentos, contexto) => {
                const args = esquemaTexto(300).parse(argumentos);
                const abierta = await contexto.prisma.oportunidadComercialIA.findFirst({
                    where: {
                        empresaId: contexto.empresaId,
                        telefono: contexto.telefono,
                        estado: EstadoOportunidadIA.ABIERTA,
                    },
                    select: { id: true },
                });
                if (abierta) {
                    await contexto.prisma.oportunidadComercialIA.update({
                        where: { id: abierta.id },
                        data: {
                            motivo: args.texto,
                            ultimaActividadEn: new Date(),
                        },
                    });
                } else {
                    await contexto.prisma.oportunidadComercialIA.create({
                        data: {
                            empresaId: contexto.empresaId,
                            clienteId: contexto.clienteId,
                            conversacionId: contexto.conversacionId,
                            telefono: contexto.telefono,
                            motivo: args.texto,
                        },
                    });
                }
                return { registrada: true };
            },
        },
    ];
}
