"use client";

import { LoaderCircle, Plus, Trash2, Zap } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";
import {
    apiIa,
    claseBotonPrimario,
    claseBotonSecundario,
    claseInput,
    Esqueleto,
    EtiquetaEstado,
    formatoFecha,
    MensajeError,
    MensajeExito,
    NavegacionIa,
    Tarjeta,
    type ReglaIa,
} from "../ia-comun";

const EVENTOS = [
    { valor: "PEDIDO_CREADO_IA", etiqueta: "Pedido creado por la IA" },
    { valor: "PEDIDO_CAMBIO_ESTADO", etiqueta: "Cambio de estado de pedido" },
    {
        valor: "CLIENTE_CONSULTA_SIN_STOCK",
        etiqueta: "Consulta de producto sin stock",
    },
    {
        valor: "CONVERSACION_INACTIVA",
        etiqueta: "Conversación inactiva con intención de compra",
    },
];

const ACCIONES = [
    {
        valor: "ENVIAR_WHATSAPP",
        etiqueta: "Enviar mensaje de WhatsApp",
        campos: ["texto"],
    },
    {
        valor: "ENVIAR_PLANTILLA",
        etiqueta: "Enviar plantilla de WhatsApp",
        campos: ["plantilla", "idioma", "texto"],
    },
    {
        valor: "CREAR_OPORTUNIDAD",
        etiqueta: "Crear oportunidad comercial",
        campos: ["motivo"],
    },
    {
        valor: "DERIVAR_HUMANO",
        etiqueta: "Derivar a operador humano",
        campos: ["motivo"],
    },
];

const ESTADOS_PEDIDO = [
    "PENDIENTE_PAGO",
    "PAGO_CONFIRMADO",
    "PREPARANDO",
    "DESPACHADO",
    "EN_TRANSITO",
    "EN_REPARTO",
    "ENTREGADO",
    "CANCELADO",
];

interface FormularioRegla {
    nombre: string;
    evento: string;
    estadoDestino: string;
    accionTipo: string;
    texto: string;
    plantilla: string;
    idioma: string;
    motivo: string;
    activa: boolean;
}

const FORMULARIO_VACIO: FormularioRegla = {
    nombre: "",
    evento: "PEDIDO_CAMBIO_ESTADO",
    estadoDestino: "",
    accionTipo: "ENVIAR_WHATSAPP",
    texto: "",
    plantilla: "",
    idioma: "es",
    motivo: "",
    activa: true,
};

function esRegla(valor: unknown): valor is ReglaIa {
    return (
        typeof valor === "object" &&
        valor !== null &&
        "nombre" in valor &&
        "evento" in valor
    );
}

function describirAccion(accion: unknown): string {
    const lista = Array.isArray(accion) ? accion : [accion];
    return lista
        .map((item) => {
            if (typeof item !== "object" || item === null) return "";
            const registro = item as Record<string, unknown>;
            const tipo = ACCIONES.find((a) => a.valor === registro.tipo);
            const detalle =
                typeof registro.texto === "string" && registro.texto
                    ? `: ${registro.texto.slice(0, 60)}`
                    : typeof registro.motivo === "string" && registro.motivo
                      ? `: ${registro.motivo.slice(0, 60)}`
                      : typeof registro.plantilla === "string" &&
                          registro.plantilla
                        ? `: ${registro.plantilla}`
                        : "";
            return `${tipo?.etiqueta ?? String(registro.tipo ?? "acción")}${detalle}`;
        })
        .filter(Boolean)
        .join(" · ");
}

