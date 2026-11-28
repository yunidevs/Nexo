"use client";

import { Bot, LoaderCircle } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";
import {
    apiIa,
    Campo,
    claseBotonPrimario,
    claseInput,
    Esqueleto,
    MensajeError,
    MensajeExito,
    NavegacionIa,
    Tarjeta,
    type ConfiguracionIa,
} from "../ia-comun";

interface Horario {
    habilitado: boolean;
    dias: number[];
    inicio: string;
    fin: string;
}

const DIAS = [
    { valor: 1, etiqueta: "Lun" },
    { valor: 2, etiqueta: "Mar" },
    { valor: 3, etiqueta: "Mié" },
    { valor: 4, etiqueta: "Jue" },
    { valor: 5, etiqueta: "Vie" },
    { valor: 6, etiqueta: "Sáb" },
    { valor: 0, etiqueta: "Dom" },
];

function parsearHorario(json: string | null): Horario {
    const porDefecto: Horario = {
        habilitado: false,
        dias: [1, 2, 3, 4, 5],
        inicio: "09:00",
        fin: "18:00",
    };
    if (!json) return porDefecto;
    try {
        const valor: unknown = JSON.parse(json);
        if (typeof valor !== "object" || valor === null) return porDefecto;
        const registro = valor as Record<string, unknown>;
        return {
            habilitado: registro.habilitado === true,
            dias: Array.isArray(registro.dias)
                ? registro.dias.filter(
                      (d): d is number => typeof d === "number",
                  )
                : porDefecto.dias,
            inicio:
                typeof registro.inicio === "string"
                    ? registro.inicio
                    : "09:00",
            fin: typeof registro.fin === "string" ? registro.fin : "18:00",
        };
    } catch {
        return porDefecto;
    }
}

function esConfiguracion(valor: unknown): valor is ConfiguracionIa {
    return (
        typeof valor === "object" &&
        valor !== null &&
        "activo" in valor &&
        "tono" in valor
    );
}

