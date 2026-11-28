"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/app/lib/api";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";

type TipoCartera = "cxc" | "cxp";
type EstadoItem = "PENDIENTE" | "PAGADA";

interface ItemCartera {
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
    estado: EstadoItem;
}

interface Vencimiento {
    etiqueta: string;
    cantidad: number;
    monto: number;
}

interface RespuestaCartera {
    items: ItemCartera[];
    total: number;
    pagina: number;
    porPagina: number;
    resumen: {
        pendiente: number;
        pagado: number;
        documentosPendientes: number;
        vencimientos: Vencimiento[];
    };
}

const formatoMoneda = (valor: number) =>
    new Intl.NumberFormat("es-UY", {
        style: "currency",
        currency: "USD",
    }).format(valor);

const formatoFecha = (valor: string) =>
    new Date(valor).toLocaleDateString("es-UY", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });

const ETIQUETAS_TIPO: Record<TipoCartera, { titulo: string; contraparte: string }> = {
    cxc: { titulo: "Cuentas por cobrar", contraparte: "Cliente" },
    cxp: { titulo: "Cuentas por pagar", contraparte: "Proveedor" },
};

const ETIQUETAS_TRAMO: Record<string, string> = {
    corriente: "Corriente",
    d31_60: "31-60 días",
    d61_90: "61-90 días",
    mas90: "+90 días",
};

const CLASES_TRAMO: Record<string, string> = {
    corriente: "bg-emerald-100 text-emerald-700",
    d31_60: "bg-amber-100 text-amber-700",
    d61_90: "bg-orange-100 text-orange-700",
    mas90: "bg-rose-100 text-rose-700",
};

