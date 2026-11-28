"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { apiRequest } from "@/app/lib/api";

/**
 * Utilidades compartidas de la sección Nexo AI Automation: tipos de la
 * API, llamadas tipadas y componentes visuales reutilizables.
 */

export interface ConfiguracionIa {
    activo: boolean;
    tono: string;
    saludo: string | null;
    mensajeFueraHorario: string | null;
    horarioJson: string | null;
    instruccionesComerciales: string | null;
    proveedorPrincipal: string;
    modeloPrincipal: string | null;
    proveedorFallback: string | null;
    modeloFallback: string | null;
    apiKeyConfigurada: boolean;
    temperatura: number;
    maxTokens: number;
    timeoutMs: number;
    maxIteracionesHerramientas: number;
    maxMensajesContexto: number;
    permitirPedidos: boolean;
    permitirSeguimiento: boolean;
    permitirRecomendaciones: boolean;
    permitirCrearClientes: boolean;
    notificarCambiosPedido: boolean;
    plantillaNotificacion: string | null;
    plantillaNotificacionIdioma: string | null;
}

export interface CuentaWhatsappIa {
    configurada: boolean;
    phoneNumberId: string | null;
    wabaId: string | null;
    numeroTelefono: string | null;
    tokenEnmascarado: string;
    appSecretConfigurado: boolean;
    verifyToken: string | null;
    estado: string;
    ultimoError: string | null;
    ultimoMensajeEn: string | null;
    webhookVerificadoEn: string | null;
}

export interface ConversacionIa {
    id: string;
    telefono: string;
    canal: string;
    estado: string;
    clienteId: string | null;
    clienteNombre: string | null;
    operadorId: string | null;
    operadorNombre: string | null;
    ultimaActividadEn: string;
    creadaEn: string;
    ultimoMensaje: string | null;
}

export interface MensajeIa {
    id: string;
    direccion: string;
    tipo: string;
    contenido: string;
    creadaEn: string;
}

export interface ReglaIa {
    id: string;
    nombre: string;
    evento: string;
    condiciones: unknown;
    accion: unknown;
    activa: boolean;
    ultimaEjecucionEn: string | null;
    ejecuciones: number;
    creadaEn: string;
}

export interface EstadisticasIa {
    periodo: string;
    desde: string;
    hasta: string;
    conversaciones: number;
    mensajesEntrantes: number;
    ejecucionesHerramientas: number;
    pedidosGenerados: number;
    transferenciasHumanas: number;
    oportunidades: number;
    erroresProcesamiento: number;
    herramientasMasUsadas: Array<{ herramienta: string; _count: { _all: number } }>;
    productosMasPedidos: Array<{ nombre: string; cantidad: number }>;
    consumo: {
        tokensEntrada: number;
        tokensSalida: number;
        solicitudes: number;
    };
}

export interface EjecucionIa {
    id: string;
    empresaId: string;
    conversacionId: string | null;
    herramienta: string;
    parametros: unknown;
    resultado: unknown;
    estado: string;
    duracionMs: number | null;
    error: string | null;
    creadaEn: string;
    conversacion?: { id: string; telefono: string } | null;
}

export interface TransferenciaIa {
    id: string;
    motivo: string;
    estado: string;
    creadaEn: string;
    resueltaEn: string | null;
    conversacion?: {
        id: string;
        telefono: string;
        cliente?: { nombre: string; apellido: string | null } | null;
    } | null;
    operador?: { nombre: string; apellido: string | null } | null;
}

export interface OportunidadIa {
    id: string;
    telefono: string;
    motivo: string;
    estado: string;
    recordatoriosEnviados: number;
    ultimaActividadEn: string;
    cliente?: { nombre: string; apellido: string | null } | null;
    conversacion?: { id: string; telefono: string } | null;
}

export function apiIa(
    path: string,
    method = "GET",
    data?: Record<string, unknown>,
): Promise<unknown> {
    return apiRequest(`/ia${path}`, method, data);
}

export const NAVEGACION_IA = [
    { nombre: "Resumen", href: "/automatizacion-ia" },
    { nombre: "Asistente", href: "/automatizacion-ia/asistente" },
    { nombre: "WhatsApp", href: "/automatizacion-ia/whatsapp" },
    { nombre: "Conversaciones", href: "/automatizacion-ia/conversaciones" },
    { nombre: "Automatizaciones", href: "/automatizacion-ia/automatizaciones" },
    { nombre: "Configuración IA", href: "/automatizacion-ia/configuracion" },
    { nombre: "Registros", href: "/automatizacion-ia/registros" },
] as const;

