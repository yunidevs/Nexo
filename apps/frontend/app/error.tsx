"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function Error({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error("Error de renderizado:", error);
    }, [error]);

    return (
        <main className="grid min-h-screen place-items-center bg-background px-5 text-foreground">
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-surface-raised p-8 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-rose-300">
                    Algo salió mal
                </p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight">
                    Ocurrió un error inesperado
                </h1>
                <p className="mt-3 text-sm leading-6 text-slate-400">
                    Puedes reintentar o volver al inicio. Si el problema
                    persiste, contacta con soporte.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <button
                        type="button"
                        onClick={reset}
                        className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-on-accent transition hover:bg-indigo-400"
                    >
                        Reintentar
                    </button>
                    <Link
                        href="/"
                        className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/[0.06]"
                    >
                        Ir al inicio
                    </Link>
                </div>
            </div>
        </main>
    );
}
