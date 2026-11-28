/**
 * Seed de demostración: crea una empresa PyME con datos realistas para
 * mostrar el ERP + marketplace. Usa los servicios reales del backend para
 * que inventario, contabilidad, facturas y CxC/CxP queden consistentes.
 *
 * Uso:  npm run seed --workspace servidor
 * (o: npx prisma db seed desde apps/backend)
 *
 * Credenciales del panel:
 *   admin@demo.com    / Demo1234!
 *   vendedor@demo.com / Demo1234!
 */
import { hash } from "bcryptjs";
import {
    MetodoPago,
    OrigenCliente,
    PrismaClient,
    Rol,
} from "@prisma/client";
import { createPurchaseService } from "./modules/compras/compras.service.js";
import { createSalesService } from "./modules/ventas/ventas.service.js";

const prisma = new PrismaClient({
    transactionOptions: { maxWait: 10_000, timeout: 30_000 },
});
const CONTRASENA_DEMO = "Demo1234!";

// [sku, nombre, precio, costo, stock, categoria, tasaIva, publicado, imagenUrl]
const productos = [
    ["ALM-001", "Arroz largo fino 1kg", 89, 62, 120, "Almacén", 10, true, "https://upload.wikimedia.org/wikipedia/commons/a/a4/Tubbs_Rice_Grain%2C_Pioneer%2C_LA_IMG_7344.JPG"],
    ["ALM-002", "Fideos spaghetti 500g", 42, 28, 200, "Almacén", 10, true, "https://upload.wikimedia.org/wikipedia/commons/4/49/Handmade_pasta_noodles_%28Unsplash%29.jpg"],
    ["ALM-003", "Aceite de girasol 900ml", 145, 105, 80, "Almacén", 22, true, "https://upload.wikimedia.org/wikipedia/commons/b/bd/Sunflower_oil_bottles_in_Dnipro_2_%28cropped%29.jpg"],
    ["ALM-004", "Azúcar refinada 1kg", 52, 38, 150, "Almacén", 10, true, "https://upload.wikimedia.org/wikipedia/commons/c/cc/CSIRO_ScienceImage_10529_Sugarcane_and_bowl_of_sugar.jpg"],
    ["BEB-001", "Café torrado 250g", 320, 210, 60, "Bebidas", 22, true, "https://upload.wikimedia.org/wikipedia/commons/c/cf/Coffee_beans_-_ziarna_kawy.jpg"],
    ["BEB-002", "Mate amargo 500g", 260, 175, 45, "Bebidas", 22, true, "https://upload.wikimedia.org/wikipedia/commons/0/08/Mate_Tea_Gourd%28GN04778%29.jpg"],
    ["BEB-003", "Jugo de naranja 1L", 110, 78, 90, "Bebidas", 22, true, "https://upload.wikimedia.org/wikipedia/commons/b/bd/Grapefruit_and_Orange_Juice_Mimosas.jpg"],
    ["LIM-001", "Detergente 750ml", 135, 92, 70, "Limpieza", 22, true, "https://upload.wikimedia.org/wikipedia/commons/5/56/Instructions_and_information_on_a_laundry_detergent_bottle_by_P%26G_Japan.jpg"],
    ["LIM-002", "Esponja multiuso pack x3", 95, 55, 110, "Limpieza", 22, true, "https://upload.wikimedia.org/wikipedia/commons/b/b3/Plain_blue_and_pink_polyurethane_kitchen_sponges_%284273918578%29.jpg"],
    ["LIM-003", "Lavandina 1L", 78, 52, 130, "Limpieza", 22, true, "https://upload.wikimedia.org/wikipedia/commons/5/5a/HK_SW_%E4%B8%8A%E7%92%B0_Sheung_Wan_%E6%B0%B8%E6%A8%82%E8%A1%97_Wing_Lok_Street_bleach_bottles_August_2022_Px3.jpg"],
    ["MAS-001", "Alimento perro adulto 3kg", 890, 640, 35, "Mascotas", 22, true, "https://upload.wikimedia.org/wikipedia/commons/7/71/Dog_food_in_a_bowl.jpg"],
    ["MAS-002", "Arena sanitaria 5kg", 420, 295, 50, "Mascotas", 22, false, "https://upload.wikimedia.org/wikipedia/commons/f/fd/Fresh_cat_litter.JPG"],
    ["TEC-001", "Auriculares bluetooth", 1450, 980, 25, "Tecnología", 22, true, "https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9sci9pbWFnZXMvd2Vic2l0ZS8yMDIzLTA0L2JzNzc4LWltYWdlLmpwZw.jpg"],
    ["TEC-002", "Cable USB-C 1m", 380, 240, 60, "Tecnología", 22, true, "https://upload.wikimedia.org/wikipedia/commons/9/9e/USB_cable_with_twisttie.jpg"],
    ["HOG-001", "Vela aromática vainilla", 240, 150, 40, "Hogar", 22, false, "https://upload.wikimedia.org/wikipedia/commons/9/9a/Byredo_1996_scented_candle.jpg"],
    ["DEP-001", "Shampoo reparador 300ml", 310, 205, 55, "Cuidado personal", 22, true, "https://upload.wikimedia.org/wikipedia/commons/c/c4/Shampoo_Bottle_made_of_PLA-Blend_Bio-Flex.jpg"],
] as const;

