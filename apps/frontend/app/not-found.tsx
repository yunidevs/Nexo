"use client";

import Link from "next/link";

export default function NotFound() {
    return (
        <main className="grid min-h-screen place-items-center bg-background px-5 text-foreground">
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-surface-raised p-8 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-indigo-300">
                    Error 404
                </p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight">
                    Esta página no existe
                </h1>
                <p className="mt-3 text-sm leading-6 text-slate-400">
                    La dirección que buscas no está disponible o fue movida.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <Link
                        href="/"
                        className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-on-accent transition hover:bg-indigo-400"
                    >
                        Ir al inicio
                    </Link>
                    <Link
                        href="/marketplace"
                        className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/[0.06]"
                    >
                        Explorar el marketplace
                    </Link>
                </div>
            </div>
        </main>
    );
}
