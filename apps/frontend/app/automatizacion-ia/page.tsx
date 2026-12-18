"use client";

import {
    Bot,
    CircleAlert,
    Handshake,
    MessageSquare,
    ShoppingBag,
    TrendingUp,
    UserRound,
    Zap,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";
import {
    apiIa,
    Esqueleto,
    MensajeError,
    NavegacionIa,
    Tarjeta,
    type EstadisticasIa,
} from "./ia-comun";

const PERIODOS = [
    { valor: "dia", etiqueta: "Hoy" },
    { valor: "semana", etiqueta: "Últimos 7 días" },
    { valor: "mes", etiqueta: "Últimos 30 días" },
] as const;

function esEstadisticas(valor: unknown): valor is EstadisticasIa {
    return (
        typeof valor === "object" &&
        valor !== null &&
        "conversaciones" in valor &&
        "pedidosGenerados" in valor
    );
}

function TarjetaMetrica({
    icono: Icono,
    etiqueta,
    valor,
    detalle,
}: {
    icono: typeof Bot;
    etiqueta: string;
    valor: number | string;
    detalle?: string;
}) {
    return (
        <Tarjeta className="p-4">
            <div className="flex items-center gap-2 text-slate-400">
                <Icono className="size-4 text-indigo-300" />
                <span className="text-xs font-medium uppercase tracking-wide">
                    {etiqueta}
                </span>
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {valor}
            </p>
            {detalle ? (
                <p className="mt-1 text-xs text-slate-500">{detalle}</p>
            ) : null}
        </Tarjeta>
    );
}

export default function PaginaAutomatizacionIa() {
    const [periodo, setPeriodo] = useState<"dia" | "semana" | "mes">("semana");
    const [estadisticas, setEstadisticas] = useState<EstadisticasIa | null>(
        null,
    );
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const datos = await apiIa(`/estadisticas?periodo=${periodo}`);
            if (!esEstadisticas(datos)) {
                throw new Error("La API devolvió estadísticas no válidas.");
            }
            setEstadisticas(datos);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudieron cargar las estadísticas.",
            );
        } finally {
            setCargando(false);
        }
    }, [periodo]);

    useEffect(() => {
        queueMicrotask(() => void cargar());
    }, [cargar]);

    const conversión =
        estadisticas && estadisticas.conversaciones > 0
            ? Math.round(
                  (estadisticas.pedidosGenerados /
                      estadisticas.conversaciones) *
                      100,
              )
            : 0;

    return (
        <div className="mx-auto w-full max-w-6xl">
            <section className="pt-2">
                <EncabezadoPagina
                    kicker="Nexo AI Automation"
                    titulo="Automatización inteligente"
                    descripcion="Asistente comercial por WhatsApp, pedidos automáticos y reglas de seguimiento."
                />
                <div className="mt-4">
                    <NavegacionIa />
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2">
                    {PERIODOS.map((opcion) => (
                        <button
                            key={opcion.valor}
                            type="button"
                            onClick={() =>
                                setPeriodo(
                                    opcion.valor as "dia" | "semana" | "mes",
                                )
                            }
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                                periodo === opcion.valor
                                    ? "bg-indigo-500/15 text-indigo-200 ring-1 ring-inset ring-indigo-400/30"
                                    : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                            }`}
                        >
                            {opcion.etiqueta}
                        </button>
                    ))}
                </div>

                <MensajeError texto={error} />

                {cargando ? (
                    <div className="mt-6">
                        <Esqueleto lineas={6} />
                    </div>
                ) : estadisticas ? (
                    <>
                        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                            <TarjetaMetrica
                                icono={MessageSquare}
                                etiqueta="Conversaciones"
                                valor={estadisticas.conversaciones}
                                detalle={`${estadisticas.mensajesEntrantes} mensajes recibidos`}
                            />
                            <TarjetaMetrica
                                icono={ShoppingBag}
                                etiqueta="Pedidos por IA"
                                valor={estadisticas.pedidosGenerados}
                                detalle={`${conversión}% de las conversaciones`}
                            />
                            <TarjetaMetrica
                                icono={TrendingUp}
                                etiqueta="Ventas originadas"
                                valor={estadisticas.pedidosGenerados}
                                detalle="Pedidos creados desde WhatsApp"
                            />
                            <TarjetaMetrica
                                icono={UserRound}
                                etiqueta="Clientes atendidos"
                                valor={estadisticas.conversaciones}
                                detalle="Hilos con actividad en el periodo"
                            />
                        </div>

                        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                            <TarjetaMetrica
                                icono={Zap}
                                etiqueta="Automatizaciones"
                                valor={estadisticas.ejecucionesHerramientas}
                                detalle="Ejecuciones de herramientas IA"
                            />
                            <TarjetaMetrica
                                icono={Handshake}
                                etiqueta="Oportunidades"
                                valor={estadisticas.oportunidades}
                                detalle="Ventas potenciales detectadas"
                            />
                            <TarjetaMetrica
                                icono={Bot}
                                etiqueta="Transferencias"
                                valor={estadisticas.transferenciasHumanas}
                                detalle="Casos derivados a operadores"
                            />
                            <TarjetaMetrica
                                icono={CircleAlert}
                                etiqueta="Errores"
                                valor={estadisticas.erroresProcesamiento}
                                detalle="Mensajes con fallo de procesamiento"
                            />
                        </div>

                        <div className="mt-4 grid gap-4 lg:grid-cols-2">
                            <Tarjeta>
                                <h2 className="text-sm font-semibold text-foreground">
                                    Productos más solicitados
                                </h2>
                                {estadisticas.productosMasPedidos.length ===
                                0 ? (
                                    <p className="mt-3 text-sm text-slate-500">
                                        Todavía no hay pedidos generados por la
                                        IA en este periodo.
                                    </p>
                                ) : (
                                    <ul className="mt-3 divide-y divide-white/[0.06]">
                                        {estadisticas.productosMasPedidos.map(
                                            (producto) => (
                                                <li
                                                    key={producto.nombre}
                                                    className="flex items-center justify-between py-2 text-sm"
                                                >
                                                    <span className="truncate text-slate-300">
                                                        {producto.nombre}
                                                    </span>
                                                    <span className="ml-3 shrink-0 font-medium text-foreground">
                                                        {producto.cantidad}
                                                    </span>
                                                </li>
                                            ),
                                        )}
                                    </ul>
                                )}
                            </Tarjeta>

                            <Tarjeta>
                                <h2 className="text-sm font-semibold text-foreground">
                                    Consumo del proveedor de IA
                                </h2>
                                <dl className="mt-3 grid grid-cols-1 gap-3 text-center min-[420px]:grid-cols-3">
                                    <div className="rounded-xl bg-white/[0.03] p-3">
                                        <dt className="text-[11px] uppercase tracking-wide text-slate-500">
                                            Solicitudes
                                        </dt>
                                        <dd className="mt-1 text-lg font-semibold text-foreground">
                                            {estadisticas.consumo.solicitudes}
                                        </dd>
                                    </div>
                                    <div className="rounded-xl bg-white/[0.03] p-3">
                                        <dt className="text-[11px] uppercase tracking-wide text-slate-500">
                                            Tokens entrada
                                        </dt>
                                        <dd className="mt-1 text-lg font-semibold text-foreground">
                                            {estadisticas.consumo.tokensEntrada.toLocaleString()}
                                        </dd>
                                    </div>
                                    <div className="rounded-xl bg-white/[0.03] p-3">
                                        <dt className="text-[11px] uppercase tracking-wide text-slate-500">
                                            Tokens salida
                                        </dt>
                                        <dd className="mt-1 text-lg font-semibold text-foreground">
                                            {estadisticas.consumo.tokensSalida.toLocaleString()}
                                        </dd>
                                    </div>
                                </dl>
                                <p className="mt-3 text-xs text-slate-500">
                                    Consulta el detalle por proveedor en
                                    Configuración IA.
                                </p>
                            </Tarjeta>
                        </div>
                    </>
                ) : null}
            </section>
        </div>
    );
}
