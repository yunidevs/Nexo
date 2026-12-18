import type { ReactNode } from "react";

interface TarjetaListadoProps {
    /** Texto o nodo principal que identifica el registro. */
    titulo: ReactNode;
    /** Línea secundaria bajo el título (correo, documento, etc.). */
    subtitulo?: ReactNode;
    /** Insignia o estado alineado a la derecha del título. */
    insignia?: ReactNode;
    /** Filas de datos etiqueta/valor (usar FilaDato). */
    children?: ReactNode;
    /** Acciones del registro, en una fila inferior. */
    acciones?: ReactNode;
}

/**
 * Tarjeta de registro para listados en pantallas móviles.
 *
 * Presentación alternativa a las tablas del ERP por debajo del
 * breakpoint `sm` (640px): cada registro se muestra como una unidad
 * visual independiente dentro del ancho disponible, sin scroll
 * horizontal. No contiene lógica: recibe nodos ya renderizados por
 * la página, por lo que conserva exactamente los mismos datos y
 * manejadores que la tabla de escritorio.
 */
export function TarjetaListado({
    titulo,
    subtitulo,
    insignia,
    children,
    acciones,
}: TarjetaListadoProps) {
    return (
        <li className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                        {titulo}
                    </p>
                    {subtitulo ? (
                        <div className="mt-0.5 text-xs text-slate-400">
                            {subtitulo}
                        </div>
                    ) : null}
                </div>
                {insignia ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                        {insignia}
                    </div>
                ) : null}
            </div>
            {children ? (
                <dl className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3 text-[13px]">
                    {children}
                </dl>
            ) : null}
            {acciones ? (
                <div className="mt-3 flex items-center justify-end gap-2 border-t border-white/[0.06] pt-3">
                    {acciones}
                </div>
            ) : null}
        </li>
    );
}

interface FilaDatoProps {
    etiqueta: string;
    children: ReactNode;
    /** Alinea el valor a la derecha (montos, fechas). */
    numerico?: boolean;
}

/** Fila etiqueta/valor dentro de TarjetaListado. */
export function FilaDato({ etiqueta, children, numerico }: FilaDatoProps) {
    return (
        <div className="flex items-baseline justify-between gap-3">
            <dt className="shrink-0 text-slate-500">{etiqueta}</dt>
            <dd
                className={`min-w-0 break-words text-right text-slate-200 ${
                    numerico ? "tabular-nums" : ""
                }`}
            >
                {children}
            </dd>
        </div>
    );
}

interface EstadoVacioMovilProps {
    cargando: boolean;
    textoVacio: string;
    textoCarga?: string;
    accionVacia?: ReactNode;
}

/** Estado de carga/vacío compartido para listados móviles. */
export function EstadoVacioMovil({
    cargando,
    textoVacio,
    textoCarga = "Cargando…",
    accionVacia,
}: EstadoVacioMovilProps) {
    if (cargando) {
        return (
            <p className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-10 text-center text-sm text-slate-400 sm:hidden">
                {textoCarga}
            </p>
        );
    }
    return (
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-10 text-center sm:hidden">
            <p className="text-sm text-slate-400">{textoVacio}</p>
            {accionVacia}
        </div>
    );
}
