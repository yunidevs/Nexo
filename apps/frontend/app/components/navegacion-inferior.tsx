"use client";

import { usePathname } from "next/navigation";
import { NavMovil } from "@/app/components/landing/nav-movil";

/**
 * Barra de navegación inferior única para todas las rutas de consumo
 * (portada, marketplace, cuenta de comprador y seguimiento de pedido).
 *
 * Se monta una sola vez en el layout raíz a través de `AppFrame`: al
 * navegar entre secciones el componente no se desmonta ni se duplica,
 * por lo que la barra permanece fija como una pestaña más del sistema.
 * Las rutas del workspace (ERP) y las de autenticación no la muestran.
 */
const RUTAS_CON_BARRA = ["/marketplace", "/cuenta", "/seguimiento-pedido"];

const coincideConRuta = (pathname: string, ruta: string) =>
    pathname === ruta || pathname.startsWith(`${ruta}/`);

export function NavegacionInferior() {
    const pathname = usePathname();
    const visible =
        pathname === "/" ||
        RUTAS_CON_BARRA.some((ruta) => coincideConRuta(pathname, ruta));

    if (!visible) return null;
    return <NavMovil />;
}
