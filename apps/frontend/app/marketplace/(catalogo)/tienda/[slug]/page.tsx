import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApiRequestError, apiRequest } from "@/app/lib/api";
import { esRespuestaTienda } from "@/app/lib/marketplace";
import { VistaTienda } from "./vista-tienda";

type Params = { params: Promise<{ slug: string }> };

const SITIO =
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

async function obtenerTienda(slug: string) {
    try {
        const datos = await apiRequest(
            `/marketplace/tiendas/${encodeURIComponent(slug)}`,
        );
        if (!esRespuestaTienda(datos)) {
            throw new Error("La API devolvió los datos de la tienda no válidos.");
        }
        return datos.tienda;
    } catch (error) {
        if (error instanceof ApiRequestError && error.status === 404) {
            return null;
        }
        throw error;
    }
}

export async function generateMetadata({
    params,
}: Params): Promise<Metadata> {
    const { slug } = await params;
    const tienda = await obtenerTienda(slug);
    if (!tienda) {
        return { title: "Tienda no disponible" };
    }
    const total = tienda.productos.length;
    return {
        title: tienda.nombre,
        description: `${total} ${total === 1 ? "producto publicado" : "productos publicados"} en ${tienda.nombre}. Comprá en ProNexoHub Marketplace.`,
        alternates: { canonical: `/marketplace/tienda/${tienda.slug}` },
        openGraph: {
            title: tienda.nombre,
            description: `Comprá productos de ${tienda.nombre} en ProNexoHub Marketplace.`,
            type: "website",
        },
    };
}

export default async function PaginaTiendaMarketplace({ params }: Params) {
    const { slug } = await params;
    const tienda = await obtenerTienda(slug);
    if (!tienda) {
        notFound();
    }

    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "Store",
        name: tienda.nombre,
        url: `${SITIO}/marketplace/tienda/${tienda.slug}`,
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            <VistaTienda tienda={tienda} />
        </>
    );
}
