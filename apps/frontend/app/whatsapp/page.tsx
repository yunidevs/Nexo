"use client";

import {
    ArrowLeft,
    Check,
    CheckCheck,
    CircleAlert,
    LoaderCircle,
    MessageCircle,
    Search,
    Send,
    Settings2,
    UserRound,
} from "lucide-react";
import Link from "next/link";
import {
    type FormEvent,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";
import { apiRequest } from "@/app/lib/api";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";

interface ClienteResumen {
    id: string;
    nombre: string;
    correo: string | null;
}

interface ConversacionWhatsapp {
    id: string;
    telefono: string;
    ultimoMensaje: string | null;
    ultimoMensajeEn: string | null;
    noLeidos: number;
    estado: string;
    creadaEn: string;
    cliente: ClienteResumen | null;
    mensajes?: MensajeWhatsapp[];
}

interface MensajeWhatsapp {
    id: string;
    direccion: "ENTRANTE" | "SALIENTE";
    tipo: string;
    cuerpo: string;
    estado: string;
    codigoError: string | null;
    errorMensaje: string | null;
    twilioMessageSid: string | null;
    mediaUrl: string | null;
    creadaEn: string;
}

interface CuentaTwilio {
    configurada: boolean;
    origen: "empresa" | "entorno" | "ninguna";
    cuenta: {
        accountSid: string;
        whatsappFrom: string;
        codigoSandbox: string | null;
        activa: boolean;
        ultimoError: string | null;
        ultimaVerificacionEn: string | null;
        authTokenEnmascarado: string | null;
    } | null;
    entorno: {
        accountSidEnmascarado: string | null;
        whatsappFrom: string | null;
        webhookUrl: string | null;
    };
}

interface RespuestaPaginada {
    datos: ConversacionWhatsapp[];
    paginacion: { pagina: number; limite: number; total: number; totalPaginas: number };
}

const claseEntrada =
    "h-10 w-full rounded-lg border border-white/10 bg-background px-3 text-sm text-foreground outline-none placeholder:text-slate-500 focus:border-indigo-400/70";
const claseBotonPrimario =
    "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 text-sm font-medium text-white transition hover:bg-indigo-400 disabled:opacity-50";
const claseBotonSecundario =
    "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-300 transition hover:bg-white/[0.05] disabled:opacity-50";

function formatoHora(iso: string | null): string {
    if (!iso) return "";
    const fecha = new Date(iso);
    const hoy = new Date();
    const mismoDia = fecha.toDateString() === hoy.toDateString();
    return mismoDia
        ? fecha.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })
        : fecha.toLocaleDateString("es", { day: "2-digit", month: "2-digit" });
}

function IconoEstado({ estado }: { estado: string }) {
    switch (estado) {
        case "ENTREGADO":
        case "LEIDO":
            return (
                <CheckCheck
                    className={`size-3.5 ${estado === "LEIDO" ? "text-sky-400" : "text-slate-500"}`}
                />
            );
        case "FALLIDO":
            return <CircleAlert className="size-3.5 text-rose-400" />;
        default:
            return <Check className="size-3.5 text-slate-500" />;
    }
}

