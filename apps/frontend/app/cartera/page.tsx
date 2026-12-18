"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/app/lib/api";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";
import {
    FilaDato,
    TarjetaListado,
} from "@/app/components/tarjeta-listado";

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
    corriente: "bg-emerald-500/10 text-emerald-300",
    d31_60: "bg-amber-500/10 text-amber-300",
    d61_90: "bg-orange-500/10 text-orange-300",
    mas90: "bg-rose-500/10 text-rose-300",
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
                                : "bg-white/[0.04] text-slate-300 ring-1 ring-white/10 hover:bg-white/[0.07] hover:text-slate-200"
                        }`}
                    >
                        {ETIQUETAS_TIPO[valor].titulo}
                    </button>
                ))}
                <span className="mx-1 h-5 w-px bg-white/15" aria-hidden="true" />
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
                                ? "bg-foreground text-background"
                                : "bg-white/[0.04] text-slate-400 ring-1 ring-white/10 hover:bg-white/[0.07] hover:text-slate-200"
                        }`}
                    >
                        {texto}
                    </button>
                ))}
            </div>

            {error ? (
                <p
                    role="alert"
                    className="mb-4 rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-300"
                >
                    {error}
                </p>
            ) : null}

            {datos ? (
                <>
                    <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                            <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                                Pendiente
                            </p>
                            <p className="mt-1 text-xl font-bold text-foreground">
                                {formatoMoneda(datos.resumen.pendiente)}
                            </p>
                            <p className="text-[11.5px] text-slate-400">
                                {datos.resumen.documentosPendientes} documentos
                            </p>
                        </div>
                        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                            <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                                Cobrado/Pagado
                            </p>
                            <p className="mt-1 text-xl font-bold text-emerald-300">
                                {formatoMoneda(datos.resumen.pagado)}
                            </p>
                        </div>
                        {datos.resumen.vencimientos.map((vencimiento) => (
                            <div
                                key={vencimiento.etiqueta}
                                className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4"
                            >
                                <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                                    {vencimiento.etiqueta}
                                </p>
                                <p className="mt-1 text-lg font-bold text-foreground">
                                    {formatoMoneda(vencimiento.monto)}
                                </p>
                                <p className="text-[11.5px] text-slate-400">
                                    {vencimiento.cantidad} docs
                                </p>
                            </div>
                        ))}
                    </div>

                    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.02]">
                        <div
                            className="hidden overflow-x-auto sm:block"
                            role="region"
                            aria-label="Tabla de cartera; desplazamiento horizontal"
                            tabIndex={0}
                        >
                            <table className="w-full min-w-[760px] text-sm">
                            <thead>
                                <tr className="border-b border-white/[0.08] bg-white/[0.025] text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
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
                                            className="border-b border-white/[0.05] last:border-0"
                                        >
                                            <td className="px-4 py-3 font-mono text-xs text-slate-400">
                                                {item.numero}
                                            </td>
                                            <td className="px-4 py-3 font-medium text-foreground">
                                                {item.contraparteNombre}
                                            </td>
                                            <td className="px-4 py-3 text-slate-400">
                                                {formatoFecha(item.fecha)}
                                            </td>
                                            <td className="px-4 py-3 text-right tabular-nums text-slate-300">
                                                {formatoMoneda(item.total)}
                                            </td>
                                            <td className="px-4 py-3 text-right tabular-nums text-emerald-300">
                                                {formatoMoneda(item.pagado)}
                                            </td>
                                            <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                                                {formatoMoneda(item.saldo)}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${CLASES_TRAMO[item.tramo] ?? "bg-white/[0.06] text-slate-400"}`}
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
                                                            ? "bg-amber-500/10 text-amber-300"
                                                            : "bg-emerald-500/10 text-emerald-300"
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

                        {cargando ? (
                            <p className="px-5 py-10 text-center text-sm text-slate-400 sm:hidden">
                                Cargando…
                            </p>
                        ) : datos.items.length === 0 ? (
                            <p className="px-5 py-10 text-center text-sm text-slate-400 sm:hidden">
                                No hay documentos para mostrar.
                            </p>
                        ) : (
                            <ul className="space-y-3 p-4 sm:hidden">
                                {datos.items.map((item) => (
                                    <TarjetaListado
                                        key={item.documentoId}
                                        titulo={item.numero}
                                        subtitulo={item.contraparteNombre}
                                        insignia={
                                            <span
                                                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${CLASES_TRAMO[item.tramo] ?? "bg-white/[0.06] text-slate-400"}`}
                                            >
                                                {ETIQUETAS_TRAMO[item.tramo] ??
                                                    item.tramo}{" "}
                                                · {item.dias}d
                                            </span>
                                        }
                                    >
                                        <FilaDato etiqueta="Fecha">
                                            {formatoFecha(item.fecha)}
                                        </FilaDato>
                                        <FilaDato etiqueta="Total" numerico>
                                            {formatoMoneda(item.total)}
                                        </FilaDato>
                                        <FilaDato etiqueta="Pagado" numerico>
                                            <span className="text-emerald-300">
                                                {formatoMoneda(item.pagado)}
                                            </span>
                                        </FilaDato>
                                        <FilaDato etiqueta="Saldo" numerico>
                                            <span className="font-semibold text-foreground">
                                                {formatoMoneda(item.saldo)}
                                            </span>
                                        </FilaDato>
                                        <FilaDato etiqueta="Estado">
                                            <span
                                                className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                                    item.estado === "PENDIENTE"
                                                        ? "bg-amber-500/10 text-amber-300"
                                                        : "bg-emerald-500/10 text-emerald-300"
                                                }`}
                                            >
                                                {item.estado === "PENDIENTE"
                                                    ? "Pendiente"
                                                    : "Pagada"}
                                            </span>
                                        </FilaDato>
                                    </TarjetaListado>
                                ))}
                            </ul>
                        )}
                    </div>

                    {totalPaginas > 1 ? (
                        <div className="mt-4 flex items-center justify-between gap-2 text-sm text-slate-400">
                            <span>
                                {datos.total} documentos · página {datos.pagina} de{" "}
                                {totalPaginas}
                            </span>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    disabled={pagina <= 1}
                                    onClick={() => setPagina((p) => p - 1)}
                                    className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.07] disabled:opacity-40"
                                >
                                    Anterior
                                </button>
                                <button
                                    type="button"
                                    disabled={pagina >= totalPaginas}
                                    onClick={() => setPagina((p) => p + 1)}
                                    className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.07] disabled:opacity-40"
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