export default function PaginaAutomatizaciones() {
    const [reglas, setReglas] = useState<ReglaIa[]>([]);
    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");
    const [formulario, setFormulario] =
        useState<FormularioRegla>(FORMULARIO_VACIO);
    const [mostrarFormulario, setMostrarFormulario] = useState(false);

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const datos = await apiIa("/automatizaciones");
            setReglas(Array.isArray(datos) ? (datos as ReglaIa[]) : []);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudieron cargar las automatizaciones.",
            );
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        queueMicrotask(() => void cargar());
    }, [cargar]);

    function actualizar<K extends keyof FormularioRegla>(
        clave: K,
        valor: FormularioRegla[K],
    ) {
        setFormulario((actual) => ({ ...actual, [clave]: valor }));
    }

    async function crearRegla(evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        setGuardando(true);
        setError("");
        setMensaje("");
        try {
            const accion: Record<string, unknown> = {
                tipo: formulario.accionTipo,
            };
            if (formulario.texto) accion.texto = formulario.texto;
            if (formulario.plantilla) accion.plantilla = formulario.plantilla;
            if (formulario.idioma) accion.idioma = formulario.idioma;
            if (formulario.motivo) accion.motivo = formulario.motivo;

            const condiciones =
                formulario.evento === "PEDIDO_CAMBIO_ESTADO" &&
                formulario.estadoDestino
                    ? { estadoDestino: formulario.estadoDestino }
                    : null;

            const datos = await apiIa("/automatizaciones", "POST", {
                nombre: formulario.nombre,
                evento: formulario.evento,
                condiciones,
                accion,
                activa: formulario.activa,
            });
            if (esRegla(datos)) {
                setReglas((actual) => [datos, ...actual]);
            }
            setFormulario(FORMULARIO_VACIO);
            setMostrarFormulario(false);
            setMensaje("La regla de automatización se creó.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo crear la regla.",
            );
        } finally {
            setGuardando(false);
        }
    }

    async function alternarActiva(regla: ReglaIa) {
        setError("");
        try {
            const datos = await apiIa(`/automatizaciones/${regla.id}`, "PATCH", {
                nombre: regla.nombre,
                evento: regla.evento,
                condiciones: (regla.condiciones ?? null) as Record<
                    string,
                    unknown
                > | null,
                accion: regla.accion as Record<string, unknown>,
                activa: !regla.activa,
            });
            if (esRegla(datos)) {
                setReglas((actual) =>
                    actual.map((r) => (r.id === regla.id ? datos : r)),
                );
            }
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo actualizar la regla.",
            );
        }
    }

    async function eliminarRegla(regla: ReglaIa) {
        setError("");
        setMensaje("");
        try {
            await apiIa(`/automatizaciones/${regla.id}`, "DELETE");
            setReglas((actual) => actual.filter((r) => r.id !== regla.id));
            setMensaje("La regla se eliminó.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo eliminar la regla.",
            );
        }
    }

    return (
        <div className="mx-auto w-full max-w-5xl">
            <section className="pt-2">
                <EncabezadoPagina
                    kicker="Nexo AI Automation"
                    titulo="Automatizaciones"
                    descripcion="Reglas que reaccionan a eventos del ERP: notificaciones, oportunidades y derivaciones."
                    acciones={
                        <button
                            type="button"
                            onClick={() => setMostrarFormulario((v) => !v)}
                            className={claseBotonPrimario}
                        >
                            <Plus className="size-4" />
                            Nueva regla
                        </button>
                    }
                />
                <div className="mt-4">
                    <NavegacionIa />
                </div>

                {mostrarFormulario && (
                    <Tarjeta className="mt-5">
                        <h2 className="font-semibold text-foreground">
                            Nueva regla de automatización
                        </h2>
                        <form
                            onSubmit={(evento) => void crearRegla(evento)}
                            className="mt-4 space-y-4"
                        >
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <label className="block text-sm font-medium text-slate-300">
                                        Nombre
                                        <input
                                            required
                                            value={formulario.nombre}
                                            onChange={(evento) =>
                                                actualizar(
                                                    "nombre",
                                                    evento.target.value,
                                                )
                                            }
                                            maxLength={120}
                                            placeholder="Avisar despacho por WhatsApp"
                                            className={`${claseInput} mt-2`}
                                        />
                                    </label>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-300">
                                        Evento
                                        <select
                                            value={formulario.evento}
                                            onChange={(evento) =>
                                                actualizar(
                                                    "evento",
                                                    evento.target.value,
                                                )
                                            }
                                            className={`${claseInput} mt-2`}
                                        >
                                            {EVENTOS.map((evento) => (
                                                <option
                                                    key={evento.valor}
                                                    value={evento.valor}
                                                >
                                                    {evento.etiqueta}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                </div>
                            </div>

                            {formulario.evento ===
                                "PEDIDO_CAMBIO_ESTADO" && (
                                <div>
                                    <label className="block text-sm font-medium text-slate-300">
                                        Estado de destino (opcional)
                                        <select
                                            value={formulario.estadoDestino}
                                            onChange={(evento) =>
                                                actualizar(
                                                    "estadoDestino",
                                                    evento.target.value,
                                                )
                                            }
                                            className={`${claseInput} mt-2`}
                                        >
                                            <option value="">
                                                Cualquier estado
                                            </option>
                                            {ESTADOS_PEDIDO.map((estado) => (
                                                <option
                                                    key={estado}
                                                    value={estado}
                                                >
                                                    {estado.replaceAll(
                                                        "_",
                                                        " ",
                                                    )}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                </div>
                            )}

                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <label className="block text-sm font-medium text-slate-300">
                                        Acción
                                        <select
                                            value={formulario.accionTipo}
                                            onChange={(evento) =>
                                                actualizar(
                                                    "accionTipo",
                                                    evento.target.value,
                                                )
                                            }
                                            className={`${claseInput} mt-2`}
                                        >
                                            {ACCIONES.map((accion) => (
                                                <option
                                                    key={accion.valor}
                                                    value={accion.valor}
                                                >
                                                    {accion.etiqueta}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                </div>
                                {(formulario.accionTipo ===
                                    "ENVIAR_PLANTILLA" ||
                                    formulario.accionTipo ===
                                        "CREAR_OPORTUNIDAD" ||
                                    formulario.accionTipo ===
                                        "DERIVAR_HUMANO") && (
                                    <div>
                                        <label className="block text-sm font-medium text-slate-300">
                                            Motivo / detalle
                                            <input
                                                value={formulario.motivo}
                                                onChange={(evento) =>
                                                    actualizar(
                                                        "motivo",
                                                        evento.target.value,
                                                    )
                                                }
                                                maxLength={500}
                                                className={`${claseInput} mt-2`}
                                            />
                                        </label>
                                    </div>
                                )}
                            </div>

                            {(ACCIONES.find(
                                (a) => a.valor === formulario.accionTipo,
                            )?.campos.includes("texto") ||
                                ACCIONES.find(
                                    (a) => a.valor === formulario.accionTipo,
                                )?.campos.includes("plantilla")) && (
                                <div className="grid gap-4 sm:grid-cols-2">
                                    {ACCIONES.find(
                                        (a) =>
                                            a.valor ===
                                            formulario.accionTipo,
                                    )?.campos.includes("texto") && (
                                        <div>
                                            <label className="block text-sm font-medium text-slate-300">
                                                Texto del mensaje
                                                <textarea
                                                    value={formulario.texto}
                                                    onChange={(evento) =>
                                                        actualizar(
                                                            "texto",
                                                            evento.target.value,
                                                        )
                                                    }
                                                    maxLength={2000}
                                                    rows={3}
                                                    placeholder="Puedes usar {{pedidoId}}, {{estado}} y {{total}}."
                                                    className={`${claseInput} mt-2 h-auto py-3`}
                                                />
                                            </label>
                                        </div>
                                    )}
                                    {ACCIONES.find(
                                        (a) =>
                                            a.valor ===
                                            formulario.accionTipo,
                                    )?.campos.includes("plantilla") && (
                                        <>
                                            <div>
                                                <label className="block text-sm font-medium text-slate-300">
                                                    Plantilla
                                                    <input
                                                        required
                                                        value={
                                                            formulario.plantilla
                                                        }
                                                        onChange={(evento) =>
                                                            actualizar(
                                                                "plantilla",
                                                                evento.target
                                                                    .value,
                                                            )
                                                        }
                                                        maxLength={120}
                                                        className={`${claseInput} mt-2`}
                                                    />
                                                </label>
                                            </div>
                                            <div>
                                                <label className="block text-sm font-medium text-slate-300">
                                                    Idioma
                                                    <input
                                                        value={
                                                            formulario.idioma
                                                        }
                                                        onChange={(evento) =>
                                                            actualizar(
                                                                "idioma",
                                                                evento.target
                                                                    .value,
                                                            )
                                                        }
                                                        maxLength={20}
                                                        className={`${claseInput} mt-2`}
                                                    />
                                                </label>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}

                            <label className="flex items-center gap-3 text-sm text-slate-300">
                                <input
                                    type="checkbox"
                                    checked={formulario.activa}
                                    onChange={(evento) =>
                                        actualizar(
                                            "activa",
                                            evento.target.checked,
                                        )
                                    }
                                    className="size-5 accent-indigo-500"
                                />
                                Regla activa
                            </label>

                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setMostrarFormulario(false)
                                    }
                                    className={claseBotonSecundario}
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={guardando}
                                    className={claseBotonPrimario}
                                >
                                    {guardando && (
                                        <LoaderCircle className="size-4 animate-spin" />
                                    )}
                                    Crear regla
                                </button>
                            </div>
                        </form>
                    </Tarjeta>
                )}

                <MensajeError texto={error} />
                <MensajeExito texto={mensaje} />

                <Tarjeta className="mt-5 p-0">
                    {cargando ? (
                        <div className="p-5">
                            <Esqueleto lineas={4} />
                        </div>
                    ) : reglas.length === 0 ? (
                        <div className="flex flex-col items-center gap-3 p-10 text-center">
                            <Zap className="size-10 text-slate-600" />
                            <p className="text-sm text-slate-400">
                                No hay reglas configuradas. Crea la primera
                                para automatizar notificaciones.
                            </p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-white/[0.06]">
                            {reglas.map((regla) => (
                                <li
                                    key={regla.id}
                                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                                >
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="text-sm font-medium text-foreground">
                                                {regla.nombre}
                                            </p>
                                            <EtiquetaEstado
                                                estado={
                                                    regla.activa
                                                        ? "IA_ACTIVA"
                                                        : "CERRADA"
                                                }
                                            />
                                        </div>
                                        <p className="mt-1 text-xs text-slate-500">
                                            {EVENTOS.find(
                                                (e) => e.valor === regla.evento,
                                            )?.etiqueta ?? regla.evento}
                                            {" → "}
                                            {describirAccion(regla.accion)}
                                        </p>
                                        <p className="mt-1 text-[11px] text-slate-600">
                                            {regla.ejecuciones} ejecuciones
                                            {regla.ultimaEjecucionEn
                                                ? ` · última: ${formatoFecha(regla.ultimaEjecucionEn)}`
                                                : ""}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void alternarActiva(regla)
                                            }
                                            className={claseBotonSecundario}
                                        >
                                            {regla.activa ? "Pausar" : "Activar"}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void eliminarRegla(regla)
                                            }
                                            className="inline-flex h-10 items-center gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 text-sm font-medium text-rose-200 transition hover:bg-rose-400/[0.12]"
                                            aria-label={`Eliminar ${regla.nombre}`}
                                        >
                                            <Trash2 className="size-4" />
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Tarjeta>
            </section>
        </div>
    );
}
