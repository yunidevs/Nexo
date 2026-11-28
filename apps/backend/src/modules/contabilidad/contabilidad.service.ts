import { MetodoPago, Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../../errors/app-error.js";

/**
 * Contabilidad básica de partida doble.
 *
 * - Plan de cuentas estándar por empresa (`asegurarPlanCuentas`).
 * - `registrarAsiento` crea asientos balanceados (debe = haber) de forma
 *   transaccional; cada línea referencia una `CuentaContable`.
 * - Las funciones `contabilizar*` generan asientos automáticos desde los
 *   documentos existentes y son idempotentes: si ya existe un asiento con
 *   el mismo origen no se duplica.
 */

type ClienteDb = PrismaClient | Prisma.TransactionClient;

export interface LineaAsientoInput {
    cuentaCodigo: string;
    debe?: Prisma.Decimal | number | string;
    haber?: Prisma.Decimal | number | string;
    descripcion?: string;
}

export interface DatosAsiento {
    empresaId: string;
    fecha: Date;
    descripcion: string;
    origenEntidad?: string;
    origenId?: string;
    usuarioId?: string | null;
    lineas: LineaAsientoInput[];
}

interface CuentaSeed {
    codigo: string;
    nombre: string;
    tipo: "ACTIVO" | "PASIVO" | "PATRIMONIO" | "INGRESO" | "GASTO";
}

/** Plan de cuentas estándar inicial para cada empresa. */
const PLAN_CUENTAS: CuentaSeed[] = [
    { codigo: "1.1.01", nombre: "Caja", tipo: "ACTIVO" },
    { codigo: "1.1.02", nombre: "Bancos", tipo: "ACTIVO" },
    { codigo: "1.1.03", nombre: "Cuentas por cobrar", tipo: "ACTIVO" },
    { codigo: "1.2.01", nombre: "Inventario", tipo: "ACTIVO" },
    { codigo: "2.1.01", nombre: "Cuentas por pagar", tipo: "PASIVO" },
    { codigo: "2.1.02", nombre: "IVA débito fiscal", tipo: "PASIVO" },
    { codigo: "3.1.01", nombre: "Capital", tipo: "PATRIMONIO" },
    { codigo: "4.1.01", nombre: "Ventas", tipo: "INGRESO" },
    { codigo: "4.1.02", nombre: "Descuentos y devoluciones", tipo: "INGRESO" },
    { codigo: "5.1.01", nombre: "Compras", tipo: "GASTO" },
    { codigo: "5.1.02", nombre: "IVA crédito fiscal", tipo: "ACTIVO" },
    { codigo: "5.2.01", nombre: "Gastos operativos", tipo: "GASTO" },
];

const cuentaEfectivo = "1.1.01";
const cuentaBancos = "1.1.02";
const cuentaCxC = "1.1.03";
const cuentaCxP = "2.1.01";
const cuentaIvaDebito = "2.1.02";
const cuentaVentas = "4.1.01";
const cuentaDescuentos = "4.1.02";
const cuentaCompras = "5.1.01";

/** Crea el plan de cuentas estándar si la empresa no tiene cuentas. */
export const asegurarPlanCuentas = async (
    db: ClienteDb,
    empresaId: string,
): Promise<void> => {
    const existentes = await db.cuentaContable.count({ where: { empresaId } });
    if (existentes > 0) return;

    await db.cuentaContable.createMany({
        data: PLAN_CUENTAS.map((cuenta) => ({
            empresaId,
            codigo: cuenta.codigo,
            nombre: cuenta.nombre,
            tipo: cuenta.tipo,
            esSistema: true,
        })),
    });
};

const mapaCuentas = async (
    db: ClienteDb,
    empresaId: string,
): Promise<Map<string, string>> => {
    await asegurarPlanCuentas(db, empresaId);
    const cuentas = await db.cuentaContable.findMany({
        where: { empresaId, activa: true },
        select: { id: true, codigo: true },
    });
    return new Map(cuentas.map((cuenta) => [cuenta.codigo, cuenta.id]));
};

const aDecimal = (valor: Prisma.Decimal | number | string | undefined) =>
    new Prisma.Decimal(valor ?? 0);

/**
 * Registra un asiento contable balanceado. Valida que la suma de débitos
 * iguale la de créditos y que cada línea use una cuenta activa de la
 * empresa. Debe llamarse dentro de la transacción del documento origen.
 */
export const registrarAsiento = async (
    db: ClienteDb,
    datos: DatosAsiento,
): Promise<string> => {
    const cuentas = await mapaCuentas(db, datos.empresaId);

    let totalDebe = new Prisma.Decimal(0);
    let totalHaber = new Prisma.Decimal(0);
    const lineas = datos.lineas
        .map((linea) => {
            const cuentaId = cuentas.get(linea.cuentaCodigo);
            if (!cuentaId) {
                throw new AppError(
                    "CUENTA_NO_ENCONTRADA",
                    `La cuenta ${linea.cuentaCodigo} no existe en el plan de cuentas.`,
                    500,
                );
            }
            const debe = aDecimal(linea.debe);
            const haber = aDecimal(linea.haber);
            if (debe.greaterThan(0) && haber.greaterThan(0)) {
                throw new AppError(
                    "LINEA_ASIENTO_INVALIDA",
                    "Una línea de asiento no puede tener debe y haber a la vez.",
                    400,
                );
            }
            totalDebe = totalDebe.add(debe);
            totalHaber = totalHaber.add(haber);
            return {
                cuentaId,
                debe,
                haber,
                ...(linea.descripcion ? { descripcion: linea.descripcion } : {}),
            };
        })
        .filter((linea) => linea.debe.greaterThan(0) || linea.haber.greaterThan(0));

    if (lineas.length === 0) {
        throw new AppError(
            "ASIENTO_VACIO",
            "El asiento no tiene líneas con importe.",
            400,
        );
    }
    if (!totalDebe.equals(totalHaber)) {
        throw new AppError(
            "ASIENTO_DESBALANCEADO",
            "El asiento no balancea: la suma de débitos debe igualar la de créditos.",
            400,
        );
    }

    const asiento = await db.asientoContable.create({
        data: {
            empresaId: datos.empresaId,
            fecha: datos.fecha,
            descripcion: datos.descripcion,
            ...(datos.origenEntidad
                ? { origenEntidad: datos.origenEntidad }
                : {}),
            ...(datos.origenId ? { origenId: datos.origenId } : {}),
            ...(datos.usuarioId ? { usuarioId: datos.usuarioId } : {}),
            lineas: { create: lineas },
        },
        select: { id: true },
    });
    return asiento.id;
};

const yaContabilizado = async (
    db: ClienteDb,
    empresaId: string,
    origenEntidad: string,
    origenId: string,
): Promise<boolean> =>
    (await db.asientoContable.count({
        where: { empresaId, origenEntidad, origenId },
    })) > 0;

const cuentaSegunMetodo = (metodo: MetodoPago): string =>
    metodo === MetodoPago.EFECTIVO ? cuentaEfectivo : cuentaBancos;

/**
 * Genera los asientos de una venta y sus pagos. Idempotente por venta y
 * por pago: seguro llamarlo al confirmar la venta y al registrar cada pago.
 */
export const contabilizarVenta = async (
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
            costoEnvio: true,
            creadaEn: true,
            cliente: { select: { nombre: true } },
            pagos: {
                select: { id: true, metodo: true, monto: true, creadaEn: true },
            },
        },
    });
    if (!venta || venta.estado !== "CONFIRMADA") return;

    if (
        !(await yaContabilizado(db, venta.empresaId, "VENTA", venta.id))
    ) {
        // Ventas se acredita bruto (subtotal + envío) y el descuento va a su
        // cuenta deudora: así el asiento balancea (CxC = Ventas − Descuentos + IVA).
        const ventas = venta.subtotal.add(venta.costoEnvio);
        const lineas: LineaAsientoInput[] = [
            {
                cuentaCodigo: cuentaCxC,
                debe: venta.total,
                descripcion: `Venta a ${venta.cliente.nombre}`,
            },
        ];
        if (ventas.greaterThan(0)) {
            lineas.push({
                cuentaCodigo: cuentaVentas,
                haber: ventas,
                descripcion: "Ingresos por ventas",
            });
        }
        if (venta.descuento.greaterThan(0)) {
            lineas.push({
                cuentaCodigo: cuentaDescuentos,
                debe: venta.descuento,
                descripcion: "Descuentos otorgados",
            });
        }
        if (venta.impuesto.greaterThan(0)) {
            lineas.push({
                cuentaCodigo: cuentaIvaDebito,
                haber: venta.impuesto,
                descripcion: "IVA débito fiscal",
            });
        }
        await registrarAsiento(db, {
            empresaId: venta.empresaId,
            fecha: venta.creadaEn,
            descripcion: `Venta ${venta.id.slice(0, 8)} — ${venta.cliente.nombre}`,
            origenEntidad: "VENTA",
            origenId: venta.id,
            lineas,
        });
    }

    for (const pago of venta.pagos) {
        const origenId = pago.id;
        if (
            await yaContabilizado(
                db,
                venta.empresaId,
                "PAGO_VENTA",
                origenId,
            )
        ) {
            continue;
        }
        await registrarAsiento(db, {
            empresaId: venta.empresaId,
            fecha: pago.creadaEn,
            descripcion: `Pago de venta (${pago.metodo})`,
            origenEntidad: "PAGO_VENTA",
            origenId,
            lineas: [
                {
                    cuentaCodigo: cuentaSegunMetodo(pago.metodo),
                    debe: pago.monto,
                },
                { cuentaCodigo: cuentaCxC, haber: pago.monto },
            ],
        });
    }
};