const clientes = [
    ["María", "González", "40123456-7", "099123456", "maria.gonzalez@correo.com"],
    ["Carlos", "Rodríguez", "35678901-2", "098765432", "carlos.rod@correo.com"],
    ["Ana", "Fernández", "41234567-8", "097111222", "ana.fernandez@correo.com"],
    ["Diego", "López", "38123456-9", "096333444", null],
    ["Lucía", "Martínez", "39876543-1", "095555666", "lucia.mtz@correo.com"],
    ["Jorge", "Pérez", "35234567-4", "094777888", null],
    ["Sofía", "Silva", "42345678-5", "093999000", "sofia.silva@correo.com"],
    ["Andrés", "Torres", "37456789-6", "092222111", null],
] as const;

const proveedores = [
    ["Distribuidora Andina", "21554466-3", "sector_tabacalera"],
    ["Importadora del Plata", "21887799-1", null],
    ["Mayorista Central", "20998877-5", "zona_agraria"],
    ["Comercial Río Negro", "21334455-9", null],
] as const;

const diasAtras = (dias: number) => {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() - dias);
    fecha.setHours(12, 0, 0, 0);
    return fecha;
};

async function main() {
    console.log("🌱 Sembrando datos de demostración…");

    // Idempotente: si ya existe la empresa demo, no duplicar.
    const existente = await prisma.empresa.findFirst({
        where: { nombre: "Mercado Demo" },
    });
    if (existente) {
        console.log("La empresa 'Mercado Demo' ya existe. Abortando.");
        return;
    }

    const contrasenaHash = await hash(CONTRASENA_DEMO, 12);

    const empresa = await prisma.empresa.create({
        data: {
            nombre: "Mercado Demo",
            pais: "UY",
            tasaImpuesto: 22,
            tiendaActiva: true,
            tiendaSlug: "mercado-demo",
            costoEnvio: 150,
            aceptaTransferencia: true,
            aceptaEfectivo: true,
            instruccionesPagoLocal:
                "Transferí al banco BROU · CBU 12345678901234567890 · o pagá en efectivo al retirar. Te confirmamos la recepción en menos de 24 h.",
        },
    });
    const empresaId = empresa.id;

    const admin = await prisma.usuario.create({
        data: {
            empresaId,
            nombre: "Admin",
            apellido: "Demo",
            correo: "admin@demo.com",
            contrasenaHash,
            rol: Rol.ADMINISTRADOR,
        },
    });
    const vendedor = await prisma.usuario.create({
        data: {
            empresaId,
            nombre: "Vendedor",
            apellido: "Demo",
            correo: "vendedor@demo.com",
            contrasenaHash,
            rol: Rol.VENDEDOR,
        },
    });
    const almacenista = await prisma.usuario.create({
        data: {
            empresaId,
            nombre: "Almacén",
            apellido: "Demo",
            correo: "almacen@demo.com",
            contrasenaHash,
            rol: Rol.ALMACENERO,
        },
    });

    // Categorías
    const nombresCategorias = [
        "Almacén",
        "Bebidas",
        "Limpieza",
        "Mascotas",
        "Tecnología",
        "Hogar",
        "Cuidado personal",
    ];
    const categoriasPorNombre = new Map<string, string>();
    for (const nombre of nombresCategorias) {
        const categoria = await prisma.categoria.create({
            data: { empresaId, nombre },
        });
        categoriasPorNombre.set(nombre, categoria.id);
    }

    // Productos
    const productosCreados: {
        id: string;
        sku: string;
        precio: number;
        costo: number;
        categoria: string | null;
    }[] = [];
    for (const [
        sku,
        nombre,
        precio,
        costo,
        stock,
        categoria,
        tasaIva,
        publicado,
        imagenUrl,
    ] of productos) {
        const producto = await prisma.producto.create({
            data: {
                empresaId,
                sku,
                nombre,
                precioVenta: precio,
                costo,
                tasaIva,
                stockMinimo: 15,
                stock,
                categoria,
                activo: true,
                publicadoMarketplace: publicado,
                imagenUrl: imagenUrl,
            },
        });
        productosCreados.push({
            id: producto.id,
            sku,
            precio,
            costo,
            categoria: categoria ?? null,
        });
    }
    const porSku = new Map(productosCreados.map((p) => [p.sku, p]));

    // Clientes y proveedores
    const clientesCreados: { id: string; nombre: string }[] = [];
    for (const [nombre, apellido, documento, telefono, correo] of clientes) {
        const cliente = await prisma.cliente.create({
            data: {
                empresaId,
                nombre,
                apellido,
                documento,
                telefono,
                correo,
                correoNormalizado: correo?.toLowerCase() ?? null,
                telefonoNormalizado: telefono,
                origen: OrigenCliente.MANUAL,
            },
        });
        clientesCreados.push({ id: cliente.id, nombre: `${nombre} ${apellido}` });
    }

    const proveedoresCreados: { id: string; nombre: string }[] = [];
    for (const [nombre, documento, direccion] of proveedores) {
        const proveedor = await prisma.proveedor.create({
            data: { empresaId, nombre, documento, direccion },
        });
        proveedoresCreados.push({ id: proveedor.id, nombre });
    }

    const ventas = createSalesService(prisma);
    const compras = createPurchaseService(prisma);

    // Escenarios de venta: [clienteIdx, [[sku, cant]...], descuento, díasAtras, modoPago]
    // modoPago: "total" = paga todo, "parcial" = ~50%, "pendiente" = sin pagar (CxC/aging)
    type EscenarioVenta = [
        number,
        [string, number][],
        number,
        number,
        "total" | "parcial" | "pendiente",
        MetodoPago,
    ];
    const escenarios: EscenarioVenta[] = [
        // Recientes — pagadas completas
        [0, [["ALM-001", 2], ["BEB-001", 1]], 0, 3, "total", MetodoPago.EFECTIVO],
        [1, [["TEC-001", 1]], 0, 5, "total", MetodoPago.TARJETA],
        [2, [["LIM-001", 3], ["LIM-003", 2]], 10, 8, "total", MetodoPago.TRANSFERENCIA],
        // Medios — pago parcial (CxC)
        [3, [["MAS-001", 1], ["MAS-002", 1]], 0, 18, "parcial", MetodoPago.EFECTIVO],
        [4, [["BEB-002", 2], ["BEB-003", 3]], 0, 25, "parcial", MetodoPago.TRANSFERENCIA],
        // Antiguos — sin pagar o casi (aging buckets)
        [5, [["ALM-002", 5], ["ALM-004", 3]], 0, 40, "pendiente", MetodoPago.EFECTIVO],
        [6, [["DEP-001", 2]], 0, 55, "parcial", MetodoPago.EFECTIVO],
        [7, [["HOG-001", 4], ["LIM-002", 2]], 15, 75, "pendiente", MetodoPago.EFECTIVO],
        [0, [["TEC-002", 2]], 0, 95, "pendiente", MetodoPago.TRANSFERENCIA],
    ];

    for (const [clienteIdx, items, descuento, dias, modoPago, metodo] of escenarios) {
        const cliente = clientesCreados[clienteIdx];
        if (!cliente) continue;
        const detalles = items.map(([sku, cantidad]) => {
            const producto = porSku.get(sku);
            if (!producto) throw new Error(`SKU desconocido: ${sku}`);
            return { productoId: producto.id, cantidad };
        });

        const venta = await ventas.crear(empresaId, admin.id, {
            clienteId: cliente.id,
            descuento,
            detalles,
            costoEnvio: 150,
        });

        const total = Number(venta.total);
        if (modoPago === "total") {
            await ventas.registrarPago(empresaId, vendedor.id, venta.id, {
                monto: total,
                metodo,
            });
        } else if (modoPago === "parcial") {
            await ventas.registrarPago(empresaId, vendedor.id, venta.id, {
                monto: Math.round(total * 0.5 * 100) / 100,
                metodo,
            });
        }

        // Antigüedad: retroceder fecha de venta y factura para el aging.
        if (dias > 0) {
            const fecha = diasAtras(dias);
            await prisma.venta.update({
                where: { id: venta.id },
                data: { creadaEn: fecha },
            });
            await prisma.factura.updateMany({
                where: { ventaId: venta.id },
                data: { fecha },
            });
        }
    }

    // Compras: crear → recibir → pago parcial → antigüedad
    type EscenarioCompra = [
        number,
        [string, number, number][], // sku, cantidad, costoUnitario
        number, // días
        boolean, // conPagoParcial
    ];
    const escenariosCompra: EscenarioCompra[] = [
        [0, [["ALM-001", 50, 60], ["ALM-004", 40, 36]], 10, true],
        [1, [["BEB-001", 20, 205], ["BEB-002", 15, 170]], 20, false],
        [2, [["LIM-001", 30, 88], ["LIM-003", 25, 48]], 35, true],
        [3, [["MAS-001", 10, 630], ["MAS-002", 8, 290]], 50, false],
        [0, [["TEC-001", 5, 970], ["TEC-002", 10, 235]], 70, true],
    ];

    for (const [provIdx, items, dias, conPago] of escenariosCompra) {
        const proveedor = proveedoresCreados[provIdx];
        if (!proveedor) continue;
        const detalles = items.map(([sku, cantidad, costoUnitario]) => {
            const producto = porSku.get(sku);
            if (!producto) throw new Error(`SKU desconocido: ${sku}`);
            return { productoId: producto.id, cantidad, costoUnitario };
        });
        const compra = await compras.crear(empresaId, almacenista.id, {
            proveedorId: proveedor.id,
            fechaCompra: diasAtras(dias),
            detalles,
        });
        await compras.recibir(empresaId, almacenista.id, compra.id);

        const total = Number(compra.total);
        if (conPago) {
            await compras.registrarPago(empresaId, admin.id, compra.id, {
                monto: Math.round(total * 0.5 * 100) / 100,
                metodo: MetodoPago.TRANSFERENCIA,
            });
        }
        if (dias > 0) {
            await prisma.compra.update({
                where: { id: compra.id },
                data: { creadaEn: diasAtras(dias) },
            });
        }
    }

    console.log("✅ Seed completado.");
    console.log(`   Empresa: Mercado Demo (slug: mercado-demo)`);
    console.log(`   Login:   admin@demo.com / ${CONTRASENA_DEMO}`);
    console.log(`   Tienda pública: /marketplace/tienda/mercado-demo`);
}

main()
    .catch((error) => {
        console.error("❌ Error en el seed:", error);
        process.exitCode = 1;
    })
    .finally(() => void prisma.$disconnect());
