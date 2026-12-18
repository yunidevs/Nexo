"use client";

import { CheckCircle2, Cpu, LoaderCircle, XCircle } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";
import {
    FilaDato,
    TarjetaListado,
} from "@/app/components/tarjeta-listado";
import {
    apiIa,
    Campo,
    claseBotonPrimario,
    claseBotonSecundario,
    claseInput,
    Esqueleto,
    MensajeError,
    MensajeExito,
    NavegacionIa,
    Tarjeta,
    type ConfiguracionIa,
} from "../ia-comun";

const PROVEEDORES = [
    {
        valor: "gemini",
        etiqueta: "Google Gemini",
        descripcion: "Recomendado: gratis generoso, soporta herramientas y visión.",
    },
    {
        valor: "openrouter",
        etiqueta: "OpenRouter",
        descripcion: "Modelos gratuitos variados; útil como respaldo.",
    },
    {
        valor: "ollama",
        etiqueta: "Ollama (local)",
        descripcion: "Sin costo ni límites; requiere un modelo instalado en el servidor.",
    },
];

interface UsoProveedor {
    proveedor: string;
    modelo: string | null;
    tokensEntrada: number;
    tokensSalida: number;
    solicitudes: number;
}

interface UsoResponse {
    desde: string;
    porDia: Array<{
        proveedor: string;
        modelo: string | null;
        tokensEntrada: number;
        tokensSalida: number;
        solicitudes: number;
        fecha: string;
    }>;
    totales: UsoProveedor[];
}

interface PruebaResultado {
    ok: boolean;
    detalle?: string;
}

function esConfiguracion(valor: unknown): valor is ConfiguracionIa {
    return (
        typeof valor === "object" &&
        valor !== null &&
        "proveedorPrincipal" in valor &&
        "maxTokens" in valor
    );
}

