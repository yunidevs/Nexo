"use client";

import { Download, Plus, Share, WifiOff, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface NavigatorWithStandalone extends Navigator {
    standalone?: boolean;
}

const AVISO_DESCARTADO = "nexo:pwa-install-dismissed:v1";

function estaInstalada(): boolean {
    return (
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as NavigatorWithStandalone).standalone === true
    );
}

function esSafariEnIos(): boolean {
    const ua = navigator.userAgent;
    const plataforma = navigator.platform;
    const esIos =
        /iPhone|iPad|iPod/.test(ua) ||
        (plataforma === "MacIntel" && navigator.maxTouchPoints > 1);
    const esOtroNavegador =
        /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);

    return esIos && !esOtroNavegador;
}

function avisoDescartado(): boolean {
    try {
        return localStorage.getItem(AVISO_DESCARTADO) === "true";
    } catch {
        return false;
    }
}

function guardarAvisoDescartado(): void {
    try {
        localStorage.setItem(AVISO_DESCARTADO, "true");
    } catch {
        // La sesión actual igual conserva el descarte en el estado del componente.
    }
}

export function PwaRuntime() {
    const [instalada, setInstalada] = useState(false);
    const [instalacionAndroid, setInstalacionAndroid] =
        useState<BeforeInstallPromptEvent | null>(null);
    const [iosSafari, setIosSafari] = useState(false);
    const [descartado, setDescartado] = useState(false);
    const [iosInstrucciones, setIosInstrucciones] = useState(false);
    const [conectada, setConectada] = useState(true);
    const [errorPwa, setErrorPwa] = useState<
        "https" | "unsupported" | "registration" | "installation" | null
    >(null);
    const dialogRef = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const actualizarInstalacion = () => setInstalada(estaInstalada());
        const actualizarConexion = () => setConectada(navigator.onLine);
        const recibirPromptInstalacion = (evento: Event) => {
            evento.preventDefault();
            if (!estaInstalada() && !avisoDescartado()) {
                setInstalacionAndroid(
                    evento as BeforeInstallPromptEvent,
                );
            }
        };
        const instalacionCompletada = () => {
            setInstalada(true);
            setInstalacionAndroid(null);
        };

        const consultaModo = window.matchMedia("(display-mode: standalone)");
        consultaModo.addEventListener("change", actualizarInstalacion);
        window.addEventListener(
            "beforeinstallprompt",
            recibirPromptInstalacion,
        );
        window.addEventListener("appinstalled", instalacionCompletada);
        window.addEventListener("online", actualizarConexion);
        window.addEventListener("offline", actualizarConexion);

        const inicializacion = window.setTimeout(() => {
            setInstalada(estaInstalada());
            setIosSafari(esSafariEnIos());
            setDescartado(avisoDescartado());
            setConectada(navigator.onLine);

            if (process.env.NODE_ENV === "production") {
                if (!window.isSecureContext) {
                    setErrorPwa("https");
                } else if (!("serviceWorker" in navigator)) {
                    setErrorPwa("unsupported");
                }
            }
        }, 0);

        const registrarServiceWorker =
            process.env.NODE_ENV === "production" &&
            window.isSecureContext &&
            "serviceWorker" in navigator;
        let recargarTrasActualizacion: (() => void) | undefined;

        if (registrarServiceWorker) {
            let yaControlada = navigator.serviceWorker.controller !== null;
            recargarTrasActualizacion = () => {
                if (yaControlada) window.location.reload();
                yaControlada = true;
            };
            navigator.serviceWorker.addEventListener(
                "controllerchange",
                recargarTrasActualizacion,
            );
            void navigator.serviceWorker
                .register("/sw.js", {
                    scope: "/",
                    updateViaCache: "none",
                })
                .catch((error: unknown) => {
                    console.error(
                        "No se pudo activar el modo de aplicación de ProNexoHub.",
                        error,
                    );
                    setErrorPwa("registration");
                });
        }

        return () => {
            window.clearTimeout(inicializacion);
            if (recargarTrasActualizacion) {
                navigator.serviceWorker.removeEventListener(
                    "controllerchange",
                    recargarTrasActualizacion,
                );
            }
            consultaModo.removeEventListener("change", actualizarInstalacion);
            window.removeEventListener(
                "beforeinstallprompt",
                recibirPromptInstalacion,
            );
            window.removeEventListener("appinstalled", instalacionCompletada);
            window.removeEventListener("online", actualizarConexion);
            window.removeEventListener("offline", actualizarConexion);
        };
    }, []);

    useEffect(() => {
        const dialogo = dialogRef.current;
        if (!dialogo) return;

        if (iosInstrucciones && !dialogo.open) {
            dialogo.showModal();
        } else if (!iosInstrucciones && dialogo.open) {
            dialogo.close();
        }
    }, [iosInstrucciones]);

    async function instalarEnAndroid() {
        if (!instalacionAndroid) return;

        try {
            await instalacionAndroid.prompt();
            const eleccion = await instalacionAndroid.userChoice;
            setInstalacionAndroid(null);
            if (eleccion.outcome === "dismissed") {
                guardarAvisoDescartado();
                setDescartado(true);
            }
        } catch (error: unknown) {
            console.error("No se pudo abrir el instalador de ProNexoHub.", error);
            setInstalacionAndroid(null);
            setErrorPwa("installation");
        }
    }

    function descartarInstalacion() {
        guardarAvisoDescartado();
        setDescartado(true);
        setInstalacionAndroid(null);
    }

    const mostrarInstalacion =
        !instalada &&
        !descartado &&
        (Boolean(instalacionAndroid) || iosSafari);
    const mensajeError = {
        https: "Para activar la aplicación, abre ProNexoHub mediante una conexión segura (HTTPS).",
        unsupported: "Este navegador no permite activar la aplicación instalable.",
        registration: "No se pudo activar el acceso rápido de la aplicación.",
        installation: "No se pudo abrir el instalador. Inténtalo de nuevo más tarde.",
    }[errorPwa ?? "https"];

    return (
        <>
            {(!conectada || errorPwa || mostrarInstalacion) && (
                <aside
                    aria-label="Estado de la aplicación"
                    role="status"
                    className="fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-[80] mx-auto flex w-[calc(100%-1.5rem)] max-w-md items-center gap-3 rounded-xl border border-white/10 bg-[#111318] p-3 text-slate-100 shadow-2xl shadow-black/30 lg:inset-x-auto lg:right-5 lg:bottom-[max(1.25rem,env(safe-area-inset-bottom))] lg:w-auto"
                >
                    {!conectada ? (
                        <>
                            <WifiOff
                                aria-hidden="true"
                                className="size-5 shrink-0 text-amber-300"
                            />
                            <p className="min-w-0 flex-1 text-xs leading-5 text-slate-300">
                                Sin conexión. ProNexoHub necesita internet para consultar
                                datos y guardar cambios.
                            </p>
                        </>
                    ) : errorPwa ? (
                        <>
                            <WifiOff
                                aria-hidden="true"
                                className="size-5 shrink-0 text-amber-300"
                            />
                            <p className="min-w-0 flex-1 text-xs leading-5 text-slate-300">
                                {mensajeError}
                            </p>
                        </>
                    ) : (
                        <>
                            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#25382a] text-[#d9e8a5]">
                                <Download aria-hidden="true" className="size-4" />
                            </span>
                            <p className="min-w-0 flex-1 text-xs leading-5 text-slate-300">
                                Accede a ProNexoHub desde la pantalla de inicio.
                            </p>
                            {instalacionAndroid ? (
                                <button
                                    type="button"
                                    onClick={() => void instalarEnAndroid()}
                                    className="min-h-10 shrink-0 rounded-lg bg-[#d9e8a5] px-3 text-xs font-semibold text-[#25382a] outline-none hover:bg-[#e6f1be] focus-visible:ring-2 focus-visible:ring-indigo-300"
                                >
                                    Instalar
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setIosInstrucciones(true)}
                                    className="min-h-10 shrink-0 rounded-lg bg-[#d9e8a5] px-3 text-xs font-semibold text-[#25382a] outline-none hover:bg-[#e6f1be] focus-visible:ring-2 focus-visible:ring-indigo-300"
                                >
                                    Cómo instalar
                                </button>
                            )}
                        </>
                    )}
                    {mostrarInstalacion && conectada && !errorPwa && (
                        <button
                            type="button"
                            onClick={descartarInstalacion}
                            aria-label="Cerrar aviso de instalación"
                            className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-indigo-300"
                        >
                            <X aria-hidden="true" className="size-4" />
                        </button>
                    )}
                </aside>
            )}

            <dialog
                ref={dialogRef}
                aria-labelledby="pwa-ios-title"
                onClose={() => setIosInstrucciones(false)}
                onClick={(event) => {
                    if (event.target === event.currentTarget) {
                        setIosInstrucciones(false);
                    }
                }}
                className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-white/10 bg-[#111318] p-0 text-slate-100 shadow-2xl backdrop:bg-black/65"
            >
                <div className="p-5">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <h2
                                id="pwa-ios-title"
                                className="text-base font-semibold"
                            >
                                Añade ProNexoHub a tu inicio
                            </h2>
                            <p className="mt-2 text-sm leading-6 text-slate-400">
                                En Safari, toca Compartir y elige “Añadir a
                                pantalla de inicio”.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIosInstrucciones(false)}
                            aria-label="Cerrar instrucciones"
                            className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-indigo-300"
                        >
                            <X aria-hidden="true" className="size-4" />
                        </button>
                    </div>
                    <ol className="mt-5 space-y-3 text-sm text-slate-300">
                        <li className="flex items-center gap-3">
                            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[#d9e8a5]">
                                <Share aria-hidden="true" className="size-4" />
                            </span>
                            Toca el botón Compartir de Safari.
                        </li>
                        <li className="flex items-center gap-3">
                            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[#d9e8a5]">
                                <Plus aria-hidden="true" className="size-4" />
                            </span>
                            Selecciona “Añadir a pantalla de inicio”.
                        </li>
                    </ol>
                    <button
                        type="button"
                        onClick={() => setIosInstrucciones(false)}
                        className="mt-5 min-h-11 w-full rounded-lg bg-[#d9e8a5] px-4 text-sm font-semibold text-[#25382a] outline-none hover:bg-[#e6f1be] focus-visible:ring-2 focus-visible:ring-indigo-300"
                    >
                        Entendido
                    </button>
                </div>
            </dialog>
        </>
    );
}