export default function PaginaWhatsapp() {
    const [busqueda, setBusqueda] = useState("");
    const [termino, setTermino] = useState("");
    const [lista, setLista] = useState<ConversacionWhatsapp[]>([]);
    const [seleccionada, setSeleccionada] = useState<string | null>(null);
    const [conversacion, setConversacion] =
        useState<ConversacionWhatsapp | null>(null);
    const [cargandoLista, setCargandoLista] = useState(true);
    const [cargandoChat, setCargandoChat] = useState(false);
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");
    const [enviando, setEnviando] = useState(false);
    const [cuenta, setCuenta] = useState<CuentaTwilio | null>(null);
    const [mostrarConfig, setMostrarConfig] = useState(false);
    const finChat = useRef<HTMLDivElement>(null);

    // Formulario de cuenta Twilio
    const [formCuenta, setFormCuenta] = useState({
        accountSid: "",
        authToken: "",
        whatsappFrom: "",
        codigoSandbox: "",
        activa: true,
    });
    const [guardandoCuenta, setGuardandoCuenta] = useState(false);
    const [verificando, setVerificando] = useState(false);
    const [resultadoVerificacion, setResultadoVerificacion] = useState<{
        ok: boolean;
        detalle: string;
    } | null>(null);

    const cargarLista = useCallback(async () => {
        try {
            const params = new URLSearchParams({ limite: "30" });
            if (termino.trim()) params.set("busqueda", termino.trim());
            const datos = (await apiRequest(
                `/whatsapp/conversaciones?${params.toString()}`,
            )) as RespuestaPaginada;
            setLista(datos.datos);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudieron cargar las conversaciones.",
            );
        } finally {
            setCargandoLista(false);
        }
    }, [termino]);

    const cargarConversacion = useCallback(async (id: string) => {
        setCargandoChat(true);
        try {
            const datos = (await apiRequest(
                `/whatsapp/conversaciones/${id}`,
            )) as ConversacionWhatsapp;
            setConversacion(datos);
            if (datos.noLeidos > 0) {
                void apiRequest(`/whatsapp/conversaciones/${id}/leida`, "POST", {});
                setLista((actuales) =>
                    actuales.map((c) =>
                        c.id === id ? { ...c, noLeidos: 0 } : c,
                    ),
                );
            }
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

    const cargarCuenta = useCallback(async () => {
        try {
            const datos = (await apiRequest("/whatsapp/cuenta")) as CuentaTwilio;
            setCuenta(datos);
            if (datos.cuenta) {
                setFormCuenta((actual) => ({
                    ...actual,
                    accountSid: datos.cuenta?.accountSid ?? actual.accountSid,
                    whatsappFrom:
                        datos.cuenta?.whatsappFrom ?? actual.whatsappFrom,
                    codigoSandbox:
                        datos.cuenta?.codigoSandbox ?? actual.codigoSandbox,
                    activa: datos.cuenta?.activa ?? actual.activa,
                }));
            }
        } catch {
            // La configuración es best-effort; el resto de la página sigue.
        }
    }, []);

    useEffect(() => {
        queueMicrotask(() => void cargarLista());
        queueMicrotask(() => void cargarCuenta());
    }, [cargarLista, cargarCuenta]);

    useEffect(() => {
        if (!seleccionada) return;
        queueMicrotask(() => void cargarConversacion(seleccionada));
        const intervalo = setInterval(
            () => void cargarConversacion(seleccionada),
            8000,
        );
        return () => clearInterval(intervalo);
    }, [seleccionada, cargarConversacion]);

    useEffect(() => {
        finChat.current?.scrollIntoView({ behavior: "smooth" });
    }, [conversacion?.mensajes?.length]);

    async function enviar(evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        if (!seleccionada || !mensaje.trim() || enviando) return;
        setEnviando(true);
        setError("");
        try {
            await apiRequest(
                `/whatsapp/conversaciones/${seleccionada}/mensajes`,
                "POST",
                { cuerpo: mensaje.trim() },
            );
            setMensaje("");
            await cargarConversacion(seleccionada);
            await cargarLista();
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo enviar el mensaje.",
            );
        } finally {
            setEnviando(false);
        }
    }

    async function guardarCuenta(evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        setGuardandoCuenta(true);
        setError("");
        setMensaje("");
        try {
            const datos = (await apiRequest("/whatsapp/cuenta", "PUT", {
                accountSid: formCuenta.accountSid,
                ...(formCuenta.authToken
                    ? { authToken: formCuenta.authToken }
                    : {}),
                whatsappFrom: formCuenta.whatsappFrom,
                codigoSandbox: formCuenta.codigoSandbox || null,
                activa: formCuenta.activa,
            })) as CuentaTwilio;
            setCuenta(datos);
            setFormCuenta((actual) => ({ ...actual, authToken: "" }));
            setMensaje("La cuenta de Twilio se guardó correctamente.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo guardar la cuenta.",
            );
        } finally {
            setGuardandoCuenta(false);
        }
    }

    async function verificarCuenta() {
        setVerificando(true);
        setResultadoVerificacion(null);
        try {
            const datos = (await apiRequest(
                "/whatsapp/cuenta/verificar",
                "POST",
                {},
            )) as { ok: boolean; detalle: string };
            setResultadoVerificacion(datos);
            await cargarCuenta();
        } catch (err) {
            setResultadoVerificacion({
                ok: false,
                detalle:
                    err instanceof Error
                        ? err.message
                        : "No se pudo verificar la cuenta.",
            });
        } finally {
            setVerificando(false);
        }
    }

    async function cambiarEstado(estado: string) {
        if (!conversacion) return;
        try {
            await apiRequest(
                `/whatsapp/conversaciones/${conversacion.id}`,
                "PATCH",
                { estado },
            );
            setConversacion({ ...conversacion, estado });
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo actualizar la conversación.",
            );
        }
    }

    const webhooks = cuenta?.entorno.webhookUrl
        ? {
              webhook:
                  cuenta.entorno.webhookUrl.replace(/\/webhook.*$/, "") +
                  "/webhook",
              estado:
                  cuenta.entorno.webhookUrl.replace(/\/webhook.*$/, "") +
                  "/status",
          }
        : null;

    return (
        <div className="mx-auto flex h-[calc(100vh-8rem)] w-full max-w-7xl flex-col">
            <EncabezadoPagina
                kicker="Comunicación"
                titulo="WhatsApp"
                descripcion="Bandeja de entrada y salida de WhatsApp vía Twilio. Los mensajes también alimentan al asistente IA cuando está activo."
            />
            <div className="mt-3 flex justify-end">
                <button
                    type="button"
                    onClick={() => setMostrarConfig((v) => !v)}
                    className={claseBotonSecundario}
                >
                    <Settings2 className="size-4" />
                    {mostrarConfig ? "Ocultar ajustes" : "Ajustes de Twilio"}
                </button>
            </div>

            {mostrarConfig && cuenta && (
                <section className="mt-4 rounded-2xl border border-white/[0.08] bg-surface p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="font-semibold text-foreground">
                                Cuenta de Twilio
                            </h2>
                            <p className="mt-1 text-xs text-slate-500">
                                {cuenta.origen === "empresa"
                                    ? "Credenciales propias de la empresa (cifradas en BD)."
                                    : cuenta.origen === "entorno"
                                      ? "Usando las credenciales globales del servidor (TWILIO_*)."
                                      : "Sin credenciales configuradas."}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => void verificarCuenta()}
                            disabled={verificando || !cuenta.configurada}
                            className={claseBotonSecundario}
                        >
                            {verificando && (
                                <LoaderCircle className="size-4 animate-spin" />
                            )}
                            Verificar conexión
                        </button>
                    </div>
                    {resultadoVerificacion && (
                        <p
                            className={`mt-3 text-sm ${
                                resultadoVerificacion.ok
                                    ? "text-emerald-300"
                                    : "text-rose-300"
                            }`}
                        >
                            {resultadoVerificacion.detalle}
                        </p>
                    )}
                    {cuenta.cuenta?.ultimoError && (
                        <p className="mt-2 text-xs text-rose-300/80">
                            Último error: {cuenta.cuenta.ultimoError}
                        </p>
                    )}
                    <form
                        onSubmit={(e) => void guardarCuenta(e)}
                        className="mt-4 grid gap-3 sm:grid-cols-2"
                    >
                        <input
                            className={claseEntrada}
                            placeholder="Account SID (AC…)"
                            value={formCuenta.accountSid}
                            onChange={(e) =>
                                setFormCuenta((f) => ({
                                    ...f,
                                    accountSid: e.target.value,
                                }))
                            }
                        />
                        <input
                            className={claseEntrada}
                            type="password"
                            placeholder={
                                cuenta.cuenta?.authTokenEnmascarado
                                    ? `Auth Token ${cuenta.cuenta.authTokenEnmascarado} (vacío = conservar)`
                                    : "Auth Token"
                            }
                            value={formCuenta.authToken}
                            onChange={(e) =>
                                setFormCuenta((f) => ({
                                    ...f,
                                    authToken: e.target.value,
                                }))
                            }
                        />
                        <input
                            className={claseEntrada}
                            placeholder="Remitente, ej. whatsapp:+17372508034"
                            value={formCuenta.whatsappFrom}
                            onChange={(e) =>
                                setFormCuenta((f) => ({
                                    ...f,
                                    whatsappFrom: e.target.value,
                                }))
                            }
                        />
                        <input
                            className={claseEntrada}
                            placeholder="Código Sandbox (join code)"
                            value={formCuenta.codigoSandbox}
                            onChange={(e) =>
                                setFormCuenta((f) => ({
                                    ...f,
                                    codigoSandbox: e.target.value,
                                }))
                            }
                        />
                        <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-2">
                            <input
                                type="checkbox"
                                checked={formCuenta.activa}
                                onChange={(e) =>
                                    setFormCuenta((f) => ({
                                        ...f,
                                        activa: e.target.checked,
                                    }))
                                }
                                className="size-4 accent-indigo-500"
                            />
                            Cuenta activa
                        </label>
                        <div className="sm:col-span-2">
                            <button
                                type="submit"
                                disabled={guardandoCuenta}
                                className={claseBotonPrimario}
                            >
                                {guardandoCuenta && (
                                    <LoaderCircle className="size-4 animate-spin" />
                                )}
                                Guardar cuenta
                            </button>
                        </div>
                    </form>
                    {webhooks && (
                        <div className="mt-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-xs text-slate-400">
                            <p className="font-medium text-slate-300">
                                URLs para configurar en Twilio Console
                            </p>
                            <p className="mt-1 font-mono break-all">
                                WHEN A MESSAGE COMES IN → {webhooks.webhook}
                            </p>
                            <p className="mt-1 font-mono break-all">
                                STATUS CALLBACK URL → {webhooks.estado}
                            </p>
                            <p className="mt-2 text-slate-500">
                                En local necesitas un túnel HTTPS público
                                (ngrok) y definir TWILIO_WEBHOOK_URL con la URL
                                del túnel para que la firma se valide.
                            </p>
                        </div>
                    )}
                </section>
            )}

            {error && (
                <p className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                    {error}
                </p>
            )}
            {mensaje && (
                <p className="mt-3 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
                    {mensaje}
                </p>
            )}

            <div className="mt-4 flex min-h-0 flex-1 gap-4">
                {/* Lista de conversaciones */}
                <aside className={`flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-surface md:w-80 ${seleccionada ? "max-md:hidden" : ""}`}>
                    <div className="border-b border-white/[0.06] p-3">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
                            <input
                                className={`${claseEntrada} pl-9`}
                                placeholder="Buscar por nombre o teléfono…"
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") setTermino(busqueda);
                                }}
                            />
                        </div>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {cargandoLista ? (
                            <div className="space-y-3 p-4">
                                {[0, 1, 2, 3].map((i) => (
                                    <div
                                        key={i}
                                        className="h-14 animate-pulse rounded-xl bg-white/[0.04]"
                                    />
                                ))}
                            </div>
                        ) : lista.length === 0 ? (
                            <p className="p-6 text-center text-sm text-slate-500">
                                No hay conversaciones todavía.
                            </p>
                        ) : (
                            <ul className="divide-y divide-white/[0.05]">
                                {lista.map((c) => (
                                    <li key={c.id}>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSeleccionada(c.id)
                                            }
                                            className={`flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-white/[0.03] ${
                                                seleccionada === c.id
                                                    ? "bg-indigo-500/10"
                                                    : ""
                                            }`}
                                        >
                                            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-300">
                                                <UserRound className="size-5" />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-center justify-between gap-2">
                                                    <span className="truncate text-sm font-medium text-foreground">
                                                        {c.cliente?.nombre ??
                                                            c.telefono}
                                                    </span>
                                                    <span className="shrink-0 text-[11px] text-slate-500">
                                                        {formatoHora(
                                                            c.ultimoMensajeEn,
                                                        )}
                                                    </span>
                                                </span>
                                                <span className="mt-0.5 flex items-center justify-between gap-2">
                                                    <span className="truncate text-xs text-slate-500">
                                                        {c.ultimoMensaje ??
                                                            "Sin mensajes"}
                                                    </span>
                                                    {c.noLeidos > 0 && (
                                                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-[11px] font-semibold text-white">
                                                            {c.noLeidos}
                                                        </span>
                                                    )}
                                                </span>
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </aside>

                {/* Ventana de conversación */}
                <section className={`${seleccionada ? "flex" : "hidden"} min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-surface md:flex`}>
                    {!conversacion ? (
                        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-slate-500">
                            <MessageCircle className="size-10 opacity-40" />
                            <p className="text-sm">
                                Selecciona una conversación para ver el historial.
                            </p>
                        </div>
                    ) : (
                        <>
                            <header className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3">
                                <div className="flex min-w-0 items-center gap-3">
                                    <button
                                        type="button"
                                        className="text-slate-400 md:hidden"
                                        onClick={() => setSeleccionada(null)}
                                        aria-label="Volver"
                                    >
                                        <ArrowLeft className="size-5" />
                                    </button>
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-foreground">
                                            {conversacion.cliente?.nombre ??
                                                conversacion.telefono}
                                        </p>
                                        <p className="truncate text-xs text-slate-500">
                                            {conversacion.telefono}
                                            {conversacion.cliente && (
                                                <>
                                                    {" · "}
                                                    <Link
                                                        href={`/clientes/${conversacion.cliente.id}`}
                                                        className="text-indigo-300 hover:underline"
                                                    >
                                                        Ver ficha del cliente
                                                    </Link>
                                                </>
                                            )}
                                        </p>
                                    </div>
                                </div>
                                <select
                                    value={conversacion.estado}
                                    onChange={(e) =>
                                        void cambiarEstado(e.target.value)
                                    }
                                    className="h-8 rounded-lg border border-white/10 bg-background px-2 text-xs text-foreground"
                                >
                                    <option value="ABIERTA">Abierta</option>
                                    <option value="CERRADA">Cerrada</option>
                                    <option value="ARCHIVADA">
                                        Archivada
                                    </option>
                                </select>
                            </header>

                            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                                {cargandoChat && !conversacion.mensajes ? (
                                    <p className="py-8 text-center text-sm text-slate-500">
                                        Cargando mensajes…
                                    </p>
                                ) : (conversacion.mensajes ?? []).length ===
                                  0 ? (
                                    <p className="py-8 text-center text-sm text-slate-500">
                                        Esta conversación no tiene mensajes.
                                    </p>
                                ) : (
                                    (conversacion.mensajes ?? []).map((m) => {
                                        const entrante =
                                            m.direccion === "ENTRANTE";
                                        return (
                                            <div
                                                key={m.id}
                                                className={`flex ${entrante ? "justify-start" : "justify-end"}`}
                                            >
                                                <div
                                                    className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm ${
                                                        entrante
                                                            ? "rounded-bl-sm bg-white/[0.07] text-slate-100"
                                                            : "rounded-br-sm bg-indigo-500/90 text-white"
                                                    }`}
                                                >
                                                    <p className="whitespace-pre-wrap break-words">
                                                        {m.cuerpo}
                                                    </p>
                                                    <p
                                                        className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                                            entrante
                                                                ? "text-slate-400"
                                                                : "text-indigo-100/80"
                                                        }`}
                                                    >
                                                        {formatoHora(m.creadaEn)}
                                                        {!entrante && (
                                                            <IconoEstado
                                                                estado={
                                                                    m.estado
                                                                }
                                                            />
                                                        )}
                                                    </p>
                                                    {m.estado ===
                                                        "FALLIDO" &&
                                                        m.errorMensaje && (
                                                            <p className="mt-1 text-[10px] text-rose-300">
                                                                {m.errorMensaje}
                                                                {m.codigoError
                                                                    ? ` (${m.codigoError})`
                                                                    : ""}
                                                            </p>
                                                        )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                                <div ref={finChat} />
                            </div>

                            <form
                                onSubmit={(e) => void enviar(e)}
                                className="flex items-center gap-2 border-t border-white/[0.06] p-3"
                            >
                                <input
                                    className={`${claseEntrada} flex-1`}
                                    placeholder="Escribe un mensaje…"
                                    value={mensaje}
                                    onChange={(e) =>
                                        setMensaje(e.target.value)
                                    }
                                    maxLength={4000}
                                />
                                <button
                                    type="submit"
                                    disabled={enviando || !mensaje.trim()}
                                    className={claseBotonPrimario}
                                    aria-label="Enviar"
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
                </section>
            </div>
        </div>
    );
}
