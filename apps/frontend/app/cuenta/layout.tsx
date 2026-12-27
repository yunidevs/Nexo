import type { Metadata } from "next";
import { EncabezadoMarketplace } from "@/app/components/marketplace/encabezado";
import { PieMarketplace } from "@/app/components/marketplace/pie-marketplace";
import { ProveedorCarrito } from "@/app/components/marketplace/carrito";
import { RenovadorSesionCliente } from "@/app/cuenta/renovador-sesion";
import { NavMovil } from "@/app/components/landing/nav-movil";

export const metadata: Metadata = {
    title: "Mi cuenta",
    description: "Administrá tu cuenta de comprador y tus pedidos.",
};

export default function CuentaLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div className="mp-root flex min-h-screen flex-col bg-mp-bg pb-[calc(3.5rem+env(safe-area-inset-bottom))] text-mp-text lg:pb-0">
            <a
                href="#contenido-cuenta"
                className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-mp-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-mp-on-accent"
            >
                Saltar al contenido
            </a>
            <ProveedorCarrito>
                <RenovadorSesionCliente />
                <EncabezadoMarketplace />
                <div
                    id="contenido-cuenta"
                    tabIndex={-1}
                    className="flex flex-1 flex-col"
                >
                    {children}
                </div>
                <PieMarketplace />
            </ProveedorCarrito>
            <NavMovil />
        </div>
    );
}
