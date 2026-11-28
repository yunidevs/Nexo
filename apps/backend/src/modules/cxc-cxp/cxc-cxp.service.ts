import type { PrismaClient } from "@prisma/client";

export interface VencimientoCartera {
    etiqueta: string;
    cantidad: number;
    monto: number;
}

export interface ItemCartera {
    documentoId: string;
    numero: string;
    fecha: string;
    contraparteId: string;
    contraparteNombre: string;
    total: number;
    pagado: number;
    saldo: number;
    dias: number;
    tramo: string;
    estado: "PENDIENTE" | "PAGADA";
}

export interface ResumenCartera {
    pendiente: number;
    pagado: number;
    documentosPendientes: number;
    vencimientos: VencimientoCartera[];
}

const DIA_MS = 24 * 60 * 60 * 1000;

const TRAMOS = [
    { clave: "corriente", etiqueta: "Corriente", hasta: 30 },
    { clave: "d31_60", etiqueta: "31 a 60 días", hasta: 60 },
    { clave: "d61_90", etiqueta: "61 a 90 días", hasta: 90 },
    { clave: "mas90", etiqueta: "Más de 90 días", hasta: Infinity },
] as const;

function tramoDe(dias: number): string {
    return TRAMOS.find((tramo) => dias <= tramo.hasta)?.clave ?? "mas90";
}

function diasDesde(fecha: Date, ahora: Date): number {
    return Math.max(0, Math.floor((ahora.getTime() - fecha.getTime()) / DIA_MS));
}

function construirResumen(
    items: ItemCartera[],
): ResumenCartera {
    const pendientes = items.filter((item) => item.estado === "PENDIENTE");
    const vencimientos = TRAMOS.map((tramo) => {
        const delTramo = pendientes.filter((item) => item.tramo === tramo.clave);
        return {
            etiqueta: tramo.etiqueta,
            cantidad: delTramo.length,
            monto: delTramo.reduce((acc, item) => acc + item.saldo, 0),
        };
    });
    return {
        pendiente: pendientes.reduce((acc, item) => acc + item.saldo, 0),
        pagado: items
            .filter((item) => item.estado === "PAGADA")
            .reduce((acc, item) => acc + item.pagado, 0),
        documentosPendientes: pendientes.length,
        vencimientos,
    };
}

interface DocumentoCrudo {
    id: string;
    numero: string;
    fecha: Date;
    contraparteId: string;
    contraparteNombre: string;
    total: unknown;
    pagos: { monto: unknown }[];
}

function normalizarItems(
    documentos: DocumentoCrudo[],
    ahora: Date,
): ItemCartera[] {
    return documentos.map((documento) => {
        const total = Number(documento.total);
        const pagado = documento.pagos.reduce(
            (acc, pago) => acc + Number(pago.monto),
            0,
        );
        const saldo = Math.max(0, total - pagado);
        const dias = diasDesde(documento.fecha, ahora);
        return {
            documentoId: documento.id,
            numero: documento.numero,
            fecha: documento.fecha.toISOString(),
            contraparteId: documento.contraparteId,
            contraparteNombre: documento.contraparteNombre,
            total,
            pagado,
            saldo,
            dias,
            tramo: tramoDe(dias),
            estado: saldo > 0.005 ? "PENDIENTE" : "PAGADA",
        };
    });
}

export function createCxcCxpService(prisma: PrismaClient) {
    async function documentosCxc(
        empresaId: string,
        clienteId?: string,
    ): Promise<DocumentoCrudo[]> {
        const ventas = await prisma.venta.findMany({
            where: {
                empresaId,
                estado: "CONFIRMADA",
                ...(clienteId ? { clienteId } : {}),
            },
            select: {
                id: true,
                creadaEn: true,
                total: true,
                clienteId: true,
                cliente: { select: { nombre: true, apellido: true } },
                pagos: { select: { monto: true } },
                factura: { select: { numero: true } },
            },
            orderBy: { creadaEn: "asc" },
        });
        return ventas.map((venta) => ({
            id: venta.id,
            numero: venta.factura
                ? `F-${venta.factura.numero}`
                : venta.id.slice(0, 8).toUpperCase(),
            fecha: venta.creadaEn,
            contraparteId: venta.clienteId,
            contraparteNombre: [
                venta.cliente.nombre,
                venta.cliente.apellido,
            ]
                .filter(Boolean)
                .join(" "),
            total: venta.total,
            pagos: venta.pagos,
        }));
    }

    async function documentosCxp(
        empresaId: string,
        proveedorId?: string,
    ): Promise<DocumentoCrudo[]> {
        const compras = await prisma.compra.findMany({
            where: {
                empresaId,
                estado: "RECIBIDA",
                ...(proveedorId ? { proveedorId } : {}),
            },
            select: {
                id: true,
                creadaEn: true,
                total: true,
                proveedorId: true,
                proveedor: { select: { nombre: true } },
                pagos: { select: { monto: true } },
            },
            orderBy: { creadaEn: "asc" },
        });
        return compras.map((compra) => ({
            id: compra.id,
            numero: compra.id.slice(0, 8).toUpperCase(),
            fecha: compra.creadaEn,
            contraparteId: compra.proveedorId,
            contraparteNombre: compra.proveedor.nombre,
            total: compra.total,
            pagos: compra.pagos,
        }));
    }

    function filtrarYPaginar(
        items: ItemCartera[],
        opciones: {
            estado?: string | undefined;
            contraparteId?: string | undefined;
            pagina: number;
            porPagina: number;
        },
    ) {
        let filtrados = items;
        if (opciones.estado === "pendiente") {
            filtrados = filtrados.filter((item) => item.estado === "PENDIENTE");
        } else if (opciones.estado === "pagada") {
            filtrados = filtrados.filter((item) => item.estado === "PAGADA");
        }
        if (opciones.contraparteId) {
            filtrados = filtrados.filter(
                (item) => item.contraparteId === opciones.contraparteId,
            );
        }
        const inicio = (opciones.pagina - 1) * opciones.porPagina;
        return {
            items: filtrados.slice(inicio, inicio + opciones.porPagina),
            total: filtrados.length,
        };
    }

    return {
        async listarCxc(
            empresaId: string,
            opciones: {
                estado?: string;
                clienteId?: string;
                pagina: number;
                porPagina: number;
            },
        ) {
            const items = normalizarItems(
                await documentosCxc(empresaId, opciones.clienteId),
                new Date(),
            );
            const { items: pagina, total } = filtrarYPaginar(items, {
                estado: opciones.estado,
                contraparteId: opciones.clienteId,
                pagina: opciones.pagina,
                porPagina: opciones.porPagina,
            });
            return {
                items: pagina,
                total,
                pagina: opciones.pagina,
                porPagina: opciones.porPagina,
                resumen: construirResumen(items),
            };
        },

        async listarCxp(
            empresaId: string,
            opciones: {
                estado?: string;
                proveedorId?: string;
                pagina: number;
                porPagina: number;
            },
        ) {
            const items = normalizarItems(
                await documentosCxp(empresaId, opciones.proveedorId),
                new Date(),
            );
            const { items: pagina, total } = filtrarYPaginar(items, {
                estado: opciones.estado,
                contraparteId: opciones.proveedorId,
                pagina: opciones.pagina,
                porPagina: opciones.porPagina,
            });
            return {
                items: pagina,
                total,
                pagina: opciones.pagina,
                porPagina: opciones.porPagina,
                resumen: construirResumen(items),
            };
        },
    };
}

export type CxcCxpService = ReturnType<typeof createCxcCxpService>;
