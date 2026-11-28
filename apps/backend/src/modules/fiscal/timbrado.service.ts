import { Prisma, type PrismaClient } from "@prisma/client";
import {
    obtenerAdaptadorFiscal,
    type DatosFacturaFiscal,
} from "./adaptador-fiscal.js";

/**
 * Timbrado fiscal de facturas emitidas.
 *
 * Se ejecuta DESPUÉS del commit de la venta (nunca dentro de la
 * transacción: la llamada al proveedor es HTTP externa). Si el proveedor
 * no está configurado la factura queda con `cfeEstado = 'PENDIENTE'` y se
 * puede reintentar llamando de nuevo a `timbrarFactura`.
 */
export const timbrarFactura = async (
    prisma: PrismaClient,
    empresaId: string,
    facturaId: string,
): Promise<void> => {
    const factura = await prisma.factura.findFirst({
        where: { id: facturaId, empresaId, estado: "EMITIDA" },
        select: {
            id: true,
            numero: true,
            fecha: true,
            clienteNombre: true,
            subtotal: true,
            descuento: true,
            impuesto: true,
            total: true,
            cfeEstado: true,
            venta: {
                select: {
                    detalles: {
                        select: {
                            cantidad: true,
                            precioUnitario: true,
                            subtotal: true,
                            tasaIva: true,
                            impuesto: true,
                            producto: { select: { nombre: true } },
                        },
                    },
                },
            },
            empresa: { select: { pais: true } },
        },
    });
    if (!factura || factura.cfeEstado === "TIMBRADO") return;

    const datos: DatosFacturaFiscal = {
        facturaId: factura.id,
        numero: factura.numero,
        fecha: factura.fecha.toISOString(),
        clienteNombre: factura.clienteNombre,
        subtotal: Number(factura.subtotal),
        descuento: Number(factura.descuento),
        impuesto: Number(factura.impuesto),
        total: Number(factura.total),
        detalles: factura.venta.detalles.map((detalle) => ({
            descripcion: detalle.producto.nombre,
            cantidad: detalle.cantidad,
            precioUnitario: Number(detalle.precioUnitario),
            subtotal: Number(detalle.subtotal),
            tasaIva: detalle.tasaIva === null ? null : Number(detalle.tasaIva),
            impuesto:
                detalle.impuesto === null ? null : Number(detalle.impuesto),
        })),
    };

    const adaptador = obtenerAdaptadorFiscal(factura.empresa.pais);
    const resultado = await adaptador.timbrar(datos);

    await prisma.factura.update({
        where: { id: factura.id },
        data: {
            cfeEstado: resultado.estado,
            cfeNumero: resultado.cfeNumero ?? null,
            cfeFecha: resultado.cfeFecha ? new Date(resultado.cfeFecha) : null,
        },
    });
};

/**
 * Variante segura para llamar post-commit: nunca propaga errores para no
 * romper el flujo de la venta; el estado ERROR/PENDIENTE queda en la
 * factura para reintento manual.
 */
export const intentarTimbradoFactura = (
    prisma: PrismaClient,
    empresaId: string,
    facturaId: string,
): void => {
    void timbrarFactura(prisma, empresaId, facturaId).catch(() => {
        // El timbrado es best-effort; el fallo ya quedó registrado como
        // ERROR en la factura cuando el adaptador pudo responder.
    });
};