export function NavegacionIa() {
    const pathname = usePathname();
    return (
        <nav
            className="flex gap-1 overflow-x-auto border-b border-white/[0.08] pb-px"
            aria-label="Secciones de Nexo AI Automation"
        >
            {NAVEGACION_IA.map((item) => {
                const activo =
                    item.href === "/automatizacion-ia"
                        ? pathname === item.href
                        : pathname.startsWith(item.href);
                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        aria-current={activo ? "page" : undefined}
                        className={`whitespace-nowrap rounded-t-lg px-3.5 py-2 text-[13px] font-medium transition ${
                            activo
                                ? "bg-white/[0.06] text-indigo-200 ring-1 ring-inset ring-white/[0.06]"
                                : "text-slate-400 hover:bg-white/[0.03] hover:text-slate-200"
                        }`}
                    >
                        {item.nombre}
                    </Link>
                );
            })}
        </nav>
    );
}

export function Tarjeta({
    children,
    className = "",
}: {
    children: ReactNode;
    className?: string;
}) {
    return (
        <section
            className={`rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 ${className}`}
        >
            {children}
        </section>
    );
}

export function EtiquetaEstado({ estado }: { estado: string }) {
    const mapa: Record<string, string> = {
        IA_ACTIVA: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
        HUMANO_PENDIENTE: "bg-amber-400/10 text-amber-300 ring-amber-400/20",
        HUMANO_ACTIVO: "bg-indigo-400/10 text-indigo-300 ring-indigo-400/20",
        CERRADA: "bg-slate-400/10 text-slate-300 ring-slate-400/20",
        CONECTADA: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
        PENDIENTE: "bg-amber-400/10 text-amber-300 ring-amber-400/20",
        ERROR: "bg-rose-400/10 text-rose-300 ring-rose-400/20",
        NO_CONFIGURADA: "bg-slate-400/10 text-slate-300 ring-slate-400/20",
        EXITOSA: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
        FALLIDA: "bg-rose-400/10 text-rose-300 ring-rose-400/20",
        RECHAZADA: "bg-amber-400/10 text-amber-300 ring-amber-400/20",
        ABIERTA: "bg-indigo-400/10 text-indigo-300 ring-indigo-400/20",
        RECORDADA: "bg-amber-400/10 text-amber-300 ring-amber-400/20",
        CONVERTIDA: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
        DESCARTADA: "bg-slate-400/10 text-slate-300 ring-slate-400/20",
        ATENDIDA: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
        CANCELADA: "bg-rose-400/10 text-rose-300 ring-rose-400/20",
    };
    const estilo =
        mapa[estado] ?? "bg-slate-400/10 text-slate-300 ring-slate-400/20";
    return (
        <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${estilo}`}
        >
            {estado.replaceAll("_", " ")}
        </span>
    );
}

export function Campo({
    etiqueta,
    children,
    ayuda,
}: {
    etiqueta: string;
    children: ReactNode;
    ayuda?: string;
}) {
    return (
        <label className="block text-sm font-medium text-slate-300">
            {etiqueta}
            <div className="mt-2">{children}</div>
            {ayuda ? (
                <span className="mt-1 block text-xs font-normal text-slate-500">
                    {ayuda}
                </span>
            ) : null}
        </label>
    );
}

export const claseInput =
    "h-11 w-full rounded-lg border border-white/10 bg-background px-3 text-sm text-foreground outline-none transition placeholder:text-slate-600 focus:border-indigo-400/70 disabled:cursor-not-allowed disabled:opacity-60";

export const claseBotonPrimario =
    "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 text-sm font-semibold text-on-accent transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60";

export const claseBotonSecundario =
    "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-60";

export function MensajeError({ texto }: { texto: string }) {
    if (!texto) return null;
    return (
        <p
            role="alert"
            className="rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-sm text-rose-200"
        >
            {texto}
        </p>
    );
}

export function MensajeExito({ texto }: { texto: string }) {
    if (!texto) return null;
    return (
        <p
            role="status"
            className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-2 text-sm text-emerald-200"
        >
            {texto}
        </p>
    );
}

export function formatoFecha(valor: string | null | undefined) {
    if (!valor) return "—";
    try {
        return new Intl.DateTimeFormat("es", {
            dateStyle: "short",
            timeStyle: "short",
        }).format(new Date(valor));
    } catch {
        return valor;
    }
}

export function Esqueleto({ lineas = 4 }: { lineas?: number }) {
    return (
        <div className="space-y-3" aria-hidden="true">
            {Array.from({ length: lineas }).map((_, i) => (
                <div
                    key={i}
                    className="h-4 animate-pulse rounded bg-white/[0.05]"
                    style={{ width: `${85 - i * 12}%` }}
                />
            ))}
        </div>
    );
}
