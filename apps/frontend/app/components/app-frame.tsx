"use client";

import { usePathname } from "next/navigation";
import { ReactNode } from "react";
import { NavegacionInferior } from "@/app/components/navegacion-inferior";
import { WorkspaceShell } from "@/app/components/workspace-shell";

const rutasWorkspace = new Set([
    "/dashboard",
    "/clientes",
    "/productos",
    "/inventario",
    "/categorias",
    "/proveedores",
    "/compras",
    "/ventas",
    "/facturas",
    "/cartera",
    "/contabilidad",
    "/reportes",
    "/empresa",
    "/usuarios",
    "/marketplace/gestion",
]);

export function AppFrame({ children }: { children: ReactNode }) {
    const pathname = usePathname();
    const esRutaWorkspace = Array.from(rutasWorkspace).some(
        (ruta) => pathname === ruta || pathname.startsWith(`${ruta}/`),
    );

    return (
        <>
            {esRutaWorkspace ? (
                <WorkspaceShell>{children}</WorkspaceShell>
            ) : (
                children
            )}
            {/* Una única barra inferior persistente para las rutas de
                consumo: no se desmonta al cambiar de sección. */}
            <NavegacionInferior />
        </>
    );
}