export default function PaginaAsistente() {
    const [, setConfig] = useState<ConfiguracionIa | null>(null);
    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");

    const [activo, setActivo] = useState(false);
    const [tono, setTono] = useState("");
    const [saludo, setSaludo] = useState("");
    const [mensajeFueraHorario, setMensajeFueraHorario] = useState("");
    const [instrucciones, setInstrucciones] = useState("");
    const [horario, setHorario] = useState<Horario>({
        habilitado: false,
        dias: [1, 2, 3, 4, 5],
        inicio: "09:00",
        fin: "18:00",
    });
    const [capacidades, setCapacidades] = useState({
        permitirPedidos: true,
        permitirSeguimiento: true,
        permitirRecomendaciones: true,
        permitirCrearClientes: true,
        notificarCambiosPedido: true,
    });
    const [plantilla, setPlantilla] = useState("");
    const [idiomaPlantilla, setIdiomaPlantilla] = useState("es");

    useEffect(() => {
        let cancelada = false;
        async function cargar() {
            try {
                const datos = await apiIa("/configuracion");
                if (!esConfiguracion(datos)) {
                    throw new Error(
                        "La API devolvió una configuración no válida.",
                    );
                }
                if (!cancelada) {
                    setConfig(datos);
                    setActivo(datos.activo);
                    setTono(datos.tono);
                    setSaludo(datos.saludo ?? "");
                    setMensajeFueraHorario(datos.mensajeFueraHorario ?? "");
                    setInstrucciones(datos.instruccionesComerciales ?? "");
                    setHorario(parsearHorario(datos.horarioJson));
                    setCapacidades({
                        permitirPedidos: datos.permitirPedidos,
                        permitirSeguimiento: datos.permitirSeguimiento,
                        permitirRecomendaciones:
                            datos.permitirRecomendaciones,
                        permitirCrearClientes: datos.permitirCrearClientes,
                        notificarCambiosPedido: datos.notificarCambiosPedido,
                    });
                    setPlantilla(datos.plantillaNotificacion ?? "");
                    setIdiomaPlantilla(
                        datos.plantillaNotificacionIdioma ?? "es",
                    );
                }
            } catch (err) {
                if (!cancelada) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "No se pudo cargar la configuración.",
                    );
                }
            } finally {
                if (!cancelada) setCargando(false);
            }
        }
        void cargar();
        return () => {
            cancelada = true;
        };
    }, []);

    function alternarDia(dia: number) {
        setHorario((actual) => ({
            ...actual,
            dias: actual.dias.includes(dia)
                ? actual.dias.filter((d) => d !== dia)
                : [...actual.dias, dia].sort(),
        }));
    }

    async function guardar(evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        setGuardando(true);
        setError("");
        setMensaje("");
        try {
            const datos = await apiIa("/configuracion", "PATCH", {
                activo,
                tono,
                saludo: saludo || null,
                mensajeFueraHorario: mensajeFueraHorario || null,
                horarioJson: JSON.stringify(horario),
                instruccionesComerciales: instrucciones || null,
                ...capacidades,
                plantillaNotificacion: plantilla || null,
                plantillaNotificacionIdioma: idiomaPlantilla || null,
            });
            if (esConfiguracion(datos)) {
                setConfig(datos);
            }
            setMensaje("La configuración del asistente se guardó.");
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

    return (
        <div className="mx-auto w-full max-w-4xl">
            <section className="pt-2">
                <EncabezadoPagina
                    kicker="Nexo AI Automation"
                    titulo="Configuración del asistente"
                    descripcion="Personalidad, horarios, capacidades y reglas de conversación del asistente de WhatsApp."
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
                        onSubmit={(evento) => void guardar(evento)}
                        className="mt-6 space-y-5"
                    >
                        <Tarjeta>
                            <div className="flex items-center gap-3">
                                <span className="flex size-11 items-center justify-center rounded-xl bg-indigo-400/10 text-indigo-300">
                                    <Bot className="size-5" />
                                </span>
                                <div>
                                    <h2 className="font-semibold text-foreground">
                                        Estado y personalidad
                                    </h2>
                                    <p className="mt-1 text-xs text-slate-500">
                                        Activa o desactiva la atención
                                        automática.
                                    </p>
                                </div>
                            </div>

                            <label className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3">
                                <span>
                                    <span className="block text-sm font-medium text-foreground">
                                        Asistente activo
                                    </span>
                                    <span className="block text-xs text-slate-500">
                                        Cuando está activo responde mensajes de
                                        WhatsApp automáticamente.
                                    </span>
                                </span>
                                <input
                                    type="checkbox"
                                    checked={activo}
                                    onChange={(evento) =>
                                        setActivo(evento.target.checked)
                                    }
                                    className="size-5 accent-indigo-500"
                                />
                            </label>

                            <div className="mt-5 grid gap-4 sm:grid-cols-2">
                                <Campo
                                    etiqueta="Tono de conversación"
                                    ayuda="Ej.: cercano y profesional, formal, breve."
                                >
                                    <input
                                        value={tono}
                                        onChange={(evento) =>
                                            setTono(evento.target.value)
                                        }
                                        maxLength={200}
                                        className={claseInput}
                                    />
                                </Campo>
                                <Campo
                                    etiqueta="Saludo inicial"
                                    ayuda="Mensaje de bienvenida sugerido al asistente."
                                >
                                    <input
                                        value={saludo}
                                        onChange={(evento) =>
                                            setSaludo(evento.target.value)
                                        }
                                        maxLength={500}
                                        placeholder="¡Hola! Soy el asistente de..."
                                        className={claseInput}
                                    />
                                </Campo>
                            </div>

                            <Campo
                                etiqueta="Mensaje fuera de horario"
                                ayuda="Se envía una vez al día si el cliente escribe fuera de la franja configurada."
                            >
                                <input
                                    value={mensajeFueraHorario}
                                    onChange={(evento) =>
                                        setMensajeFueraHorario(
                                            evento.target.value,
                                        )
                                    }
                                    maxLength={500}
                                    className={claseInput}
                                />
                            </Campo>

                            <Campo
                                etiqueta="Instrucciones comerciales"
                                ayuda="Reglas adicionales para el asistente (políticas de envío, garantías, etc.)."
                            >
                                <textarea
                                    value={instrucciones}
                                    onChange={(evento) =>
                                        setInstrucciones(evento.target.value)
                                    }
                                    maxLength={2000}
                                    rows={4}
                                    className={`${claseInput} h-auto py-3`}
                                />
                            </Campo>
                        </Tarjeta>

                        <Tarjeta>
                            <h2 className="font-semibold text-foreground">
                                Horario de atención
                            </h2>
                            <p className="mt-1 text-xs text-slate-500">
                                Define cuándo hay operadores disponibles. Fuera
                                de este horario el asistente sigue atendiendo
                                pero avisa que el equipo humano no está
                                en línea.
                            </p>
                            <label className="mt-4 flex items-center gap-3 text-sm text-slate-300">
                                <input
                                    type="checkbox"
                                    checked={horario.habilitado}
                                    onChange={(evento) =>
                                        setHorario((actual) => ({
                                            ...actual,
                                            habilitado: evento.target.checked,
                                        }))
                                    }
                                    className="size-5 accent-indigo-500"
                                />
                                Restringir por horario
                            </label>
                            {horario.habilitado && (
                                <div className="mt-4 space-y-4">
                                    <div className="flex flex-wrap gap-2">
                                        {DIAS.map((dia) => (
                                            <button
                                                key={dia.valor}
                                                type="button"
                                                onClick={() =>
                                                    alternarDia(dia.valor)
                                                }
                                                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                                                    horario.dias.includes(
                                                        dia.valor,
                                                    )
                                                        ? "bg-indigo-500/15 text-indigo-200 ring-1 ring-inset ring-indigo-400/30"
                                                        : "text-slate-400 hover:bg-white/[0.04]"
                                                }`}
                                            >
                                                {dia.etiqueta}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <Campo etiqueta="Hora de inicio">
                                            <input
                                                type="time"
                                                value={horario.inicio}
                                                onChange={(evento) =>
                                                    setHorario((actual) => ({
                                                        ...actual,
                                                        inicio:
                                                            evento.target
                                                                .value,
                                                    }))
                                                }
                                                className={claseInput}
                                            />
                                        </Campo>
                                        <Campo etiqueta="Hora de fin">
                                            <input
                                                type="time"
                                                value={horario.fin}
                                                onChange={(evento) =>
                                                    setHorario((actual) => ({
                                                        ...actual,
                                                        fin: evento.target
                                                            .value,
                                                    }))
                                                }
                                                className={claseInput}
                                            />
                                        </Campo>
                                    </div>
                                </div>
                            )}
                        </Tarjeta>

                        <Tarjeta>
                            <h2 className="font-semibold text-foreground">
                                Capacidades del asistente
                            </h2>
                            <p className="mt-1 text-xs text-slate-500">
                                Qué operaciones puede realizar por sí solo.
                            </p>
                            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                {(
                                    [
                                        [
                                            "permitirPedidos",
                                            "Recibir pedidos",
                                            "Crear pedidos reales tras confirmación del cliente.",
                                        ],
                                        [
                                            "permitirSeguimiento",
                                            "Consultar pedidos",
                                            "Informar estado y seguimiento de compras.",
                                        ],
                                        [
                                            "permitirRecomendaciones",
                                            "Recomendar productos",
                                            "Sugerir artículos del catálogo según la conversación.",
                                        ],
                                        [
                                            "permitirCrearClientes",
                                            "Registrar clientes",
                                            "Crear fichas de cliente cuando faltan datos.",
                                        ],
                                        [
                                            "notificarCambiosPedido",
                                            "Avisar cambios de pedido",
                                            "Notificar por WhatsApp cada cambio de estado.",
                                        ],
                                    ] as const
                                ).map(([clave, titulo, detalle]) => (
                                    <label
                                        key={clave}
                                        className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={capacidades[clave]}
                                            onChange={(evento) =>
                                                setCapacidades((actual) => ({
                                                    ...actual,
                                                    [clave]:
                                                        evento.target.checked,
                                                }))
                                            }
                                            className="mt-0.5 size-5 accent-indigo-500"
                                        />
                                        <span>
                                            <span className="block text-sm font-medium text-foreground">
                                                {titulo}
                                            </span>
                                            <span className="block text-xs text-slate-500">
                                                {detalle}
                                            </span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </Tarjeta>

                        <Tarjeta>
                            <h2 className="font-semibold text-foreground">
                                Plantilla de notificación
                            </h2>
                            <p className="mt-1 text-xs text-slate-500">
                                Plantilla aprobada por Meta para escribir fuera
                                de la ventana de 24 horas (cambios de estado,
                                avisos). Déjala vacía para usar solo mensajes
                                libres dentro de la ventana.
                            </p>
                            <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_140px]">
                                <Campo etiqueta="Nombre de la plantilla">
                                    <input
                                        value={plantilla}
                                        onChange={(evento) =>
                                            setPlantilla(evento.target.value)
                                        }
                                        maxLength={120}
                                        placeholder="aviso_pedido_estado"
                                        className={claseInput}
                                    />
                                </Campo>
                                <Campo etiqueta="Idioma">
                                    <input
                                        value={idiomaPlantilla}
                                        onChange={(evento) =>
                                            setIdiomaPlantilla(
                                                evento.target.value,
                                            )
                                        }
                                        maxLength={20}
                                        placeholder="es"
                                        className={claseInput}
                                    />
                                </Campo>
                            </div>
                        </Tarjeta>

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
