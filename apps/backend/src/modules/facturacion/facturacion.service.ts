import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../../errors/app-error.js";

type ClienteDb = PrismaClient | Prisma.TransactionClient;

/**
 * Facturación: emisión de documentos fiscales por venta.
 *
 * - `emitirFactura` crea la factura dentro de la transacción de la venta,
 *   con numeración correlativa por empresa protegida por lock de la fila
 *   de empresa (evita duplicados en requests concurrentes).
 * - Es idempotente por `ventaId` (unique): llamarla dos veces no duplica.
 * - `anularFactura` marca la factura como anulada cuando la venta se
 *   cancela; la fila se conserva por trazabilidad fiscal.
 */

const camposFactura = {
    id: true,
    numero: true,
    fecha: true,
    estado: true,
    clienteNombre: true,
    subtotal: true,
    descuento: true,
    impuesto: true,
    total: true,
    ventaId: true,
    anuladaEn: true,
    cfeEstado: true,
    cfeNumero: true,
    cfeFecha: true,
    creadaEn: true,
} satisfies Prisma.FacturaSelect;

export type FacturaPublica = Prisma.FacturaGetPayload<{
    select: typeof camposFactura;
}>;

/**
 * Emite la factura de una venta dentro de su transacción. Debe llamarse
 * después de `tx.venta.create`. La numeración usa `FOR UPDATE` sobre la
 * fila de la empresa para serializar emisiones concurrentes.
 */
export const emitirFactura = async (
    db: ClienteDb,
    ventaId: string,
): Promise<void> => {
    const venta = await db.venta.findUnique({
        where: { id: ventaId },
        select: {
            id: true,
            empresaId: true,
            estado: true,
            subtotal: true,
            descuento: true,
            impuesto: true,
            total: true,
            creadaEn: true,
            cliente: { select: { nombre: true, apellido: true } },
        },
    });
    if (!venta || venta.estado !== "CONFIRMADA") return;

    const yaEmitida = await db.factura.findUnique({
        where: { ventaId: venta.id },
        select: { id: true },
    });
    if (yaEmitida) return;

    // Lock de la fila de empresa: serializa la asignación de número.
    await db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "empresas" WHERE "id" = ${venta.empresaId}::uuid FOR UPDATE`,
    );
    const ultima = await db.factura.findFirst({
        where: { empresaId: venta.empresaId },
        orderBy: { numero: "desc" },
        select: { numero: true },
    });
    const numero = (ultima?.numero ?? 0) + 1;

    const nombreCliente = [venta.cliente.nombre, venta.cliente.apellido]
        .filter(Boolean)
        .join(" ")
        .trim();

    await db.factura.create({
        data: {
            empresaId: venta.empresaId,
            ventaId: venta.id,
            numero,
            fecha: venta.creadaEn,
            clienteNombre: nombreCliente || "Consumidor final",
            subtotal: venta.subtotal,
            descuento: venta.descuento,
            impuesto: venta.impuesto,
            total: venta.total,
        },
    });
};

/** Anula la factura asociada a una venta cancelada (conserva el registro). */
export const anularFacturaDeVenta = async (
    db: ClienteDb,
    ventaId: string,
): Promise<void> => {
    await db.factura.updateMany({
        where: { ventaId, estado: "EMITIDA" },
        data: { estado: "ANULADA", anuladaEn: new Date() },
    });
};

export const createFacturacionService = (prisma: PrismaClient) => ({
    listar: async (
        empresaId: string,
        opciones: { pagina: number; limite: number },
    ): Promise<{
        datos: FacturaPublica[];
        paginacion: {
            pagina: number;
            limite: number;
            total: number;
            totalPaginas: number;
        };
    }> => {
        const where = { empresaId };
        const [facturas, total] = await Promise.all([
            prisma.factura.findMany({
                where,
                orderBy: { numero: "desc" },
                skip: (opciones.pagina - 1) * opciones.limite,
                take: opciones.limite,
                select: camposFactura,
            }),
            prisma.factura.count({ where }),
        ]);
        return {
            datos: facturas,
            paginacion: {
                pagina: opciones.pagina,
                limite: opciones.limite,
                total,
                totalPaginas: Math.max(1, Math.ceil(total / opciones.limite)),
            },
        };
    },

    obtener: async (
        empresaId: string,
        id: string,
    ): Promise<FacturaPublica & { empresa: { nombre: string } }> => {
        const factura = await prisma.factura.findFirst({
            where: { id, empresaId },
            select: {
                ...camposFactura,
                empresa: { select: { nombre: true } },
            },
        });
        if (!factura) {
            throw new AppError(
                "FACTURA_NO_ENCONTRADA",
                "La factura no existe.",
                404,
            );
        }
        return factura;
    },
});

export type FacturacionService = ReturnType<typeof createFacturacionService>;
