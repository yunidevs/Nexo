"use client";

import {
    KeyRound,
    LoaderCircle,
    MessageCircle,
    RefreshCcw,
    ShieldCheck,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { EncabezadoPagina } from "@/app/components/encabezado-pagina";
import {
    apiIa,
    Campo,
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
    type CuentaWhatsappIa,
} from "../ia-comun";

function esCuenta(valor: unknown): valor is CuentaWhatsappIa {
    return (
        typeof valor === "object" &&
        valor !== null &&
        "configurada" in valor &&
        "estado" in valor
    );
}

export default function PaginaWhatsapp() {
    const [cuenta, setCuenta] = useState<CuentaWhatsappIa | null>(null);
    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [verificando, setVerificando] = useState(false);
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");

    const [phoneNumberId, setPhoneNumberId] = useState("");
    const [wabaId, setWabaId] = useState("");
    const [numeroTelefono, setNumeroTelefono] = useState("");
    const [accessToken, setAccessToken] = useState("");
    const [appSecret, setAppSecret] = useState("");
    const [verifyToken, setVerifyToken] = useState("");

    const cargar = useCallback(async () => {
        setCargando(true);
        setError("");
        try {
            const datos = await apiIa("/whatsapp");
            if (!esCuenta(datos)) {
                throw new Error("La API devolvió datos no válidos.");
            }
            setCuenta(datos);
            setPhoneNumberId(datos.phoneNumberId ?? "");
            setWabaId(datos.wabaId ?? "");
            setNumeroTelefono(datos.numeroTelefono ?? "");
            setVerifyToken(datos.verifyToken ?? "");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo cargar la cuenta de WhatsApp.",
            );
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        queueMicrotask(() => void cargar());
    }, [cargar]);

    async function guardar(evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        setGuardando(true);
        setError("");
        setMensaje("");
        try {
            const datos = await apiIa("/whatsapp", "PUT", {
                phoneNumberId,
                wabaId: wabaId || null,
                numeroTelefono: numeroTelefono || null,
                // Los secretos solo se envían si el usuario escribió uno nuevo.
                ...(accessToken ? { accessToken } : {}),
                ...(appSecret ? { appSecret } : {}),
                verifyToken: verifyToken || null,
            });
            if (esCuenta(datos)) setCuenta(datos);
            setAccessToken("");
            setAppSecret("");
            setMensaje("Las credenciales de WhatsApp se guardaron.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudieron guardar las credenciales.",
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
            const datos = (await apiIa("/whatsapp/verificar", "POST")) as {
                ok: boolean;
                detalle?: string;
            };
            if (datos.ok) {
                setMensaje(
                    datos.detalle ??
                        "La conexión con WhatsApp es correcta.",
                );
            } else {
                setError(
                    datos.detalle ??
                        "No se pudo verificar la conexión con WhatsApp.",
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

    async function generarToken() {
        setError("");
        setMensaje("");
        try {
            const datos = (await apiIa(
                "/whatsapp/verify-token",
                "POST",
            )) as { verifyToken: string };
            setVerifyToken(datos.verifyToken);
            setMensaje(
                "Token de verificación generado. Guárdalo para configurarlo en Meta.",
            );
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "No se pudo generar el token.",
            );
        }
    }

    return (
        <div className="mx-auto w-full max-w-4xl">
            <section className="pt-2">
                <EncabezadoPagina
                    kicker="Nexo AI Automation"
                    titulo="Conexión de WhatsApp"
                    descripcion="Vincula el número de WhatsApp Business con el asistente. Las credenciales se guardan cifradas y nunca se muestran completas."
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
                        <Tarjeta>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300">
                                        <MessageCircle className="size-5" />
                                    </span>
                                    <div>
                                        <h2 className="font-semibold text-foreground">
                                            Estado de la conexión
                                        </h2>
                                        <p className="mt-1 text-xs text-slate-500">
                                            {cuenta?.numeroTelefono ??
                                                "Sin número configurado"}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    {cuenta ? (
                                        <EtiquetaEstado estado={cuenta.estado} />
                                    ) : null}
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
                            </div>
                            {cuenta?.ultimoError ? (
                                <p className="mt-3 text-sm text-rose-300">
                                    {cuenta.ultimoError}
                                </p>
                            ) : null}
                            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                                <div>
                                    <dt className="text-xs text-slate-500">
                                        Último mensaje recibido
                                    </dt>
                                    <dd className="mt-0.5 text-slate-300">
                                        {formatoFecha(cuenta?.ultimoMensajeEn)}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-slate-500">
                                        Webhook verificado
                                    </dt>
                                    <dd className="mt-0.5 text-slate-300">
                                        {formatoFecha(
                                            cuenta?.webhookVerificadoEn,
                                        )}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-slate-500">
                                        Token de acceso
                                    </dt>
                                    <dd className="mt-0.5 text-slate-300">
                                        {cuenta?.tokenEnmascarado || "—"}
                                    </dd>
                                </div>
                            </dl>
                        </Tarjeta>

                        <form
                            onSubmit={(evento) => void guardar(evento)}
                            className="space-y-5"
                        >
                            <Tarjeta>
                                <div className="flex items-center gap-3">
                                    <span className="flex size-11 items-center justify-center rounded-xl bg-indigo-400/10 text-indigo-300">
                                        <KeyRound className="size-5" />
                                    </span>
                                    <div>
                                        <h2 className="font-semibold text-foreground">
                                            Credenciales de la API
                                        </h2>
                                        <p className="mt-1 text-xs text-slate-500">
                                            Obtén estos datos en Meta for
                                            Developers → WhatsApp → API
                                            Setup.
                                        </p>
                                    </div>
                                </div>

                                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                                    <Campo
                                        etiqueta="Phone Number ID"
                                        ayuda="Identificador del número emisor."
                                    >
                                        <input
                                            required
                                            value={phoneNumberId}
                                            onChange={(evento) =>
                                                setPhoneNumberId(
                                                    evento.target.value,
                                                )
                                            }
                                            maxLength={40}
                                            className={claseInput}
                                        />
                                    </Campo>
                                    <Campo
                                        etiqueta="WABA ID"
                                        ayuda="Identificador de la cuenta de WhatsApp Business (opcional)."
                                    >
                                        <input
                                            value={wabaId}
                                            onChange={(evento) =>
                                                setWabaId(evento.target.value)
                                            }
                                            maxLength={40}
                                            className={claseInput}
                                        />
                                    </Campo>
                                    <Campo
                                        etiqueta="Número de teléfono"
                                        ayuda="Formato internacional, ej.: 59899123456."
                                    >
                                        <input
                                            value={numeroTelefono}
                                            onChange={(evento) =>
                                                setNumeroTelefono(
                                                    evento.target.value,
                                                )
                                            }
                                            maxLength={20}
                                            placeholder="59899123456"
                                            className={claseInput}
                                        />
                                    </Campo>
                                    <Campo
                                        etiqueta="Access Token"
                                        ayuda={
                                            cuenta?.tokenEnmascarado
                                                ? `Guardado (${cuenta.tokenEnmascarado}). Escribe uno nuevo solo si quieres reemplazarlo.`
                                                : "Token de acceso permanente de la API."
                                        }
                                    >
                                        <input
                                            type="password"
                                            value={accessToken}
                                            onChange={(evento) =>
                                                setAccessToken(
                                                    evento.target.value,
                                                )
                                            }
                                            maxLength={500}
                                            autoComplete="off"
                                            className={claseInput}
                                        />
                                    </Campo>
                                    <Campo
                                        etiqueta="App Secret"
                                        ayuda="Firma los eventos del webhook (X-Hub-Signature-256). También puede configurarse global con WHATSAPP_APP_SECRET."
                                    >
                                        <input
                                            type="password"
                                            value={appSecret}
                                            onChange={(evento) =>
                                                setAppSecret(
                                                    evento.target.value,
                                                )
                                            }
                                            maxLength={300}
                                            autoComplete="off"
                                            className={claseInput}
                                        />
                                    </Campo>
                                </div>
                            </Tarjeta>

                            <Tarjeta>
                                <div className="flex items-center gap-3">
                                    <span className="flex size-11 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300">
                                        <ShieldCheck className="size-5" />
                                    </span>
                                    <div>
                                        <h2 className="font-semibold text-foreground">
                                            Verificación del webhook
                                        </h2>
                                        <p className="mt-1 text-xs text-slate-500">
                                            Meta necesita este token para
                                            validar la URL del webhook.
                                        </p>
                                    </div>
                                </div>
                                <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
                                    <div className="flex-1">
                                        <Campo etiqueta="Verify Token">
                                            <input
                                                value={verifyToken}
                                                onChange={(evento) =>
                                                    setVerifyToken(
                                                        evento.target.value,
                                                    )
                                                }
                                                maxLength={120}
                                                className={`${claseInput} font-mono text-xs`}
                                            />
                                        </Campo>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => void generarToken()}
                                        className={claseBotonSecundario}
                                    >
                                        Generar token
                                    </button>
                                </div>
                                <p className="mt-4 rounded-lg bg-white/[0.03] p-3 text-xs leading-5 text-slate-400">
                                    URL del webhook para configurar en Meta:{" "}
                                    <code className="text-indigo-300">
                                        /api/ia/webhook/whatsapp
                                    </code>{" "}
                                    (GET para verificación, POST para eventos;
                                    suscrito al campo{" "}
                                    <code className="text-indigo-300">
                                        messages
                                    </code>
                                    ).
                                </p>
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
