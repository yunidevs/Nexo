export default function Loading() {
    return (
        <main className="grid min-h-screen place-items-center bg-background px-5 text-foreground">
            <div
                role="status"
                aria-label="Cargando"
                className="flex flex-col items-center gap-3"
            >
                <span className="size-9 animate-spin rounded-full border-2 border-white/10 border-t-indigo-400" />
                <p className="text-sm text-slate-400">Cargando…</p>
            </div>
        </main>
    );
}
