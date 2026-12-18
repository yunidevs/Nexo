"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/app/lib/api";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";
import {
    FilaDato,
    TarjetaListado,
} from "@/app/components/tarjeta-listado";

type Pestana = "balance" | "resultados" | "asientos" | "cuentas";

interface SaldoCuenta {
    cuentaId: string;
    codigo: string;
    nombre: string;
    tipo: string;
    debe: string;
    haber: string;
    saldo: string;
}

interface Balance {
    activos: string;
    pasivos: string;
    patrimonio: string;
    resultadoEjercicio: string;
    diferencia: string;
    cuentas: SaldoCuenta[];
}

interface Resultados {
    ingresos: string;
    gastos: string;
    resultado: string;
    desde: string;
    hasta: string;
}

interface Asiento {
    id: string;
    fecha: string;
    descripcion: string;
    lineas: Array<{
        cuentaCodigo: string;
        cuentaNombre: string;
        debe: string;
        haber: string;
        descripcion: string | null;
    }>;
}

interface Cuenta {
    id: string;
    codigo: string;
    nombre: string;
    tipo: string;
    esSistema: boolean;
    activa: boolean;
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

const ETIQUETAS_TIPO: Record<string, string> = {
    ACTIVO: "Activo",
    PASIVO: "Pasivo",
    PATRIMONIO: "Patrimonio",
    INGRESO: "Ingreso",
    GASTO: "Gasto",
};

export default function PaginaContabilidad() {
    const [pestana, setPestana] = useState<Pestana>("balance");
    const [hasta, setHasta] = useState("");
    const [desde, setDesde] = useState("");
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [balance, setBalance] = useState<Balance | null>(null);
    const [resultados, setResultados] = useState<Resultados | null>(null);
    const [asientos, setAsientos] = useState<Asiento[]>([]);
    const [paginaAsientos, setPaginaAsientos] = useState(1);
    const [totalPaginas, setTotalPaginas] = useState(1);
    const [cuentas, setCuentas] = useState<Cuenta[]>([]);

    const cargar = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            const params = new URLSearchParams();
            if (hasta) params.set("hasta", hasta);
            if (desde) params.set("desde", desde);
            const qs = params.toString();

            if (pestana === "balance") {
                const datos = (await apiRequest(
                    `/contabilidad/balance${qs ? `?${qs}` : ""}`,
                )) as { datos: Balance };
                setBalance(datos.datos);
            } else if (pestana === "resultados") {
                const datos = (await apiRequest(
                    `/contabilidad/resultados${qs ? `?${qs}` : ""}`,
                )) as { datos: Resultados };
                setResultados(datos.datos);
            } else if (pestana === "asientos") {
                params.set("pagina", String(paginaAsientos));
                params.set("limite", "20");
                const datos = (await apiRequest(
                    `/contabilidad/asientos?${params.toString()}`,
                )) as {
                    datos: { datos: Asiento[]; paginacion: { totalPaginas: number } };
                };
                setAsientos(datos.datos.datos);
                setTotalPaginas(datos.datos.paginacion.totalPaginas);
            } else {
                const datos = (await apiRequest("/contabilidad/cuentas")) as {
                    datos: Cuenta[];
                };
                setCuentas(datos.datos);
            }
        } catch {
            setError("No se pudieron cargar los datos contables.");
        } finally {
            setCargando(false);
        }
    }, [pestana, hasta, desde, paginaAsientos]);

    useEffect(() => {
        const tarea = window.setTimeout(() => void cargar(), 0);
        return () => window.clearTimeout(tarea);
    }, [cargar]);

    const pestanas: Array<{ id: Pestana; nombre: string }> = [
        { id: "balance", nombre: "Balance general" },
        { id: "resultados", nombre: "Estado de resultados" },
        { id: "asientos", nombre: "Asientos" },
        { id: "cuentas", nombre: "Plan de cuentas" },
    ];

    return (
        <div className="mx-auto w-full max-w-6xl">
            <EncabezadoPagina
                kicker="Finanzas"
                titulo="Contabilidad"
                descripcion="Partida doble generada automáticamente desde ventas, compras y pagos."
            />

            <div className="mt-4 flex flex-wrap items-center gap-2">
                {pestanas.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                            setPestana(item.id);
                            setPaginaAsientos(1);
                        }}
                        className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition max-lg:min-h-10 ${
                            pestana === item.id
                                ? "bg-foreground text-background"
                                : "bg-white/[0.04] text-slate-300 ring-1 ring-white/10 hover:bg-white/[0.07]"
                        }`}
                    >
                        {item.nombre}
                    </button>
                ))}
                {pestana !== "cuentas" && (
                    <div className="ml-auto flex items-center gap-2 text-[12px] text-slate-400">
                        {pestana === "resultados" && (
                            <input
                                type="date"
                                value={desde}
                                onChange={(e) => setDesde(e.target.value)}
                                className="h-9 rounded-lg border border-white/10 bg-surface px-2 text-xs text-slate-200 outline-none focus:border-indigo-400/50"
                                aria-label="Desde"
                            />
                        )}
                        <input
                            type="date"
                            value={hasta}
                            onChange={(e) => setHasta(e.target.value)}
                            className="h-9 rounded-lg border border-white/10 bg-surface px-2 text-xs text-slate-200 outline-none focus:border-indigo-400/50"
                            aria-label="Hasta"
                        />
                    </div>
                )}
            </div>

            {error && (
                <p className="mt-4 rounded-lg border border-rose-500/20 bg-rose-500/[0.06] px-3 py-2 text-[13px] text-rose-300">
                    {error}
                </p>
            )}
            {cargando && (
                <p className="mt-6 text-[13px] text-slate-500">Cargando…</p>
            )}

            {!cargando && !error && pestana === "balance" && balance && (
                <div className="mt-5 space-y-5">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {[
                            ["Activos", balance.activos],
                            ["Pasivos", balance.pasivos],
                            ["Patrimonio", balance.patrimonio],
                            ["Resultado del ejercicio", balance.resultadoEjercicio],
                        ].map(([label, valor]) => (
                            <div
                                key={label as string}
                                className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4"
                            >
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                    {label}
                                </p>
                                <p className="mt-1 text-lg font-semibold text-foreground">
                                    {formatoMoneda(valor as string)}
                                </p>
                            </div>
                        ))}
                    </div>
                    {Number(balance.diferencia) !== 0 && (
                        <p className="rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-[13px] text-amber-300">
                            El balance no cuadra: diferencia de{" "}
                            {formatoMoneda(balance.diferencia)}.
                        </p>
                    )}
                    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.02]">
                        <div
                            className="hidden overflow-x-auto sm:block"
                            role="region"
                            aria-label="Tabla de balance general; desplazamiento horizontal"
                            tabIndex={0}
                        >
                        <table className="w-full min-w-[640px] text-[13px]">
                            <thead>
                                <tr className="border-b border-white/[0.08] bg-white/[0.025] text-left text-[11px] uppercase tracking-wide text-slate-500">
                                    <th className="px-4 py-2.5">Código</th>
                                    <th className="px-4 py-2.5">Cuenta</th>
                                    <th className="px-4 py-2.5">Tipo</th>
                                    <th className="px-4 py-2.5 text-right">Debe</th>
                                    <th className="px-4 py-2.5 text-right">Haber</th>
                                    <th className="px-4 py-2.5 text-right">Saldo</th>
                                </tr>
                            </thead>
                            <tbody>
                                {balance.cuentas.map((cuenta) => (
                                    <tr
                                        key={cuenta.cuentaId}
                                        className="border-b border-white/[0.05] last:border-0"
                                    >
                                        <td className="px-4 py-2 font-mono text-[12px] text-slate-400">
                                            {cuenta.codigo}
                                        </td>
                                        <td className="px-4 py-2 text-slate-200">{cuenta.nombre}</td>
                                        <td className="px-4 py-2 text-slate-400">
                                            {ETIQUETAS_TIPO[cuenta.tipo] ?? cuenta.tipo}
                                        </td>
                                        <td className="px-4 py-2 text-right text-slate-300">
                                            {formatoMoneda(cuenta.debe)}
                                        </td>
                                        <td className="px-4 py-2 text-right text-slate-300">
                                            {formatoMoneda(cuenta.haber)}
                                        </td>
                                        <td className="px-4 py-2 text-right font-medium text-foreground">
                                            {formatoMoneda(cuenta.saldo)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        </div>

                        {balance.cuentas.length === 0 ? (
                            <p className="px-5 py-10 text-center text-sm text-slate-400 sm:hidden">
                                Sin cuentas para mostrar.
                            </p>
                        ) : (
                            <ul className="space-y-3 p-4 sm:hidden">
                                {balance.cuentas.map((cuenta) => (
                                    <TarjetaListado
                                        key={cuenta.cuentaId}
                                        titulo={cuenta.nombre}
                                        subtitulo={`${cuenta.codigo} · ${ETIQUETAS_TIPO[cuenta.tipo] ?? cuenta.tipo}`}
                                    >
                                        <FilaDato etiqueta="Debe" numerico>
                                            {formatoMoneda(cuenta.debe)}
                                        </FilaDato>
                                        <FilaDato etiqueta="Haber" numerico>
                                            {formatoMoneda(cuenta.haber)}
                                        </FilaDato>
                                        <FilaDato etiqueta="Saldo" numerico>
                                            <span className="font-semibold text-foreground">
                                                {formatoMoneda(cuenta.saldo)}
                                            </span>
                                        </FilaDato>
                                    </TarjetaListado>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            )}

            {!cargando && !error && pestana === "resultados" && resultados && (
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    {[
                        ["Ingresos", resultados.ingresos],
                        ["Gastos", resultados.gastos],
                        ["Resultado", resultados.resultado],
                    ].map(([label, valor]) => (
                        <div
                            key={label as string}
                            className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4"
                        >
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                {label}
                            </p>
                            <p className="mt-1 text-lg font-semibold text-foreground">
                                {formatoMoneda(valor as string)}
                            </p>
                        </div>
                    ))}
                </div>
            )}

            {!cargando && !error && pestana === "asientos" && (
                <div className="mt-5 space-y-3">
                    {asientos.length === 0 && (
                        <p className="text-[13px] text-slate-400">
                            No hay asientos en el período seleccionado.
                        </p>
                    )}
                    {asientos.map((asiento) => (
                        <details
                            key={asiento.id}
                            className="rounded-xl border border-white/[0.08] bg-white/[0.02]"
                        >
                            <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-[13px]">
                                <span className="font-medium text-slate-200">
                                    {asiento.descripcion}
                                </span>
                                <span className="shrink-0 text-slate-400">
                                    {formatoFecha(asiento.fecha)}
                                </span>
                            </summary>
                            <table className="w-full border-t border-white/[0.06] text-[13px]">
                                <tbody>
                                    {asiento.lineas.map((linea, i) => (
                                        <tr
                                            key={i}
                                            className="border-b border-white/[0.04] last:border-0"
                                        >
                                            <td className="px-4 py-2">
                                                <span className="font-mono text-[12px] text-slate-400">
                                                    {linea.cuentaCodigo}
                                                </span>{" "}
                                                <span className="text-slate-300">{linea.cuentaNombre}</span>
                                            </td>
                                            <td className="px-4 py-2 text-right text-slate-300">
                                                {Number(linea.debe) > 0 &&
                                                    formatoMoneda(linea.debe)}
                                            </td>
                                            <td className="px-4 py-2 text-right text-slate-300">
                                                {Number(linea.haber) > 0 &&
                                                    formatoMoneda(linea.haber)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </details>
                    ))}
                    {totalPaginas > 1 && (
                        <div className="flex items-center justify-center gap-2 pt-2 text-[13px]">
                            <button
                                type="button"
                                disabled={paginaAsientos <= 1}
                                onClick={() => setPaginaAsientos((p) => p - 1)}
                                className="rounded-md border border-white/10 bg-white/[0.03] px-3 py-1.5 text-slate-300 hover:bg-white/[0.07] disabled:opacity-40"
                            >
                                Anterior
                            </button>
                            <span className="text-slate-400">
                                {paginaAsientos} / {totalPaginas}
                            </span>
                            <button
                                type="button"
                                disabled={paginaAsientos >= totalPaginas}
                                onClick={() => setPaginaAsientos((p) => p + 1)}
                                className="rounded-md border border-white/10 bg-white/[0.03] px-3 py-1.5 text-slate-300 hover:bg-white/[0.07] disabled:opacity-40"
                            >
                                Siguiente
                            </button>
                        </div>
                    )}
                </div>
            )}

            {!cargando && !error && pestana === "cuentas" && (
                <div className="mt-5 overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.02]">
                    <div
                        className="hidden overflow-x-auto sm:block"
                        role="region"
                        aria-label="Tabla de plan de cuentas; desplazamiento horizontal"
                        tabIndex={0}
                    >
                    <table className="w-full min-w-[560px] text-[13px]">
                        <thead>
                            <tr className="border-b border-white/[0.08] bg-white/[0.025] text-left text-[11px] uppercase tracking-wide text-slate-500">
                                <th className="px-4 py-2.5">Código</th>
                                <th className="px-4 py-2.5">Cuenta</th>
                                <th className="px-4 py-2.5">Tipo</th>
                                <th className="px-4 py-2.5">Estado</th>
                            </tr>
                        </thead>
                        <tbody>
                            {cuentas.map((cuenta) => (
                                <tr
                                    key={cuenta.id}
                                    className="border-b border-white/[0.05] last:border-0"
                                >
                                    <td className="px-4 py-2 font-mono text-[12px] text-slate-400">
                                        {cuenta.codigo}
                                    </td>
                                    <td className="px-4 py-2 text-slate-200">{cuenta.nombre}</td>
                                    <td className="px-4 py-2 text-slate-400">
                                        {ETIQUETAS_TIPO[cuenta.tipo] ?? cuenta.tipo}
                                    </td>
                                    <td className="px-4 py-2 text-slate-400">
                                        {cuenta.activa ? "Activa" : "Inactiva"}
                                        {cuenta.esSistema ? " · sistema" : ""}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        </table>
                    </div>

                    {cuentas.length === 0 ? (
                        <p className="px-5 py-10 text-center text-sm text-slate-400 sm:hidden">
                            Sin cuentas para mostrar.
                        </p>
                    ) : (
                        <ul className="space-y-3 p-4 sm:hidden">
                            {cuentas.map((cuenta) => (
                                <TarjetaListado
                                    key={cuenta.id}
                                    titulo={cuenta.nombre}
                                    subtitulo={`${cuenta.codigo} · ${ETIQUETAS_TIPO[cuenta.tipo] ?? cuenta.tipo}`}
                                    insignia={
                                        <span className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                                            {cuenta.activa ? "Activa" : "Inactiva"}
                                            {cuenta.esSistema ? " · sistema" : ""}
                                        </span>
                                    }
                                />
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </div>
    );
}