export default function PaginaCartera() {
    const [tipo, setTipo] = useState<TipoCartera>("cxc");
    const [estado, setEstado] = useState<"" | "pendiente" | "pagada">(
        "pendiente",
    );
    const [pagina, setPagina] = useState(1);
    const [datos, setDatos] = useState<RespuestaCartera | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const cargar = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            const params = new URLSearchParams({
                pagina: String(pagina),
                porPagina: "20",
            });
            if (estado) params.set("estado", estado);
            const respuesta = (await apiRequest(
                `/cxc-cxp/${tipo}?${params.toString()}`,
            )) as RespuestaCartera;
            setDatos(respuesta);
        } catch {
            setError("No se pudo cargar la cartera.");
        } finally {
            setCargando(false);
        }
    }, [tipo, estado, pagina]);

    useEffect(() => {
        const tarea = window.setTimeout(() => void cargar(), 0);
        return () => window.clearTimeout(tarea);
    }, [cargar]);

    function cambiarTipo(nuevo: TipoCartera) {
        setTipo(nuevo);
        setPagina(1);
    }

    function cambiarEstado(nuevo: "" | "pendiente" | "pagada") {
        setEstado(nuevo);
        setPagina(1);
    }

    const totalPaginas = datos
        ? Math.max(1, Math.ceil(datos.total / datos.porPagina))
        : 1;
    const etiquetas = ETIQUETAS_TIPO[tipo];

    return (
        <div className="mx-auto w-full max-w-7xl">
            <EncabezadoPagina
                kicker="Gestión"
                titulo="Cartera"
                descripcion="Saldos pendientes de cobro y pago con antigüedad por documento."
            />

            <div className="mb-5 flex flex-wrap items-center gap-2">
                {(["cxc", "cxp"] as const).map((valor) => (
                    <button
                        key={valor}
                        type="button"
                        onClick={() => cambiarTipo(valor)}
                        className={`rounded-full px-4 py-2 text-[13px] font-semibold transition-colors ${
                            tipo === valor
                                ? "bg-emerald-700 text-white"
                                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                        }`}
                    >
                        {ETIQUETAS_TIPO[valor].titulo}
                    </button>
                ))}
                <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
                {(
                    [
                        ["", "Todas"],
                        ["pendiente", "Pendientes"],
                        ["pagada", "Pagadas"],
                    ] as const
                ).map(([valor, texto]) => (
                    <button
                        key={valor}
                        type="button"
                        onClick={() => cambiarEstado(valor)}
                        className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                            estado === valor
                                ? "bg-slate-800 text-white"
                                : "bg-white text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50"
                        }`}
                    >
                        {texto}
                    </button>
                ))}
            </div>

            {error ? (
                <p
                    role="alert"
                    className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
                >
                    {error}
                </p>
            ) : null}

            {datos ? (
                <>
                    <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="rounded-xl border border-slate-200 bg-white p-4">
                            <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                                Pendiente
                            </p>
                            <p className="mt-1 text-xl font-bold text-slate-900">
                                {formatoMoneda(datos.resumen.pendiente)}
                            </p>
                            <p className="text-[11.5px] text-slate-500">
                                {datos.resumen.documentosPendientes} documentos
                            </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-white p-4">
                            <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                                Cobrado/Pagado
                            </p>
                            <p className="mt-1 text-xl font-bold text-emerald-700">
                                {formatoMoneda(datos.resumen.pagado)}
                            </p>
                        </div>
                        {datos.resumen.vencimientos.map((vencimiento) => (
                            <div
                                key={vencimiento.etiqueta}
                                className="rounded-xl border border-slate-200 bg-white p-4"
                            >
                                <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                                    {vencimiento.etiqueta}
                                </p>
                                <p className="mt-1 text-lg font-bold text-slate-900">
                                    {formatoMoneda(vencimiento.monto)}
                                </p>
                                <p className="text-[11.5px] text-slate-500">
                                    {vencimiento.cantidad} docs
                                </p>
                            </div>
                        ))}
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                        <table className="w-full min-w-[760px] text-sm">
                            <thead>
                                <tr className="border-b border-slate-100 text-left text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                                    <th className="px-4 py-3">Documento</th>
                                    <th className="px-4 py-3">{etiquetas.contraparte}</th>
                                    <th className="px-4 py-3">Fecha</th>
                                    <th className="px-4 py-3 text-right">Total</th>
                                    <th className="px-4 py-3 text-right">Pagado</th>
                                    <th className="px-4 py-3 text-right">Saldo</th>
                                    <th className="px-4 py-3">Antigüedad</th>
                                    <th className="px-4 py-3">Estado</th>
                                </tr>
                            </thead>
                            <tbody>
                                {cargando ? (
                                    <tr>
                                        <td
                                            colSpan={8}
                                            className="px-4 py-10 text-center text-slate-400"
                                        >
                                            Cargando…
                                        </td>
                                    </tr>
                                ) : datos.items.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={8}
                                            className="px-4 py-10 text-center text-slate-400"
                                        >
                                            No hay documentos para mostrar.
                                        </td>
                                    </tr>
                                ) : (
                                    datos.items.map((item) => (
                                        <tr
                                            key={item.documentoId}
                                            className="border-b border-slate-50 last:border-0"
                                        >
                                            <td className="px-4 py-3 font-mono text-xs text-slate-600">
                                                {item.numero}
                                            </td>
                                            <td className="px-4 py-3 font-medium text-slate-800">
                                                {item.contraparteNombre}
                                            </td>
                                            <td className="px-4 py-3 text-slate-500">
                                                {formatoFecha(item.fecha)}
                                            </td>
                                            <td className="px-4 py-3 text-right tabular-nums">
                                                {formatoMoneda(item.total)}
                                            </td>
                                            <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                                                {formatoMoneda(item.pagado)}
                                            </td>
                                            <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                                                {formatoMoneda(item.saldo)}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${CLASES_TRAMO[item.tramo] ?? "bg-slate-100 text-slate-600"}`}
                                                >
                                                    {ETIQUETAS_TRAMO[item.tramo] ??
                                                        item.tramo}{" "}
                                                    · {item.dias}d
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                                        item.estado === "PENDIENTE"
                                                            ? "bg-amber-100 text-amber-700"
                                                            : "bg-emerald-100 text-emerald-700"
                                                    }`}
                                                >
                                                    {item.estado === "PENDIENTE"
                                                        ? "Pendiente"
                                                        : "Pagada"}
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {totalPaginas > 1 ? (
                        <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
                            <span>
                                {datos.total} documentos · página {datos.pagina} de{" "}
                                {totalPaginas}
                            </span>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    disabled={pagina <= 1}
                                    onClick={() => setPagina((p) => p - 1)}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                                >
                                    Anterior
                                </button>
                                <button
                                    type="button"
                                    disabled={pagina >= totalPaginas}
                                    onClick={() => setPagina((p) => p + 1)}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                                >
                                    Siguiente
                                </button>
                            </div>
                        </div>
                    ) : null}
                </>
            ) : null}
        </div>
    );
}
