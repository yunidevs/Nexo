"use client";

import { useCallback, useEffect, useState } from "react";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";
import {
    FilaDato,
    TarjetaListado,
} from "@/app/components/tarjeta-listado";
import {
    apiIa,
    claseBotonSecundario,
    Esqueleto,
    EtiquetaEstado,
    formatoFecha,
    MensajeError,
    NavegacionIa,
    Tarjeta,
    type EjecucionIa,
    type OportunidadIa,
    type TransferenciaIa,
} from "../ia-comun";

type Pestana = "ejecuciones" | "transferencias" | "oportunidades";

interface RespuestaPaginada<T> {
    datos: T[];
    paginacion: { pagina: number; limite: number; total: number; totalPaginas: number };
}

const PESTANAS: Array<{ valor: Pestana; etiqueta: string }> = [
    { valor: "ejecuciones", etiqueta: "Ejecuciones de herramientas" },
    { valor: "transferencias", etiqueta: "Transferencias a operadores" },
    { valor: "oportunidades", etiqueta: "Oportunidades comerciales" },
];

export default function PaginaRegistros() {
    const [pestana, setPestana] = useState<Pestana>("ejecuciones");
    const [filtroEstado, setFiltroEstado] = useState("");
    const [pagina, setPagina] = useState(1);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [ejecuciones, setEjecuciones] = useState<EjecucionIa[]>([]);
    const [transferencias, setTransferencias] = useState<TransferenciaIa[]>([]);
    const [oportunidades, setOportunidades] = useState<OportunidadIa[]>([]);
    const [paginacion, setPaginacion] = useState({ pagina: 1, totalPaginas: 1 });

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            if (pestana === "ejecuciones") {
                const params = new URLSearchParams({
                    pagina: String(pagina),
                    limite: "25",
                });
                if (filtroEstado) params.set("estado", filtroEstado);
                const datos = (await apiIa(
                    `/registros?${params.toString()}`,
                )) as RespuestaPaginada<EjecucionIa>;
                setEjecuciones(datos.datos);
                setPaginacion(datos.paginacion);
            } else if (pestana === "transferencias") {
                const params = new URLSearchParams();
                if (filtroEstado) params.set("estado", filtroEstado);
                const datos = await apiIa(
                    `/transferencias?${params.toString()}`,
                );
                setTransferencias(Array.isArray(datos) ? (datos as TransferenciaIa[]) : []);
            } else {
                const params = new URLSearchParams();
                if (filtroEstado) params.set("estado", filtroEstado);
                const datos = await apiIa(
                    `/oportunidades?${params.toString()}`,
                );
                setOportunidades(Array.isArray(datos) ? (datos as OportunidadIa[]) : []);
            }
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudieron cargar los registros.",
            );
        } finally {
            setCargando(false);
        }
    }, [pestana, filtroEstado, pagina]);

    useEffect(() => {
        queueMicrotask(() => void cargar());
    }, [cargar]);

    async function actualizarOportunidad(id: string, estado: string) {
        setError("");
        try {
            await apiIa(`/oportunidades/${id}`, "PATCH", { estado });
            await cargar();
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo actualizar la oportunidad.",
            );
        }
    }

    const opcionesEstado =
        pestana === "ejecuciones"
            ? ["EXITOSA", "FALLIDA", "RECHAZADA"]
            : pestana === "transferencias"
              ? ["PENDIENTE", "ATENDIDA", "CANCELADA"]
              : ["ABIERTA", "RECORDADA", "CONVERTIDA", "DESCARTADA"];

    return (
        <div className="mx-auto w-full max-w-6xl">
            <section className="pt-2">
                <EncabezadoPagina
                    kicker="Nexo AI Automation"
                    titulo="Registros y actividad"
                    descripcion="Auditoría de herramientas ejecutadas, transferencias a operadores y oportunidades comerciales."
                />
                <div className="mt-4">
                    <NavegacionIa />
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2">
                    {PESTANAS.map((opcion) => (
                        <button
                            key={opcion.valor}
                            type="button"
                            onClick={() => {
                                setPestana(opcion.valor);
                                setPagina(1);
                                setFiltroEstado("");
                            }}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                                pestana === opcion.valor
                                    ? "bg-indigo-500/15 text-indigo-200 ring-1 ring-inset ring-indigo-400/30"
                                    : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                            }`}
                        >
                            {opcion.etiqueta}
                        </button>
                    ))}
                    <select
                        value={filtroEstado}
                        onChange={(evento) => {
                            setFiltroEstado(evento.target.value);
                            setPagina(1);
                        }}
                        className="ml-auto h-9 rounded-lg border border-white/10 bg-background px-3 text-xs text-foreground outline-none focus:border-indigo-400/70"
                    >
                        <option value="">Todos los estados</option>
                        {opcionesEstado.map((estado) => (
                            <option key={estado} value={estado}>
                                {estado.replaceAll("_", " ")}
                            </option>
                        ))}
                    </select>
                </div>

                <MensajeError texto={error} />

                <Tarjeta className="mt-5 p-0">
                    {cargando ? (
                        <div className="p-5">
                            <Esqueleto lineas={6} />
                        </div>
                    ) : pestana === "ejecuciones" ? (
                        ejecuciones.length === 0 ? (
                            <p className="p-8 text-center text-sm text-slate-500">
                                No hay ejecuciones registradas.
                            </p>
                        ) : (
                            <>
                            <div className="hidden overflow-x-auto sm:block">
                                <table className="w-full min-w-[620px] text-sm">
                                    <thead>
                                        <tr className="border-b border-white/[0.08] text-left text-xs uppercase tracking-wide text-slate-500">
                                            <th className="px-4 py-3 font-medium">
                                                Fecha
                                            </th>
                                            <th className="px-4 py-3 font-medium">
                                                Herramienta
                                            </th>
                                            <th className="px-4 py-3 font-medium">
                                                Conversación
                                            </th>
                                            <th className="px-4 py-3 font-medium">
                                                Estado
                                            </th>
                                            <th className="px-4 py-3 text-right font-medium">
                                                Duración
                                            </th>
                                            <th className="px-4 py-3 font-medium">
                                                Error
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/[0.05]">
                                        {ejecuciones.map((ejecucion) => (
                                            <tr key={ejecucion.id}>
                                                <td className="whitespace-nowrap px-4 py-3 text-slate-400">
                                                    {formatoFecha(
                                                        ejecucion.creadaEn,
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 font-mono text-xs text-slate-300">
                                                    {ejecucion.herramienta}
                                                </td>
                                                <td className="px-4 py-3 text-slate-400">
                                                    {ejecucion.conversacion
                                                        ?.telefono ?? "—"}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <EtiquetaEstado
                                                        estado={ejecucion.estado}
                                                    />
                                                </td>
                                                <td className="px-4 py-3 text-right text-slate-400">
                                                    {ejecucion.duracionMs !==
                                                    null
                                                        ? `${ejecucion.duracionMs} ms`
                                                        : "—"}
                                                </td>
                                                <td className="max-w-[220px] truncate px-4 py-3 text-xs text-rose-300/80">
                                                    {ejecucion.error ?? "—"}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <ul className="space-y-3 p-4 sm:hidden">
                                {ejecuciones.map((ejecucion) => (
                                    <TarjetaListado
                                        key={ejecucion.id}
                                        titulo={
                                            <span className="font-mono text-[13px]">
                                                {ejecucion.herramienta}
                                            </span>
                                        }
                                        subtitulo={formatoFecha(
                                            ejecucion.creadaEn,
                                        )}
                                        insignia={
                                            <EtiquetaEstado
                                                estado={ejecucion.estado}
                                            />
                                        }
                                    >
                                        <FilaDato etiqueta="Conversación">
                                            {ejecucion.conversacion
                                                ?.telefono ?? "—"}
                                        </FilaDato>
                                        <FilaDato
                                            etiqueta="Duración"
                                            numerico
                                        >
                                            {ejecucion.duracionMs !== null
                                                ? `${ejecucion.duracionMs} ms`
                                                : "—"}
                                        </FilaDato>
                                        {ejecucion.error ? (
                                            <FilaDato etiqueta="Error">
                                                <span className="text-rose-300/80">
                                                    {ejecucion.error}
                                                </span>
                                            </FilaDato>
                                        ) : null}
                                    </TarjetaListado>
                                ))}
                            </ul>
                            </>
                        )
                    ) : pestana === "transferencias" ? (
                        transferencias.length === 0 ? (
                            <p className="p-8 text-center text-sm text-slate-500">
                                No hay transferencias a operadores.
                            </p>
                        ) : (
                            <ul className="divide-y divide-white/[0.06]">
                                {transferencias.map((transferencia) => (
                                    <li
                                        key={transferencia.id}
                                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                                    >
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <p className="text-sm font-medium text-foreground">
                                                    {transferencia.conversacion
                                                        ?.cliente
                                                        ? `${transferencia.conversacion.cliente.nombre} ${transferencia.conversacion.cliente.apellido ?? ""}`.trim()
                                                        : transferencia
                                                              .conversacion
                                                              ?.telefono ??
                                                          "Conversación"}
                                                </p>
                                                <EtiquetaEstado
                                                    estado={transferencia.estado}
                                                />
                                            </div>
                                            <p className="mt-1 text-xs text-slate-500">
                                                {transferencia.motivo} ·{" "}
                                                {formatoFecha(
                                                    transferencia.creadaEn,
                                                )}
                                                {transferencia.operador
                                                    ? ` · ${transferencia.operador.nombre}`
                                                    : ""}
                                            </p>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )
                    ) : oportunidades.length === 0 ? (
                        <p className="p-8 text-center text-sm text-slate-500">
                            No hay oportunidades comerciales registradas.
                        </p>
                    ) : (
                        <ul className="divide-y divide-white/[0.06]">
                            {oportunidades.map((oportunidad) => (
                                <li
                                    key={oportunidad.id}
                                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                                >
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <p className="text-sm font-medium text-foreground">
                                                {oportunidad.cliente
                                                    ? `${oportunidad.cliente.nombre} ${oportunidad.cliente.apellido ?? ""}`.trim()
                                                    : oportunidad.telefono}
                                            </p>
                                            <EtiquetaEstado
                                                estado={oportunidad.estado}
                                            />
                                        </div>
                                        <p className="mt-1 text-xs text-slate-500">
                                            {oportunidad.motivo} ·{" "}
                                            {oportunidad.recordatoriosEnviados}{" "}
                                            recordatorio(s) ·{" "}
                                            {formatoFecha(
                                                oportunidad.ultimaActividadEn,
                                            )}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {oportunidad.estado === "ABIERTA" && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        void actualizarOportunidad(
                                                            oportunidad.id,
                                                            "CONVERTIDA",
                                                        )
                                                    }
                                                    className={claseBotonSecundario}
                                                >
                                                    Convertida
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        void actualizarOportunidad(
                                                            oportunidad.id,
                                                            "DESCARTADA",
                                                        )
                                                    }
                                                    className={claseBotonSecundario}
                                                >
                                                    Descartar
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Tarjeta>

                {pestana === "ejecuciones" && paginacion.totalPaginas > 1 && (
                    <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
                        <button
                            type="button"
                            disabled={pagina <= 1}
                            onClick={() => setPagina((p) => Math.max(1, p - 1))}
                            className="disabled:opacity-40"
                        >
                            ← Anterior
                        </button>
                        <span>
                            Página {pagina} de {paginacion.totalPaginas}
                        </span>
                        <button
                            type="button"
                            disabled={pagina >= paginacion.totalPaginas}
                            onClick={() =>
                                setPagina((p) =>
                                    Math.min(paginacion.totalPaginas, p + 1),
                                )
                            }
                            className="disabled:opacity-40"
                        >
                            Siguiente →
                        </button>
                    </div>
                )}
            </section>
        </div>
    );
}
