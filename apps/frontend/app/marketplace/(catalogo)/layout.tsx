import type { Metadata } from "next";
import { EncabezadoMarketplace } from "@/app/components/marketplace/encabezado";
import { PieMarketplace } from "@/app/components/marketplace/pie-marketplace";
import { ProveedorCarrito } from "@/app/components/marketplace/carrito";
import { NavMovil } from "@/app/components/landing/nav-movil";

export const metadata: Metadata = {
    title: {
        default: "ProNexoHub Marketplace",
        absolute: "ProNexoHub Marketplace",
        template: "%s | ProNexoHub Marketplace",
    },
    description:
        "Descubrí productos de diferentes empresas en un solo lugar y comprá de forma segura.",
};

export default function MarketplaceLayout({
    children,
}: LayoutProps<"/marketplace">) {
    return (
        <div className="mp-root flex min-h-screen flex-col bg-mp-bg pb-[calc(3.5rem+env(safe-area-inset-bottom))] text-mp-text lg:pb-0">
            <a
                href="#contenido-marketplace"
                className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-mp-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-mp-on-accent"
            >
                Saltar al contenido
            </a>
            <ProveedorCarrito>
                <EncabezadoMarketplace />
                <div
                    id="contenido-marketplace"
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