/** Asiento de una compra registrada (Debe compras / Haber CxP). */
export const contabilizarCompra = async (
    db: ClienteDb,
    compraId: string,
): Promise<void> => {
    const compra = await db.compra.findUnique({
        where: { id: compraId },
        select: {
            id: true,
            empresaId: true,
            estado: true,
            total: true,
            creadaEn: true,
            fechaCompra: true,
            proveedor: { select: { nombre: true } },
        },
    });
    if (!compra || compra.estado !== "RECIBIDA") return;
    if (await yaContabilizado(db, compra.empresaId, "COMPRA", compra.id)) {
        return;
    }

    await registrarAsiento(db, {
        empresaId: compra.empresaId,
        fecha: compra.fechaCompra,
        descripcion: `Compra a ${compra.proveedor.nombre}`,
        origenEntidad: "COMPRA",
        origenId: compra.id,
        lineas: [
            { cuentaCodigo: cuentaCompras, debe: compra.total },
            { cuentaCodigo: cuentaCxP, haber: compra.total },
        ],
    });
};

/**
 * Revierte los asientos de una venta cancelada: crea un asiento de reverso
 * (débitos ↔ créditos) por cada asiento origen VENTA/PAGO_VENTA. Es
 * idempotente mediante el origen `CANCELACION_VENTA`.
 */
