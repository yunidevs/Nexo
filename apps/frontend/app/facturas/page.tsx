"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/app/lib/api";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";

type EstadoFactura = "EMITIDA" | "ANULADA";

interface Factura {
    id: string;
    numero: number;
    fecha: string;
    estado: EstadoFactura;
    clienteNombre: string;
    subtotal: string;
    descuento: string;
    impuesto: string;
    total: string;
    ventaId: string;
    anuladaEn: string | null;
    cfeEstado: string | null;
    cfeNumero: string | null;
    cfeFecha: string | null;
    creadaEn: string;
}

interface FacturaDetalle extends Factura {
    empresa: { nombre: string };
}

interface Paginacion {
    pagina: number;
    limite: number;
    total: number;
    totalPaginas: number;
}

const formatoMoneda = (valor: string | number) =>
    new Intl.NumberFormat("es-UY", {
        style: "currency",
        currency: "USD",
    }).format(Number(valor));

const formatoFecha = (valor: string) =>
    new Date(valor).toLocaleDateString("es-UY", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });

const formatoFechaHora = (valor: string) =>
    new Date(valor).toLocaleString("es-UY", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });

const ETIQUETAS_ESTADO: Record<EstadoFactura, string> = {
    EMITIDA: "Emitida",
    ANULADA: "Anulada",
};

const CLASES_ESTADO: Record<EstadoFactura, string> = {
    EMITIDA: "bg-emerald-100 text-emerald-700",
    ANULADA: "bg-rose-100 text-rose-700",
};

const ETIQUETAS_CFE: Record<string, string> = {
    TIMBRADO: "CFE timbrado",
    PENDIENTE: "CFE pendiente",
    ERROR: "CFE con error",
};

const CLASES_CFE: Record<string, string> = {
    TIMBRADO: "bg-sky-100 text-sky-700",
    PENDIENTE: "bg-amber-100 text-amber-700",
    ERROR: "bg-rose-100 text-rose-700",
};

