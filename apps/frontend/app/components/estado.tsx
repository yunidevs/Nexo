import { AlertCircle, Inbox, LoaderCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Estados compartidos de las pantallas del ERP: carga, error y vacío.
 * Centralizan el lenguaje visual (icono en pastilla, texto secundario)
 * para que todos los módulos se comporten igual.
 */

interface EstadoBaseProps {
    titulo: string;
    descripcion?: string;
    icono?: LucideIcon;
    children?: ReactNode;
}

function EstadoBase({
    titulo,
    descripcion,
    icono: Icono = Inbox,
    children,
}: EstadoBaseProps) {
    return (
        <div className="flex min-h-40 flex-col items-center justify-center px-5 py-8 text-center">
            <span className="grid size-10 place-items-center rounded-xl bg-white/[0.04] text-slate-500">
                <Icono className="size-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-medium text-slate-300">{titulo}</p>
            {descripcion ? (
                <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
                    {descripcion}
                </p>
            ) : null}
            {children}
        </div>
    );
}

export function EstadoVacio(props: EstadoBaseProps) {
    return <EstadoBase {...props} />;
}

export function EstadoError({
    titulo = "No se pudo cargar la información",
    descripcion,
    onReintentar,
}: {
    titulo?: string;
    descripcion?: string;
    onReintentar?: () => void;
}) {
    return (
        <EstadoBase
            titulo={titulo}
            descripcion={descripcion}
            icono={AlertCircle}
        >
            {onReintentar ? (
                <button
                    type="button"
                    onClick={onReintentar}
                    className="mt-4 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-on-accent transition hover:bg-indigo-400"
                >
                    Reintentar
                </button>
            ) : null}
        </EstadoBase>
    );
}

export function EstadoCargando({
    etiqueta = "Cargando…",
}: {
    etiqueta?: string;
}) {
    return (
        <div
            role="status"
            aria-label={etiqueta}
            className="flex items-center justify-center gap-2.5 px-5 py-10 text-slate-400"
        >
            <LoaderCircle
                className="size-5 animate-spin"
                aria-hidden="true"
            />
            <span className="text-sm">{etiqueta}</span>
        </div>
    );
}