export const contabilizarCancelacionVenta = async (
    db: ClienteDb,
    ventaId: string,
): Promise<void> => {
    const venta = await db.venta.findUnique({
        where: { id: ventaId },
        select: { empresaId: true, estado: true },
    });
    if (!venta || venta.estado !== "CANCELADA") return;
    if (
        await yaContabilizado(
            db,
            venta.empresaId,
            "CANCELACION_VENTA",
            ventaId,
        )
    ) {
        return;
    }

    const asientos = await db.asientoContable.findMany({
        where: {
            empresaId: venta.empresaId,
            origenEntidad: { in: ["VENTA", "PAGO_VENTA"] },
            origenId: ventaId,
        },
        include: {
            lineas: {
                select: {
                    cuenta: { select: { codigo: true } },
                    debe: true,
                    haber: true,
                    descripcion: true,
                },
            },
        },
    });

    for (const asiento of asientos) {
        const lineas: LineaAsientoInput[] = asiento.lineas.map((linea) => ({
            cuentaCodigo: linea.cuenta.codigo,
            debe: linea.haber,
            haber: linea.debe,
            ...(linea.descripcion ? { descripcion: linea.descripcion } : {}),
        }));
        await registrarAsiento(db, {
            empresaId: venta.empresaId,
            fecha: new Date(),
            descripcion: `Reverso por cancelación: ${asiento.descripcion}`,
            origenEntidad: "CANCELACION_VENTA",
            origenId: ventaId,
            lineas,
        });
    }
};

/** Asientos de los pagos de una compra (Debe CxP / Haber medio de pago). */
export const contabilizarPagosCompra = async (
    db: ClienteDb,
    compraId: string,
): Promise<void> => {
    const compra = await db.compra.findUnique({
        where: { id: compraId },
        select: {
            id: true,
            empresaId: true,
            pagos: {
                select: { id: true, metodo: true, monto: true, creadaEn: true },
            },
        },
    });
    if (!compra) return;

    for (const pago of compra.pagos) {
        if (
            await yaContabilizado(
                db,
                compra.empresaId,
                "PAGO_COMPRA",
                pago.id,
            )
        ) {
            continue;
        }
        await registrarAsiento(db, {
            empresaId: compra.empresaId,
            fecha: pago.creadaEn,
            descripcion: `Pago a proveedor (${pago.metodo})`,
            origenEntidad: "PAGO_COMPRA",
            origenId: pago.id,
            lineas: [
                { cuentaCodigo: cuentaCxP, debe: pago.monto },
                {
                    cuentaCodigo: cuentaSegunMetodo(pago.metodo),
                    haber: pago.monto,
                },
            ],
        });
    }
};

// ============================================================
// CONSULTAS (reportes contables)
// ============================================================