export default function PaginaFacturas() {
    const [facturas, setFacturas] = useState<Factura[]>([]);
    const [paginacion, setPaginacion] = useState<Paginacion | null>(null);
    const [pagina, setPagina] = useState(1);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [detalle, setDetalle] = useState<FacturaDetalle | null>(null);
    const [cargandoDetalle, setCargandoDetalle] = useState(false);

    const cargar = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            const datos = (await apiRequest(
                `/facturas?pagina=${pagina}&limite=20`,
            )) as {
                datos: Factura[];
                paginacion: Paginacion;
            };
            setFacturas(datos.datos);
            setPaginacion(datos.paginacion);
        } catch {
            setError("No se pudieron cargar las facturas.");
        } finally {
            setCargando(false);
        }
    }, [pagina]);

    useEffect(() => {
        const tarea = window.setTimeout(() => void cargar(), 0);
        return () => window.clearTimeout(tarea);
    }, [cargar]);

    async function abrirDetalle(factura: Factura) {
        setCargandoDetalle(true);
        setError(null);
        try {
            const detalleFactura =
                (await apiRequest(`/facturas/${factura.id}`)) as FacturaDetalle;
            setDetalle(detalleFactura);
        } catch {
            setError("No se pudo cargar el detalle de la factura.");
        } finally {
            setCargandoDetalle(false);
        }
    }

    return (
        <div className="mx-auto w-full max-w-7xl">
            <EncabezadoPagina
                kicker="Gestión"
                titulo="Facturas"
                descripcion="Documentos fiscales emitidos automáticamente por cada venta confirmada."
            />

            {error && (
                <div
                    role="alert"
                    className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
                >
                    {error}
                </div>
            )}

            {cargando ? (
                <p className="mt-8 text-sm text-slate-500">
                    Cargando facturas…
                </p>
            ) : facturas.length === 0 ? (
                <div className="mt-8 rounded-xl border border-slate-200 bg-white px-6 py-10 text-center">
                    <p className="text-sm font-medium text-slate-700">
                        Todavía no hay facturas emitidas.
                    </p>
                    <p className="mt-1 text-[13px] text-slate-500">
                        Se generan automáticamente al confirmar cada venta.
                    </p>
                </div>
            ) : (
                <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-[13px]">
                        <thead>
                            <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                                <th className="px-4 py-2.5">Número</th>
                                <th className="px-4 py-2.5">Fecha</th>
                                <th className="px-4 py-2.5">Cliente</th>
                                <th className="px-4 py-2.5">Estado</th>
                                <th className="px-4 py-2.5 text-right">
                                    Total
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {facturas.map((factura) => (
                                <tr
                                    key={factura.id}
                                    onClick={() => void abrirDetalle(factura)}
                                    className="cursor-pointer border-b border-slate-100 transition hover:bg-slate-50 last:border-0"
                                >
                                    <td className="px-4 py-3 font-mono text-[12px] font-semibold text-slate-800">
                                        #{String(factura.numero).padStart(6, "0")}
                                    </td>
                                    <td className="px-4 py-3 text-slate-600">
                                        {formatoFecha(factura.fecha)}
                                    </td>
                                    <td className="px-4 py-3 text-slate-700">
                                        {factura.clienteNombre}
                                    </td>
                                    <td className="px-4 py-3">
                                        <span
                                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${CLASES_ESTADO[factura.estado]}`}
                                        >
                                            {ETIQUETAS_ESTADO[factura.estado]}
                                        </span>
                                        {factura.cfeEstado ? (
                                            <span
                                                className={`ml-1.5 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${CLASES_CFE[factura.cfeEstado] ?? "bg-slate-100 text-slate-600"}`}
                                                title={
                                                    factura.cfeNumero
                                                        ? `CFE N° ${factura.cfeNumero}`
                                                        : undefined
                                                }
                                            >
                                                {ETIQUETAS_CFE[
                                                    factura.cfeEstado
                                                ] ?? factura.cfeEstado}
                                            </span>
                                        ) : null}
                                    </td>
                                    <td className="px-4 py-3 text-right font-medium text-slate-800">
                                        {formatoMoneda(factura.total)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {paginacion && paginacion.totalPaginas > 1 && (
                <div className="mt-4 flex items-center justify-center gap-2 text-[13px]">
                    <button
                        type="button"
                        disabled={pagina <= 1}
                        onClick={() => setPagina((p) => p - 1)}
                        className="rounded-md border border-slate-200 bg-white px-3 py-1 disabled:opacity-40"
                    >
                        Anterior
                    </button>
                    <span className="text-slate-500">
                        {pagina} / {paginacion.totalPaginas} ·{" "}
                        {paginacion.total} facturas
                    </span>
                    <button
                        type="button"
                        disabled={pagina >= paginacion.totalPaginas}
                        onClick={() => setPagina((p) => p + 1)}
                        className="rounded-md border border-slate-200 bg-white px-3 py-1 disabled:opacity-40"
                    >
                        Siguiente
                    </button>
                </div>
            )}

            {(detalle || cargandoDetalle) && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Detalle de factura"
                    onClick={() => {
                        if (!cargandoDetalle) setDetalle(null);
                    }}
                >
                    <div
                        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
                        onClick={(evento) => evento.stopPropagation()}
                    >
                        {cargandoDetalle || !detalle ? (
                            <p className="text-sm text-slate-500">
                                Cargando detalle…
                            </p>
                        ) : (
                            <>
                                <div className="flex items-start justify-between">
                                    <div>
                                        <p className="font-mono text-lg font-bold text-slate-900">
                                            Factura #{String(detalle.numero).padStart(6, "0")}
                                        </p>
                                        <p className="text-[13px] text-slate-500">
                                            {detalle.empresa.nombre}
                                        </p>
                                    </div>
                                    <span
                                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${CLASES_ESTADO[detalle.estado]}`}
                                    >
                                        {ETIQUETAS_ESTADO[detalle.estado]}
                                    </span>
                                </div>

                                <dl className="mt-5 space-y-2 text-[13px]">
                                    <div className="flex justify-between">
                                        <dt className="text-slate-500">
                                            Fecha de emisión
                                        </dt>
                                        <dd className="text-slate-800">
                                            {formatoFecha(detalle.fecha)}
                                        </dd>
                                    </div>
                                    <div className="flex justify-between">
                                        <dt className="text-slate-500">
                                            Cliente
                                        </dt>
                                        <dd className="text-slate-800">
                                            {detalle.clienteNombre}
                                        </dd>
                                    </div>
                                    <div className="flex justify-between gap-4">
                                        <dt className="text-slate-500">
                                            Facturación electrónica
                                        </dt>
                                        <dd className="text-right text-slate-800">
                                            {detalle.cfeEstado ? (
                                                <>
                                                    <span
                                                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${CLASES_CFE[detalle.cfeEstado] ?? "bg-slate-100 text-slate-600"}`}
                                                    >
                                                        {ETIQUETAS_CFE[
                                                            detalle.cfeEstado
                                                        ] ?? detalle.cfeEstado}
                                                    </span>
                                                    {detalle.cfeNumero ? (
                                                        <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                                                            N° {detalle.cfeNumero}
                                                        </span>
                                                    ) : null}
                                                </>
                                            ) : (
                                                "Sin timbrar"
                                            )}
                                        </dd>
                                    </div>
                                    {detalle.estado === "ANULADA" &&
                                        detalle.anuladaEn && (
                                            <div className="flex justify-between">
                                                <dt className="text-slate-500">
                                                    Anulada el
                                                </dt>
                                                <dd className="text-rose-600">
                                                    {formatoFechaHora(
                                                        detalle.anuladaEn,
                                                    )}
                                                </dd>
                                            </div>
                                        )}
                                </dl>

                                <div className="mt-5 space-y-1.5 border-t border-slate-100 pt-4 text-[13px]">
                                    <div className="flex justify-between">
                                        <span className="text-slate-500">
                                            Subtotal
                                        </span>
                                        <span className="text-slate-800">
                                            {formatoMoneda(detalle.subtotal)}
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-slate-500">
                                            Descuento
                                        </span>
                                        <span className="text-slate-800">
                                            −{formatoMoneda(detalle.descuento)}
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-slate-500">
                                            Impuesto
                                        </span>
                                        <span className="text-slate-800">
                                            {formatoMoneda(detalle.impuesto)}
                                        </span>
                                    </div>
                                    <div className="flex justify-between border-t border-slate-100 pt-2 text-[15px] font-semibold">
                                        <span className="text-slate-800">
                                            Total
                                        </span>
                                        <span className="text-slate-900">
                                            {formatoMoneda(detalle.total)}
                                        </span>
                                    </div>
                                </div>

                                <p className="mt-4 text-[11px] text-slate-400">
                                    Registrada el{" "}
                                    {formatoFechaHora(detalle.creadaEn)} · Venta{" "}
                                    {detalle.ventaId.slice(0, 8)}…
                                </p>

                                <button
                                    type="button"
                                    onClick={() => setDetalle(null)}
                                    className="mt-5 w-full rounded-lg bg-indigo-500 px-3 py-2 text-[13px] font-semibold text-on-accent transition hover:bg-indigo-400"
                                >
                                    Cerrar
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
