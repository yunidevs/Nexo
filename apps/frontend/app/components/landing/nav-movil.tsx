"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
    Building2,
    CircleUserRound,
    Home,
    LayoutGrid,
    PackageSearch,
    Store,
} from "lucide-react";

const ICONOS = {
    inicio: Home,
    explorar: Store,
    seguimiento: PackageSearch,
    cuenta: CircleUserRound,
    categorias: LayoutGrid,
    empresas: Building2,
} as const;

type NombreIcono = keyof typeof ICONOS;

export interface EnlaceNavMovil {
    href: string;
    etiqueta: string;
    icono: NombreIcono;
    /** Rutas adicionales que también marcan el enlace como activo. */
    tambienActivoEn?: string[];
}

/**
 * Barra de navegación inferior fija, exclusiva de móvil (`lg:hidden`).
 * Da acceso directo a las secciones principales sin depender del menú
 * hamburguesa. Cada sección puede pasar sus propios enlaces.
 */
const ENLACES: EnlaceNavMovil[] = [
    { href: "/", etiqueta: "Inicio", icono: "inicio" },
    { href: "/marketplace", etiqueta: "Explorar", icono: "explorar" },
    {
        href: "/seguimiento-pedido",
        etiqueta: "Seguimiento",
        icono: "seguimiento",
        tambienActivoEn: ["/marketplace/seguimiento"],
    },
    { href: "/cuenta", etiqueta: "Cuenta", icono: "cuenta" },
];

export function NavMovil({ enlaces = ENLACES }: { enlaces?: EnlaceNavMovil[] }) {
    const pathname = usePathname();

    // Solo un enlace puede estar activo: gana la ruta más específica que
    // coincida (p. ej. /marketplace/seguimiento marca "Seguimiento" y no
    // "Explorar", aunque ambos patrones coincidan con la URL).
    const rutaActiva = enlaces
        .flatMap(({ href, tambienActivoEn }) =>
            [href, ...(tambienActivoEn ?? [])].map((ruta) => ({ ruta })),
        )
        .filter(({ ruta }) =>
            ruta === "/"
                ? pathname === "/"
                : pathname === ruta || pathname.startsWith(`${ruta}/`),
        )
        .sort((a, b) => b.ruta.length - a.ruta.length)[0]?.ruta;

    return (
        <nav
            aria-label="Navegación inferior"
            className="fixed inset-x-0 bottom-0 z-40 border-t border-[#25382A]/12 bg-[#F9F7F0]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        >
            <ul className="mx-auto grid max-w-md grid-cols-4">
                {enlaces.map(({ href, etiqueta, icono, tambienActivoEn }) => {
                    const Icono = ICONOS[icono];
                    const activo = [href, ...(tambienActivoEn ?? [])].includes(
                        rutaActiva ?? "",
                    );
                    return (
                        <li key={href}>
                            <Link
                                href={href}
                                aria-current={activo ? "page" : undefined}
                                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                                    activo
                                        ? "text-[#25382A]"
                                        : "text-[#7E8177] hover:text-[#25382A]"
                                }`}
                            >
                                <Icono
                                    className="size-5"
                                    aria-hidden="true"
                                    strokeWidth={activo ? 2.4 : 1.8}
                                />
                                {etiqueta}
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