export interface SaldoCuenta {
    cuentaId: string;
    codigo: string;
    nombre: string;
    tipo: string;
    debe: Prisma.Decimal;
    haber: Prisma.Decimal;
    saldo: Prisma.Decimal;
}

/**
 * Saldos por cuenta hasta una fecha (inclusive). El saldo respeta la
 * naturaleza de la cuenta: ACTIVO/GASTO = debe - haber; el resto
 * haber - debe.
 */
export const saldosPorCuenta = async (
    prisma: PrismaClient,
    empresaId: string,
    hasta?: Date,
): Promise<SaldoCuenta[]> => {
    const filas = await prisma.$queryRaw<
        {
            cuenta_id: string;
            codigo: string;
            nombre: string;
            tipo: string;
            debe: Prisma.Decimal;
            haber: Prisma.Decimal;
        }[]
    >`
        SELECT c.id AS cuenta_id, c.codigo, c.nombre,
               c.tipo::text AS tipo,
               COALESCE(SUM(l.debe), 0) AS debe,
               COALESCE(SUM(l.haber), 0) AS haber
        FROM cuentas_contables c
        LEFT JOIN lineas_asiento l ON l.cuenta_id = c.id
        LEFT JOIN asientos_contables a ON a.id = l.asiento_id
            AND a.empresa_id = c.empresa_id
            ${hasta ? Prisma.sql`AND a.fecha <= ${hasta}` : Prisma.empty}
        WHERE c.empresa_id = ${empresaId}::uuid
          AND c.activa = true
        GROUP BY c.id, c.codigo, c.nombre, c.tipo
        ORDER BY c.codigo
    `;

    return filas.map((fila) => {
        const debe = new Prisma.Decimal(fila.debe);
        const haber = new Prisma.Decimal(fila.haber);
        const esDeudora = fila.tipo === "ACTIVO" || fila.tipo === "GASTO";
        const saldo = esDeudora ? debe.sub(haber) : haber.sub(debe);
        return {
            cuentaId: fila.cuenta_id,
            codigo: fila.codigo,
            nombre: fila.nombre,
            tipo: fila.tipo,
            debe,
            haber,
            saldo,
        };
    });
};

export interface BalanceGeneral {
    activos: Prisma.Decimal;
    pasivos: Prisma.Decimal;
    patrimonio: Prisma.Decimal;
    resultadoEjercicio: Prisma.Decimal;
    /** Activo = Pasivo + Patrimonio + Resultado (0 si cuadra). */
    diferencia: Prisma.Decimal;
    cuentas: SaldoCuenta[];
}

export const balanceGeneral = async (
    prisma: PrismaClient,
    empresaId: string,
    hasta?: Date,
): Promise<BalanceGeneral> => {
    const cuentas = await saldosPorCuenta(prisma, empresaId, hasta);
    const sumar = (tipos: string[]) =>
        cuentas
            .filter((cuenta) => tipos.includes(cuenta.tipo))
            .reduce(
                (suma, cuenta) => suma.add(cuenta.saldo.abs()),
                new Prisma.Decimal(0),
            );

    const ingresos = sumar(["INGRESO"]);
    const gastos = sumar(["GASTO"]);
    const resultado = ingresos.sub(gastos);

    const activos = sumar(["ACTIVO"]);
    const pasivos = sumar(["PASIVO"]);
    const patrimonio = sumar(["PATRIMONIO"]).add(resultado);

    return {
        activos,
        pasivos,
        patrimonio,
        resultadoEjercicio: resultado,
        diferencia: activos.sub(pasivos.add(patrimonio)),
        cuentas,
    };
};

export interface EstadoResultados {
    ingresos: Prisma.Decimal;
    gastos: Prisma.Decimal;
    resultado: Prisma.Decimal;
    desde: Date;
    hasta: Date;
}

export const estadoResultados = async (
    prisma: PrismaClient,
    empresaId: string,
    desde: Date,
    hasta: Date,
): Promise<EstadoResultados> => {
    const movimientos = await prisma.$queryRaw<
        { tipo: string; monto: Prisma.Decimal }[]
    >`
        SELECT c.tipo::text AS tipo,
               COALESCE(SUM(
                   CASE WHEN c.tipo IN ('ACTIVO', 'GASTO')
                        THEN l.debe - l.haber
                        ELSE l.haber - l.debe END
               ), 0) AS monto
        FROM cuentas_contables c
        JOIN lineas_asiento l ON l.cuenta_id = c.id
        JOIN asientos_contables a ON a.id = l.asiento_id
        WHERE c.empresa_id = ${empresaId}::uuid
          AND c.tipo IN ('INGRESO', 'GASTO')
          AND a.fecha >= ${desde}
          AND a.fecha <= ${hasta}
        GROUP BY c.tipo
    `;

    const porTipo = new Map(movimientos.map((m) => [m.tipo, new Prisma.Decimal(m.monto)]));
    const ingresos = porTipo.get("INGRESO") ?? new Prisma.Decimal(0);
    const gastos = (porTipo.get("GASTO") ?? new Prisma.Decimal(0)).abs();

    return { ingresos, gastos, resultado: ingresos.sub(gastos), desde, hasta };
};

