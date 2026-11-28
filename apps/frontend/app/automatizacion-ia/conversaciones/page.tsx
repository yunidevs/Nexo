"use client";

import {
    Bot,
    LoaderCircle,
    MessageSquare,
    Send,
    UserRound,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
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
    type ConversacionIa,
    type MensajeIa,
} from "../ia-comun";

const ESTADOS_FILTRO = [
    { valor: "", etiqueta: "Todas" },
    { valor: "IA_ACTIVA", etiqueta: "IA activa" },
    { valor: "HUMANO_PENDIENTE", etiqueta: "Pendiente" },
    { valor: "HUMANO_ACTIVO", etiqueta: "Operador" },
    { valor: "CERRADA", etiqueta: "Cerradas" },
];

interface RespuestaLista {
    datos: ConversacionIa[];
    paginacion: { pagina: number; totalPaginas: number };
}

export default function PaginaConversaciones() {
    const [filtro, setFiltro] = useState("");
    const [busqueda, setBusqueda] = useState("");
    const [lista, setLista] = useState<ConversacionIa[]>([]);
    const [pagina, setPagina] = useState(1);
    const [totalPaginas, setTotalPaginas] = useState(1);
    const [seleccionada, setSeleccionada] = useState<string | null>(null);
    const [mensajes, setMensajes] = useState<MensajeIa[]>([]);
    const [cargandoLista, setCargandoLista] = useState(true);
    const [cargandoChat, setCargandoChat] = useState(false);
    const [enviando, setEnviando] = useState(false);
    const [texto, setTexto] = useState("");
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");
    const finChat = useRef<HTMLDivElement>(null);

    const cargarLista = useCallback(async () => {
        setCargandoLista(true);
        setError("");
        try {
            const params = new URLSearchParams({
                pagina: String(pagina),
                limite: "20",
            });
            if (filtro) params.set("estado", filtro);
            if (busqueda.trim()) params.set("q", busqueda.trim());
            const datos = (await apiIa(
                `/conversaciones?${params.toString()}`,
            )) as RespuestaLista;
            setLista(datos.datos);
            setTotalPaginas(datos.paginacion.totalPaginas);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudieron cargar las conversaciones.",
            );
        } finally {
            setCargandoLista(false);
        }
    }, [filtro, busqueda, pagina]);

    const cargarMensajes = useCallback(async (id: string) => {
        setCargandoChat(true);
        try {
            const datos = (await apiIa(`/conversaciones/${id}`)) as {
                mensajes: MensajeIa[];
            };
            setMensajes(datos.mensajes);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo cargar la conversación.",
            );
        } finally {
            setCargandoChat(false);
        }
    }, []);

    useEffect(() => {
        queueMicrotask(() => void cargarLista());
    }, [cargarLista]);

    useEffect(() => {
        if (!seleccionada) return;
        queueMicrotask(() => void cargarMensajes(seleccionada));
        const intervalo = setInterval(
            () => void cargarMensajes(seleccionada),
            8000,
        );
        return () => clearInterval(intervalo);
    }, [seleccionada, cargarMensajes]);

    useEffect(() => {
        finChat.current?.scrollIntoView({ behavior: "smooth" });
    }, [mensajes]);

    const conversacion = lista.find((c) => c.id === seleccionada) ?? null;

    async function cambiarEstado(estado: string) {
        if (!seleccionada) return;
        setError("");
        try {
            await apiIa(`/conversaciones/${seleccionada}/estado`, "PATCH", {
                estado,
            });
            setMensaje("El estado de la conversación se actualizó.");
            await cargarLista();
            await cargarMensajes(seleccionada);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo cambiar el estado.",
            );
        }
    }

    async function responder(evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        if (!seleccionada || !texto.trim()) return;
        setEnviando(true);
        setError("");
        setMensaje("");
        try {
            const datos = (await apiIa(
                `/conversaciones/${seleccionada}/responder`,
                "POST",
                { contenido: texto.trim() },
            )) as { enviada: boolean };
            setTexto("");
            setMensaje(
                datos.enviada
                    ? "Respuesta enviada por WhatsApp."
                    : "Respuesta registrada (WhatsApp no configurado).",
            );
            await cargarMensajes(seleccionada);
            await cargarLista();
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo enviar la respuesta.",
            );
        } finally {
            setEnviando(false);
        }
    }

    return (
        <div className="mx-auto w-full max-w-6xl">
            <section className="pt-2">
                <EncabezadoPagina
                    kicker="Nexo AI Automation"
                    titulo="Conversaciones"
                    descripcion="Historial de chats con clientes, toma de control por operadores y respuestas manuales."
                />
                <div className="mt-4">
                    <NavegacionIa />
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2">
                    {ESTADOS_FILTRO.map((opcion) => (
                        <button
                            key={opcion.valor}
                            type="button"
                            onClick={() => {
                                setFiltro(opcion.valor);
                                setPagina(1);
                            }}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                                filtro === opcion.valor
                                    ? "bg-indigo-500/15 text-indigo-200 ring-1 ring-inset ring-indigo-400/30"
                                    : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                            }`}
                        >
                            {opcion.etiqueta}
                        </button>
                    ))}
                    <input
                        value={busqueda}
                        onChange={(evento) => {
                            setBusqueda(evento.target.value);
                            setPagina(1);
                        }}
                        placeholder="Buscar por teléfono o cliente..."
                        className={`${claseInput} ml-auto h-9 w-64 text-xs`}
                    />
                </div>

                <MensajeError texto={error} />
                <MensajeExito texto={mensaje} />

                <div className="mt-5 grid gap-4 lg:grid-cols-[320px_1fr]">
                    {/* Lista de conversaciones */}
                    <Tarjeta className="h-fit max-h-[70vh] overflow-y-auto p-0">
                        {cargandoLista ? (
                            <div className="p-4">
                                <Esqueleto lineas={6} />
                            </div>
                        ) : lista.length === 0 ? (
                            <p className="p-5 text-sm text-slate-500">
                                No hay conversaciones que coincidan con el
                                filtro.
                            </p>
                        ) : (
                            <ul className="divide-y divide-white/[0.05]">
                                {lista.map((item) => (
                                    <li key={item.id}>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSeleccionada(item.id)
                                            }
                                            className={`flex w-full items-start gap-3 px-4 py-3 text-left transition ${
                                                seleccionada === item.id
                                                    ? "bg-indigo-500/[0.08]"
                                                    : "hover:bg-white/[0.03]"
                                            }`}
                                        >
                                            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-slate-300">
                                                <MessageSquare className="size-4" />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-center justify-between gap-2">
                                                    <span className="truncate text-sm font-medium text-foreground">
                                                        {item.clienteNombre ??
                                                            item.telefono}
                                                    </span>
                                                    <span className="shrink-0 text-[10px] text-slate-500">
                                                        {formatoFecha(
                                                            item.ultimaActividadEn,
                                                        )}
                                                    </span>
                                                </span>
                                                <span className="mt-0.5 block truncate text-xs text-slate-500">
                                                    {item.ultimoMensaje ??
                                                        "Sin mensajes"}
                                                </span>
                                                <span className="mt-1.5 flex items-center gap-2">
                                                    <EtiquetaEstado
                                                        estado={item.estado}
                                                    />
                                                </span>
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {totalPaginas > 1 && (
                            <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-2 text-xs text-slate-400">
                                <button
                                    type="button"
                                    disabled={pagina <= 1}
                                    onClick={() =>
                                        setPagina((p) => Math.max(1, p - 1))
                                    }
                                    className="disabled:opacity-40"
                                >
                                    ← Anterior
                                </button>
                                <span>
                                    {pagina} / {totalPaginas}
                                </span>
                                <button
                                    type="button"
                                    disabled={pagina >= totalPaginas}
                                    onClick={() =>
                                        setPagina((p) =>
                                            Math.min(totalPaginas, p + 1),
                                        )
                                    }
                                    className="disabled:opacity-40"
                                >
                                    Siguiente →
                                </button>
                            </div>
                        )}
                    </Tarjeta>

                    {/* Chat */}
                    <Tarjeta className="flex min-h-[60vh] flex-col p-0">
                        {!seleccionada ? (
                            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                                <MessageSquare className="size-10 text-slate-600" />
                                <p className="text-sm text-slate-400">
                                    Selecciona una conversación para ver el
                                    historial.
                                </p>
                            </div>
                        ) : (
                            <>
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3">
                                    <div>
                                        <p className="text-sm font-semibold text-foreground">
                                            {conversacion?.clienteNombre ??
                                                "Cliente"}
                                        </p>
                                        <p className="text-xs text-slate-500">
                                            {conversacion?.telefono} ·{" "}
                                            {conversacion?.estado.replaceAll(
                                                "_",
                                                " ",
                                            )}
                                            {conversacion?.operadorNombre
                                                ? ` · Operador: ${conversacion.operadorNombre}`
                                                : ""}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        {conversacion?.estado !==
                                            "HUMANO_ACTIVO" && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void cambiarEstado(
                                                        "HUMANO_ACTIVO",
                                                    )
                                                }
                                                className={claseBotonSecundario}
                                            >
                                                <UserRound className="size-4" />
                                                Tomar control
                                            </button>
                                        )}
                                        {conversacion?.estado ===
                                            "HUMANO_ACTIVO" && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void cambiarEstado(
                                                        "IA_ACTIVA",
                                                    )
                                                }
                                                className={claseBotonSecundario}
                                            >
                                                <Bot className="size-4" />
                                                Devolver a la IA
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void cambiarEstado("CERRADA")
                                            }
                                            className={claseBotonSecundario}
                                        >
                                            Cerrar
                                        </button>
                                    </div>
                                </div>

                                <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                                    {cargandoChat ? (
                                        <Esqueleto lineas={5} />
                                    ) : mensajes.length === 0 ? (
                                        <p className="py-8 text-center text-sm text-slate-500">
                                            Esta conversación no tiene mensajes.
                                        </p>
                                    ) : (
                                        mensajes.map((mensaje) => {
                                            const esEntrante =
                                                mensaje.direccion ===
                                                "ENTRANTE";
                                            return (
                                                <div
                                                    key={mensaje.id}
                                                    className={`flex ${
                                                        esEntrante
                                                            ? "justify-start"
                                                            : "justify-end"
                                                    }`}
                                                >
                                                    <div
                                                        className={`max-w-[75%] rounded-2xl px-3.5 py-2.5 text-sm ${
                                                            esEntrante
                                                                ? "bg-white/[0.06] text-slate-100"
                                                                : "bg-indigo-500/20 text-indigo-50 ring-1 ring-inset ring-indigo-400/20"
                                                        }`}
                                                    >
                                                        {mensaje.tipo !==
                                                        "TEXTO" &&
                                                        mensaje.tipo !==
                                                            "PLANTILLA" && (
                                                            <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                                                                {mensaje.tipo}
                                                            </p>
                                                        )}
                                                        <p className="whitespace-pre-wrap break-words">
                                                            {mensaje.contenido}
                                                        </p>
                                                        <p
                                                            className={`mt-1 text-right text-[10px] ${
                                                                esEntrante
                                                                    ? "text-slate-500"
                                                                    : "text-indigo-200/70"
                                                            }`}
                                                        >
                                                            {formatoFecha(
                                                                mensaje.creadaEn,
                                                            )}
                                                        </p>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                    <div ref={finChat} />
                                </div>

                                <form
                                    onSubmit={(evento) => void responder(evento)}
                                    className="flex items-center gap-2 border-t border-white/[0.07] p-3"
                                >
                                    <input
                                        value={texto}
                                        onChange={(evento) =>
                                            setTexto(evento.target.value)
                                        }
                                        placeholder="Escribe una respuesta..."
                                        maxLength={4000}
                                        className={`${claseInput} flex-1`}
                                    />
                                    <button
                                        type="submit"
                                        disabled={enviando || !texto.trim()}
                                        className={claseBotonPrimario}
                                        aria-label="Enviar respuesta"
                                    >
                                        {enviando ? (
                                            <LoaderCircle className="size-4 animate-spin" />
                                        ) : (
                                            <Send className="size-4" />
                                        )}
                                    </button>
                                </form>
                            </>
                        )}
                    </Tarjeta>
                </div>
            </section>
        </div>
    );
}