export default function PaginaConfiguracionIa() {
    const [config, setConfig] = useState<ConfiguracionIa | null>(null);
    const [uso, setUso] = useState<UsoResponse | null>(null);
    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [probando, setProbando] = useState<string | null>(null);
    const [pruebas, setPruebas] = useState<Record<string, PruebaResultado>>(
        {},
    );
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");

    const [proveedorPrincipal, setProveedorPrincipal] = useState("gemini");
    const [modeloPrincipal, setModeloPrincipal] = useState("");
    const [proveedorFallback, setProveedorFallback] = useState("");
    const [modeloFallback, setModeloFallback] = useState("");
    const [apiKey, setApiKey] = useState("");
    const [temperatura, setTemperatura] = useState("0.3");
    const [maxTokens, setMaxTokens] = useState("1024");
    const [timeoutMs, setTimeoutMs] = useState("30000");
    const [maxIteraciones, setMaxIteraciones] = useState("6");
    const [maxMensajes, setMaxMensajes] = useState("20");

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const [datosConfig, datosUso] = await Promise.all([
                apiIa("/configuracion"),
                apiIa("/proveedores/uso?dias=7"),
            ]);
            if (!esConfiguracion(datosConfig)) {
                throw new Error("La API devolvió datos no válidos.");
            }
            setConfig(datosConfig);
            setProveedorPrincipal(datosConfig.proveedorPrincipal);
            setModeloPrincipal(datosConfig.modeloPrincipal ?? "");
            setProveedorFallback(datosConfig.proveedorFallback ?? "");
            setModeloFallback(datosConfig.modeloFallback ?? "");
            setTemperatura(String(datosConfig.temperatura));
            setMaxTokens(String(datosConfig.maxTokens));
            setTimeoutMs(String(datosConfig.timeoutMs));
            setMaxIteraciones(String(datosConfig.maxIteracionesHerramientas));
            setMaxMensajes(String(datosConfig.maxMensajesContexto));
            if (typeof datosUso === "object" && datosUso !== null) {
                setUso(datosUso as UsoResponse);
            }
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo cargar la configuración de IA.",
            );
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        void cargar();
    }, [cargar]);

    async function guardar(evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        setGuardando(true);
        setError("");
        setMensaje("");
        try {
            const datos = await apiIa("/configuracion", "PATCH", {
                proveedorPrincipal,
                modeloPrincipal: modeloPrincipal || null,
                proveedorFallback: proveedorFallback || null,
                modeloFallback: modeloFallback || null,
                ...(apiKey ? { apiKey } : {}),
                temperatura: Number(temperatura),
                maxTokens: Number(maxTokens),
                timeoutMs: Number(timeoutMs),
                maxIteracionesHerramientas: Number(maxIteraciones),
                maxMensajesContexto: Number(maxMensajes),
            });
            if (esConfiguracion(datos)) setConfig(datos);
            setApiKey("");
            setMensaje("La configuración del proveedor se guardó.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo guardar la configuración.",
            );
        } finally {
            setGuardando(false);
        }
    }

    async function probar(proveedor: string) {
        setProbando(proveedor);
        setError("");
        setMensaje("");
        try {
            const datos = (await apiIa(
                `/proveedores/${proveedor}/probar`,
                "POST",
            )) as PruebaResultado;
            setPruebas((actual) => ({ ...actual, [proveedor]: datos }));
            if (datos.ok) {
                setMensaje(`El proveedor ${proveedor} responde correctamente.`);
            }
        } catch (err) {
            setPruebas((actual) => ({
                ...actual,
                [proveedor]: {
                    ok: false,
                    detalle:
                        err instanceof Error
                            ? err.message
                            : "La prueba falló.",
                },
            }));
        } finally {
            setProbando(null);
        }
    }

    const nombreProveedor = (valor: string) =>
        PROVEEDORES.find((p) => p.valor === valor)?.etiqueta ?? valor;

    return (
        <div className="mx-auto w-full max-w-4xl">
            <section className="pt-2">
                <EncabezadoPagina
                    kicker="Nexo AI Automation"
                    titulo="Configuración de IA"
                    descripcion="Proveedor de inteligencia artificial, credenciales, límites y consumo."
                />
                <div className="mt-4">
                    <NavegacionIa />
                </div>

                {cargando ? (
                    <div className="mt-6">
                        <Esqueleto />
                    </div>
                ) : (
                    <form
                        id="form-config-ia"
                        onSubmit={(evento) => void guardar(evento)}
                        className="mt-6 space-y-5"
                    >
                        <Tarjeta>
                            <div className="flex items-center gap-3">
                                <span className="flex size-11 items-center justify-center rounded-xl bg-violet-400/10 text-violet-300">
                                    <Cpu className="size-5" />
                                </span>
                                <div>
                                    <h2 className="font-semibold text-foreground">
                                        Proveedor de inteligencia artificial
                                    </h2>
                                    <p className="mt-1 text-xs text-slate-500">
                                        El asistente intenta primero el
                                        proveedor principal y, si falla, el de
                                        respaldo.
                                    </p>
                                </div>
                            </div>

                            <div className="mt-5 grid gap-4 sm:grid-cols-2">
                                <Campo
                                    etiqueta="Proveedor principal"
                                    ayuda={
                                        PROVEEDORES.find(
                                            (p) => p.valor === proveedorPrincipal,
                                        )?.descripcion
                                    }
                                >
                                    <select
                                        value={proveedorPrincipal}
                                        onChange={(evento) =>
                                            setProveedorPrincipal(
                                                evento.target.value,
                                            )
                                        }
                                        className={claseInput}
                                    >
                                        {PROVEEDORES.map((p) => (
                                            <option
                                                key={p.valor}
                                                value={p.valor}
                                            >
                                                {p.etiqueta}
                                            </option>
                                        ))}
                                    </select>
                                </Campo>
                                <Campo
                                    etiqueta="Modelo principal"
                                    ayuda="Déjalo vacío para usar el modelo recomendado del proveedor."
                                >
                                    <input
                                        value={modeloPrincipal}
                                        onChange={(evento) =>
                                            setModeloPrincipal(
                                                evento.target.value,
                                            )
                                        }
                                        maxLength={120}
                                        placeholder="gemini-3.1-flash-lite"
                                        className={`${claseInput} font-mono text-xs`}
                                    />
                                </Campo>
                                <Campo
                                    etiqueta="Proveedor de respaldo"
                                    ayuda="Se usa si el principal falla o agota su cuota."
                                >
                                    <select
                                        value={proveedorFallback}
                                        onChange={(evento) =>
                                            setProveedorFallback(
                                                evento.target.value,
                                            )
                                        }
                                        className={claseInput}
                                    >
                                        <option value="">Ninguno</option>
                                        {PROVEEDORES.filter(
                                            (p) =>
                                                p.valor !== proveedorPrincipal,
                                        ).map((p) => (
                                            <option
                                                key={p.valor}
                                                value={p.valor}
                                            >
                                                {p.etiqueta}
                                            </option>
                                        ))}
                                    </select>
                                </Campo>
                                <Campo
                                    etiqueta="Modelo de respaldo"
                                    ayuda="Vacío = modelo recomendado."
                                >
                                    <input
                                        value={modeloFallback}
                                        onChange={(evento) =>
                                            setModeloFallback(
                                                evento.target.value,
                                            )
                                        }
                                        maxLength={120}
                                        className={`${claseInput} font-mono text-xs`}
                                    />
                                </Campo>
                            </div>

                            <div className="mt-5">
                                <Campo
                                    etiqueta="API Key del proveedor"
                                    ayuda={
                                        config?.apiKeyConfigurada
                                            ? "Ya hay una clave guardada (cifrada). Escribe una nueva solo para reemplazarla. Si se deja vacía se usan las variables de entorno del servidor."
                                            : "Se guarda cifrada en la base de datos y nunca se muestra completa. Si se deja vacía se usan GEMINI_API_KEY / OPENROUTER_API_KEY del servidor."
                                    }
                                >
                                    <input
                                        type="password"
                                        value={apiKey}
                                        onChange={(evento) =>
                                            setApiKey(evento.target.value)
                                        }
                                        maxLength={300}
                                        autoComplete="off"
                                        className={claseInput}
                                    />
                                </Campo>
                            </div>
                        </Tarjeta>

                        <Tarjeta>
                            <h2 className="font-semibold text-foreground">
                                Límites y rendimiento
                            </h2>
                            <div className="mt-4 grid gap-4 sm:grid-cols-3">
                                <Campo
                                    etiqueta="Temperatura"
                                    ayuda="0 = determinista, 2 = más creativo."
                                >
                                    <input
                                        type="number"
                                        min="0"
                                        max="2"
                                        step="0.05"
                                        value={temperatura}
                                        onChange={(evento) =>
                                            setTemperatura(evento.target.value)
                                        }
                                        className={claseInput}
                                    />
                                </Campo>
                                <Campo
                                    etiqueta="Tokens máximos"
                                    ayuda="Límite de respuesta por llamada."
                                >
                                    <input
                                        type="number"
                                        min="128"
                                        max="8192"
                                        step="128"
                                        value={maxTokens}
                                        onChange={(evento) =>
                                            setMaxTokens(evento.target.value)
                                        }
                                        className={claseInput}
                                    />
                                </Campo>
                                <Campo
                                    etiqueta="Timeout (ms)"
                                    ayuda="Tiempo máximo de espera al proveedor."
                                >
                                    <input
                                        type="number"
                                        min="5000"
                                        max="120000"
                                        step="1000"
                                        value={timeoutMs}
                                        onChange={(evento) =>
                                            setTimeoutMs(evento.target.value)
                                        }
                                        className={claseInput}
                                    />
                                </Campo>
                                <Campo
                                    etiqueta="Iteraciones de herramientas"
                                    ayuda="Máximo de llamadas a herramientas por mensaje."
                                >
                                    <input
                                        type="number"
                                        min="1"
                                        max="10"
                                        value={maxIteraciones}
                                        onChange={(evento) =>
                                            setMaxIteraciones(
                                                evento.target.value,
                                            )
                                        }
                                        className={claseInput}
                                    />
                                </Campo>
                                <Campo
                                    etiqueta="Mensajes de contexto"
                                    ayuda="Cuántos mensajes recientes recuerda el asistente."
                                >
                                    <input
                                        type="number"
                                        min="4"
                                        max="60"
                                        value={maxMensajes}
                                        onChange={(evento) =>
                                            setMaxMensajes(
                                                evento.target.value,
                                            )
                                        }
                                        className={claseInput}
                                    />
                                </Campo>
                            </div>
                        </Tarjeta>

                        <Tarjeta>
                            <h2 className="font-semibold text-foreground">
                                Estado de los proveedores
                            </h2>
                            <p className="mt-1 text-xs text-slate-500">
                                Comprueba que cada proveedor responde antes de
                                activarlo.
                            </p>
                            <div className="mt-4 grid gap-3 sm:grid-cols-3">
                                {PROVEEDORES.map((proveedor) => {
                                    const prueba = pruebas[proveedor.valor];
                                    return (
                                        <div
                                            key={proveedor.valor}
                                            className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4"
                                        >
                                            <p className="text-sm font-medium text-foreground">
                                                {proveedor.etiqueta}
                                            </p>
                                            <p className="mt-1 text-xs text-slate-500">
                                                {proveedor.descripcion}
                                            </p>
                                            <div className="mt-3 flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        void probar(
                                                            proveedor.valor,
                                                        )
                                                    }
                                                    disabled={
                                                        probando !== null
                                                    }
                                                    className={claseBotonSecundario}
                                                >
                                                    {probando ===
                                                    proveedor.valor ? (
                                                        <LoaderCircle className="size-4 animate-spin" />
                                                    ) : null}
                                                    Probar
                                                </button>
                                                {prueba ? (
                                                    prueba.ok ? (
                                                        <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                                                            <CheckCircle2 className="size-4" />
                                                            OK
                                                        </span>
                                                    ) : (
                                                        <span
                                                            className="inline-flex items-center gap-1 text-xs text-rose-300"
                                                            title={
                                                                prueba.detalle
                                                            }
                                                        >
                                                            <XCircle className="size-4" />
                                                            Error
                                                        </span>
                                                    )
                                                ) : null}
                                            </div>
                                            {prueba && !prueba.ok && (
                                                <p className="mt-2 text-[11px] text-rose-300/80">
                                                    {prueba.detalle}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </Tarjeta>

                        {uso && uso.totales.length > 0 && (
                            <Tarjeta>
                                <h2 className="font-semibold text-foreground">
                                    Consumo de los últimos 7 días
                                </h2>
                                <div className="mt-4 hidden overflow-x-auto sm:block">
                                    <table className="w-full min-w-[620px] text-sm">
                                        <thead>
                                            <tr className="border-b border-white/[0.08] text-left text-xs uppercase tracking-wide text-slate-500">
                                                <th className="py-2 pr-4 font-medium">
                                                    Proveedor
                                                </th>
                                                <th className="py-2 pr-4 font-medium">
                                                    Modelo
                                                </th>
                                                <th className="py-2 pr-4 text-right font-medium">
                                                    Solicitudes
                                                </th>
                                                <th className="py-2 pr-4 text-right font-medium">
                                                    Tokens entrada
                                                </th>
                                                <th className="py-2 text-right font-medium">
                                                    Tokens salida
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-white/[0.05]">
                                            {uso.totales.map((fila) => (
                                                <tr key={`${fila.proveedor}:${fila.modelo ?? ""}`}>
                                                    <td className="py-2.5 pr-4 text-slate-300">
                                                        {nombreProveedor(
                                                            fila.proveedor,
                                                        )}
                                                    </td>
                                                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-400">
                                                        {fila.modelo ?? "—"}
                                                    </td>
                                                    <td className="py-2.5 pr-4 text-right text-slate-300">
                                                        {fila.solicitudes}
                                                    </td>
                                                    <td className="py-2.5 pr-4 text-right text-slate-300">
                                                        {fila.tokensEntrada.toLocaleString()}
                                                    </td>
                                                    <td className="py-2.5 text-right text-slate-300">
                                                        {fila.tokensSalida.toLocaleString()}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <ul className="mt-4 space-y-3 sm:hidden">
                                    {uso.totales.map((fila) => (
                                        <TarjetaListado
                                            key={`${fila.proveedor}:${fila.modelo ?? ""}`}
                                            titulo={nombreProveedor(
                                                fila.proveedor,
                                            )}
                                            subtitulo={fila.modelo ?? "—"}
                                        >
                                            <FilaDato
                                                etiqueta="Solicitudes"
                                                numerico
                                            >
                                                {fila.solicitudes}
                                            </FilaDato>
                                            <FilaDato
                                                etiqueta="Tokens entrada"
                                                numerico
                                            >
                                                {fila.tokensEntrada.toLocaleString()}
                                            </FilaDato>
                                            <FilaDato
                                                etiqueta="Tokens salida"
                                                numerico
                                            >
                                                {fila.tokensSalida.toLocaleString()}
                                            </FilaDato>
                                        </TarjetaListado>
                                    ))}
                                </ul>
                            </Tarjeta>
                        )}

                        <MensajeError texto={error} />
                        <MensajeExito texto={mensaje} />

                        <div className="flex justify-end">
                            <button
                                type="submit"
                                disabled={guardando}
                                className={claseBotonPrimario}
                            >
                                {guardando && (
                                    <LoaderCircle className="size-4 animate-spin" />
                                )}
                                Guardar configuración
                            </button>
                        </div>
                    </form>
                )}
            </section>
        </div>
    );
}