export interface AsientoContablePublico {
    id: string;
    fecha: Date;
    descripcion: string;
    lineas: {
        cuentaCodigo: string;
        cuentaNombre: string;
        debe: Prisma.Decimal;
        haber: Prisma.Decimal;
        descripcion: string | null;
    }[];
}

export const listarAsientosContables = async (
    prisma: PrismaClient,
    empresaId: string,
    opciones: {
        pagina: number;
        limite: number;
        desde?: Date | undefined;
        hasta?: Date | undefined;
    },
): Promise<{
    datos: AsientoContablePublico[];
    paginacion: { pagina: number; limite: number; total: number; totalPaginas: number };
}> => {
    const where: Prisma.AsientoContableWhereInput = {
        empresaId,
        ...(opciones.desde || opciones.hasta
            ? {
                  fecha: {
                      ...(opciones.desde ? { gte: opciones.desde } : {}),
                      ...(opciones.hasta ? { lte: opciones.hasta } : {}),
                  },
              }
            : {}),
    };
    const [asientos, total] = await Promise.all([
        prisma.asientoContable.findMany({
            where,
            orderBy: [{ fecha: "desc" }, { creadaEn: "desc" }],
            skip: (opciones.pagina - 1) * opciones.limite,
            take: opciones.limite,
            select: {
                id: true,
                fecha: true,
                descripcion: true,
                lineas: {
                    select: {
                        debe: true,
                        haber: true,
                        descripcion: true,
                        cuenta: { select: { codigo: true, nombre: true } },
                    },
                    orderBy: { cuenta: { codigo: "asc" } },
                },
            },
        }),
        prisma.asientoContable.count({ where }),
    ]);

    return {
        datos: asientos.map((asiento) => ({
            id: asiento.id,
            fecha: asiento.fecha,
            descripcion: asiento.descripcion,
            lineas: asiento.lineas.map((linea) => ({
                cuentaCodigo: linea.cuenta.codigo,
                cuentaNombre: linea.cuenta.nombre,
                debe: linea.debe,
                haber: linea.haber,
                descripcion: linea.descripcion,
            })),
        })),
        paginacion: {
            pagina: opciones.pagina,
            limite: opciones.limite,
            total,
            totalPaginas: Math.max(1, Math.ceil(total / opciones.limite)),
        },
    };
};

export interface ContabilidadService {
    saldos(empresaId: string, hasta?: Date): Promise<SaldoCuenta[]>;
    balance(empresaId: string, hasta?: Date): Promise<BalanceGeneral>;
    resultados(
        empresaId: string,
        desde: Date,
        hasta: Date,
    ): Promise<EstadoResultados>;
    asientos(
        empresaId: string,
        opciones: {
            pagina: number;
            limite: number;
            desde?: Date | undefined;
            hasta?: Date | undefined;
        },
    ): Promise<{
        datos: AsientoContablePublico[];
        paginacion: {
            pagina: number;
            limite: number;
            total: number;
            totalPaginas: number;
        };
    }>;
    cuentas(empresaId: string): Promise<
        {
            id: string;
            codigo: string;
            nombre: string;
            tipo: string;
            esSistema: boolean;
            activa: boolean;
        }[]
    >;
}

export const createContabilidadService = (
    prisma: PrismaClient,
): ContabilidadService => ({
    saldos: (empresaId, hasta) => saldosPorCuenta(prisma, empresaId, hasta),
    balance: (empresaId, hasta) => balanceGeneral(prisma, empresaId, hasta),
    resultados: (empresaId, desde, hasta) =>
        estadoResultados(prisma, empresaId, desde, hasta),
    asientos: (empresaId, opciones) =>
        listarAsientosContables(prisma, empresaId, opciones),
    cuentas: (empresaId) =>
        prisma.cuentaContable.findMany({
            where: { empresaId },
            orderBy: { codigo: "asc" },
            select: {
                id: true,
                codigo: true,
                nombre: true,
                tipo: true,
                esSistema: true,
                activa: true,
            },
        }),
});
