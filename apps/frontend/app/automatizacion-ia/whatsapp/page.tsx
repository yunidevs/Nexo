"use client";

import {
    Bell,
    CheckCircle2,
    KeyRound,
    Link2,
    LoaderCircle,
    MessageCircle,
    RefreshCcw,
    Send,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/app/lib/api";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";
import {
    apiIa,
    Campo,
    claseBotonPrimario,
    claseBotonSecundario,
    claseInput,
    Esqueleto,
    formatoFecha,
    MensajeError,
    MensajeExito,
    NavegacionIa,
    Tarjeta,
    type ConfiguracionIa,
} from "../ia-comun";

interface CuentaTwilio {
    configurada: boolean;
    origen: "empresa" | "entorno" | "ninguna";
    cuenta: {
        accountSid: string;
        whatsappFrom: string;
        codigoSandbox: string | null;
        entorno: string;
        activa: boolean;
        ultimoError: string | null;
        ultimaVerificacionEn: string | null;
        authTokenEnmascarado: string | null;
    } | null;
    entorno: {
        modo: string;
        accountSidEnmascarado: string | null;
        whatsappFrom: string | null;
        webhookUrl: string | null;
    };
}

const ORIGEN_LABEL: Record<string, string> = {
    empresa: "Cuenta propia de la empresa",
    entorno: "Credenciales globales del servidor (.env)",
    ninguna: "Sin configurar",
};

export default function PaginaWhatsapp() {
    const [cuenta, setCuenta] = useState<CuentaTwilio | null>(null);
    const [configIa, setConfigIa] = useState<ConfiguracionIa | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");

    const [guardando, setGuardando] = useState(false);
    const [verificando, setVerificando] = useState(false);
    const [probando, setProbando] = useState(false);
    const [guardandoNotif, setGuardandoNotif] = useState(false);

    const [formCuenta, setFormCuenta] = useState({
        accountSid: "",
        authToken: "",
        whatsappFrom: "",
        codigoSandbox: "",
        entorno: "sandbox" as "sandbox" | "production",
        activa: true,
    });
    const [telefonoPrueba, setTelefonoPrueba] = useState("");

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const [datosCuenta, datosConfig] = await Promise.all([
                apiRequest("/whatsapp/cuenta") as Promise<CuentaTwilio>,
                apiIa("/configuracion") as Promise<ConfiguracionIa>,
            ]);
            setCuenta(datosCuenta);
            setConfigIa(datosConfig);
            if (datosCuenta.cuenta) {
                setFormCuenta((actual) => ({
                    ...actual,
                    accountSid: datosCuenta.cuenta?.accountSid ?? "",
                    whatsappFrom: datosCuenta.cuenta?.whatsappFrom ?? "",
                    codigoSandbox:
                        datosCuenta.cuenta?.codigoSandbox ?? "",
                    entorno:
                        (datosCuenta.cuenta?.entorno as
                            | "sandbox"
                            | "production") ?? "sandbox",
                    activa: datosCuenta.cuenta?.activa ?? true,
                }));
            }
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo cargar la configuración.",
            );
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        queueMicrotask(() => void cargar());
    }, [cargar]);

    async function guardarCuenta(evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        setGuardando(true);
        setError("");
        setMensaje("");
        try {
            const datos = (await apiRequest("/whatsapp/cuenta", "PUT", {
                accountSid: formCuenta.accountSid,
                whatsappFrom: formCuenta.whatsappFrom,
                codigoSandbox: formCuenta.codigoSandbox || null,
                entorno: formCuenta.entorno,
                activa: formCuenta.activa,
                // El token solo se envía si se escribió uno nuevo.
                ...(formCuenta.authToken
                    ? { authToken: formCuenta.authToken }
                    : {}),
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
            setGuardando(false);
        }
    }

    async function verificar() {
        setVerificando(true);
        setError("");
        setMensaje("");
        try {
            const datos = (await apiRequest(
                "/whatsapp/cuenta/verificar",
                "POST",
                {},
            )) as { ok: boolean; detalle?: string };
            if (datos.ok) {
                setMensaje(datos.detalle ?? "La conexión es correcta.");
            } else {
                setError(
                    datos.detalle ??
                        "No se pudo verificar la conexión con Twilio.",
                );
            }
            await cargar();
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo verificar la conexión.",
            );
        } finally {
            setVerificando(false);
        }
    }

    async function probarEnvio() {
        if (!telefonoPrueba.trim()) {
            setError("Indica el número que recibirá el mensaje de prueba.");
            return;
        }
        setProbando(true);
        setError("");
        setMensaje("");
        try {
            const datos = (await apiRequest(
                "/whatsapp/cuenta/probar",
                "POST",
                { telefono: telefonoPrueba.trim() },
            )) as { ok: boolean; detalle?: string };
            if (datos.ok) {
                setMensaje(
                    datos.detalle ??
                        "Mensaje de prueba enviado. Revisa WhatsApp.",
                );
            } else {
                setError(
                    datos.detalle ??
                        "Twilio rechazó el mensaje de prueba.",
                );
            }
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo enviar la prueba.",
            );
        } finally {
            setProbando(false);
        }
    }

    async function alternarNotificaciones() {
        if (!configIa) return;
        setGuardandoNotif(true);
        setError("");
        setMensaje("");
        try {
            const datos = (await apiIa("/configuracion", "PATCH", {
                notificarCambiosPedido: !configIa.notificarCambiosPedido,
            })) as ConfiguracionIa;
            setConfigIa(datos);
            setMensaje(
                datos.notificarCambiosPedido
                    ? "Notificaciones de pedidos activadas."
                    : "Notificaciones de pedidos desactivadas.",
            );
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo actualizar la preferencia.",
            );
        } finally {
            setGuardandoNotif(false);
        }
    }

    return (
        <div className="mx-auto w-full max-w-4xl">
            <section className="pt-2">
                <EncabezadoPagina
                    kicker="Nexo AI Automation"
                    titulo="WhatsApp para pedidos"
                    descripcion="Notificaciones automáticas por WhatsApp vía Twilio: confirmación de pago, preparación, envío, entrega y cancelación. No requiere Meta for Developers."
                />
                <div className="mt-4">
                    <NavegacionIa />
                </div>

                {cargando ? (
                    <div className="mt-6">
                        <Esqueleto />
                    </div>
                ) : (
                    <div className="mt-6 space-y-5">
                        {/* Estado de la conexión */}
                        <Tarjeta>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <span
                                        className={`flex size-11 items-center justify-center rounded-xl ${
                                            cuenta?.configurada
                                                ? "bg-emerald-400/10 text-emerald-300"
                                                : "bg-amber-400/10 text-amber-300"
                                        }`}
                                    >
                                        {cuenta?.configurada ? (
                                            <CheckCircle2 className="size-5" />
                                        ) : (
                                            <Link2 className="size-5" />
                                        )}
                                    </span>
                                    <div>
                                        <h2 className="font-semibold text-foreground">
                                            Estado de la conexión
                                        </h2>
                                        <p className="mt-1 text-xs text-slate-500">
                                            {ORIGEN_LABEL[cuenta?.origen ?? "ninguna"]}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => void verificar()}
                                    disabled={verificando || !cuenta?.configurada}
                                    className={claseBotonSecundario}
                                >
                                    {verificando ? (
                                        <LoaderCircle className="size-4 animate-spin" />
                                    ) : (
                                        <RefreshCcw className="size-4" />
                                    )}
                                    Verificar conexión
                                </button>
                            </div>
                            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                                <div>
                                    <dt className="text-xs text-slate-500">
                                        Número emisor
                                    </dt>
                                    <dd className="mt-0.5 text-slate-300">
                                        {cuenta?.cuenta?.whatsappFrom ??
                                            cuenta?.entorno.whatsappFrom ??
                                            "—"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-slate-500">
                                        Entorno
                                    </dt>
                                    <dd className="mt-0.5 text-slate-300">
                                        {cuenta?.cuenta?.entorno ??
                                            cuenta?.entorno.modo ??
                                            "sandbox"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-slate-500">
                                        Última verificación
                                    </dt>
                                    <dd className="mt-0.5 text-slate-300">
                                        {formatoFecha(
                                            cuenta?.cuenta
                                                ?.ultimaVerificacionEn,
                                        )}
                                    </dd>
                                </div>
                            </dl>
                            {cuenta?.cuenta?.ultimoError ? (
                                <p className="mt-3 rounded-lg bg-rose-500/10 p-3 text-sm text-rose-300">
                                    {cuenta.cuenta.ultimoError}
                                </p>
                            ) : null}
                            {cuenta?.entorno.webhookUrl ? (
                                <p className="mt-3 text-xs text-slate-500">
                                    Webhook configurado:{" "}
                                    <code className="text-indigo-300">
                                        {cuenta.entorno.webhookUrl}
                                    </code>
                                </p>
                            ) : null}
                        </Tarjeta>

                        {/* Preferencia de notificaciones */}
                        <Tarjeta>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <span className="flex size-11 items-center justify-center rounded-xl bg-sky-400/10 text-sky-300">
                                        <Bell className="size-5" />
                                    </span>
                                    <div>
                                        <h2 className="font-semibold text-foreground">
                                            Notificaciones de pedidos
                                        </h2>
                                        <p className="mt-1 text-xs text-slate-500">
                                            Avisar al cliente por WhatsApp en
                                            pago confirmado, preparación,
                                            envío, entrega y cancelación.
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => void alternarNotificaciones()}
                                    disabled={guardandoNotif || !configIa}
                                    className={
                                        configIa?.notificarCambiosPedido
                                            ? claseBotonPrimario
                                            : claseBotonSecundario
                                    }
                                >
                                    {guardandoNotif && (
                                        <LoaderCircle className="size-4 animate-spin" />
                                    )}
                                    {configIa?.notificarCambiosPedido
                                        ? "Activadas"
                                        : "Desactivadas"}
                                </button>
                            </div>
                        </Tarjeta>

                        {/* Credenciales Twilio */}
                        <form onSubmit={(e) => void guardarCuenta(e)} className="space-y-5">
                            <Tarjeta>
                                <div className="flex items-center gap-3">
                                    <span className="flex size-11 items-center justify-center rounded-xl bg-indigo-400/10 text-indigo-300">
                                        <KeyRound className="size-5" />
                                    </span>
                                    <div>
                                        <h2 className="font-semibold text-foreground">
                                            Credenciales de Twilio
                                        </h2>
                                        <p className="mt-1 text-xs text-slate-500">
                                            Se guardan cifradas en la base de
                                            datos. Si las dejas vacías se usan
                                            las variables TWILIO_* del servidor.
                                        </p>
                                    </div>
                                </div>

                                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                                    <Campo
                                        etiqueta="Account SID"
                                        ayuda="Empieza por AC… (consola de Twilio)."
                                    >
                                        <input
                                            value={formCuenta.accountSid}
                                            onChange={(e) =>
                                                setFormCuenta((a) => ({
                                                    ...a,
                                                    accountSid: e.target.value,
                                                }))
                                            }
                                            maxLength={60}
                                            placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                                            className={claseInput}
                                        />
                                    </Campo>
                                    <Campo
                                        etiqueta="Auth Token"
                                        ayuda={
                                            cuenta?.cuenta?.authTokenEnmascarado
                                                ? `Guardado (${cuenta.cuenta.authTokenEnmascarado}). Escribe uno nuevo solo si quieres reemplazarlo.`
                                                : "Token de autenticación de Twilio."
                                        }
                                    >
                                        <input
                                            type="password"
                                            value={formCuenta.authToken}
                                            onChange={(e) =>
                                                setFormCuenta((a) => ({
                                                    ...a,
                                                    authToken: e.target.value,
                                                }))
                                            }
                                            maxLength={200}
                                            autoComplete="off"
                                            className={claseInput}
                                        />
                                    </Campo>
                                    <Campo
                                        etiqueta="Número emisor"
                                        ayuda="Formato whatsapp:+1… o E.164."
                                    >
                                        <input
                                            value={formCuenta.whatsappFrom}
                                            onChange={(e) =>
                                                setFormCuenta((a) => ({
                                                    ...a,
                                                    whatsappFrom: e.target.value,
                                                }))
                                            }
                                            maxLength={40}
                                            placeholder="whatsapp:+17372508034"
                                            className={claseInput}
                                        />
                                    </Campo>
                                    <Campo
                                        etiqueta="Entorno"
                                        ayuda="Sandbox usa las plantillas preaprobadas de Twilio; producción usa tus plantillas aprobadas."
                                    >
                                        <select
                                            value={formCuenta.entorno}
                                            onChange={(e) =>
                                                setFormCuenta((a) => ({
                                                    ...a,
                                                    entorno: e.target.value as
                                                        | "sandbox"
                                                        | "production",
                                                }))
                                            }
                                            className={claseInput}
                                        >
                                            <option value="sandbox">
                                                Sandbox (pruebas)
                                            </option>
                                            <option value="production">
                                                Producción
                                            </option>
                                        </select>
                                    </Campo>
                                    <Campo
                                        etiqueta="Código Sandbox"
                                        ayuda="Opcional: código de unión del Sandbox de Twilio."
                                    >
                                        <input
                                            value={formCuenta.codigoSandbox}
                                            onChange={(e) =>
                                                setFormCuenta((a) => ({
                                                    ...a,
                                                    codigoSandbox: e.target.value,
                                                }))
                                            }
                                            maxLength={60}
                                            className={claseInput}
                                        />
                                    </Campo>
                                    <div className="flex items-end pb-1">
                                        <label className="flex items-center gap-2 text-sm text-slate-300">
                                            <input
                                                type="checkbox"
                                                checked={formCuenta.activa}
                                                onChange={(e) =>
                                                    setFormCuenta((a) => ({
                                                        ...a,
                                                        activa: e.target.checked,
                                                    }))
                                                }
                                                className="size-4 accent-indigo-500"
                                            />
                                            Cuenta activa
                                        </label>
                                    </div>
                                </div>
                            </Tarjeta>

                            {/* Mensaje de prueba */}
                            <Tarjeta>
                                <div className="flex items-center gap-3">
                                    <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300">
                                        <Send className="size-5" />
                                    </span>
                                    <div>
                                        <h2 className="font-semibold text-foreground">
                                            Mensaje de prueba
                                        </h2>
                                        <p className="mt-1 text-xs text-slate-500">
                                            Envía un WhatsApp real al número que
                                            indiques con las credenciales
                                            actuales.
                                        </p>
                                    </div>
                                </div>
                                <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
                                    <div className="flex-1">
                                        <Campo etiqueta="Teléfono destino">
                                            <input
                                                value={telefonoPrueba}
                                                onChange={(e) =>
                                                    setTelefonoPrueba(
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="095 227 806 o +59895227806"
                                                maxLength={30}
                                                className={claseInput}
                                            />
                                        </Campo>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => void probarEnvio()}
                                        disabled={probando}
                                        className={claseBotonSecundario}
                                    >
                                        {probando ? (
                                            <LoaderCircle className="size-4 animate-spin" />
                                        ) : (
                                            <MessageCircle className="size-4" />
                                        )}
                                        Enviar prueba
                                    </button>
                                </div>
                            </Tarjeta>

                            <MensajeError texto={error} />
                            <MensajeExito texto={mensaje} />

                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <Link
                                    href="/whatsapp"
                                    className="text-sm text-indigo-300 hover:underline"
                                >
                                    Ver bandeja de conversaciones y errores de envío →
                                </Link>
                                <button
                                    type="submit"
                                    disabled={guardando}
                                    className={claseBotonPrimario}
                                >
                                    {guardando && (
                                        <LoaderCircle className="size-4 animate-spin" />
                                    )}
                                    Guardar credenciales
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </section>
        </div>
    );
}
