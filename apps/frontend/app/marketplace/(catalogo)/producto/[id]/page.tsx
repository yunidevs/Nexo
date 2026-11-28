import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApiRequestError, apiRequest } from "@/app/lib/api";
import {
    esRespuestaDetalleProducto,
    formatearImporte,
} from "@/app/lib/marketplace";
import { VistaProducto } from "./vista-producto";

type Params = { params: Promise<{ id: string }> };

async function obtenerDetalle(id: string) {
    try {
        const resultado = await apiRequest(
            `/marketplace/catalogo/${encodeURIComponent(id)}`,
        );
        if (!esRespuestaDetalleProducto(resultado)) {
            throw new Error("La API devolvió el producto con un formato no válido.");
        }
        return resultado;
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
    const { id } = await params;
    const detalle = await obtenerDetalle(id);
    if (!detalle) {
        return { title: "Producto no disponible" };
    }
    const { producto } = detalle;
    const descripcion = [
        producto.categoria,
        `Vendido por ${producto.empresa.nombre}`,
        `${formatearImporte(producto.precioVenta)}`,
    ]
        .filter(Boolean)
        .join(" · ");
    return {
        title: producto.nombre,
        description: descripcion,
        alternates: { canonical: `/marketplace/producto/${producto.id}` },
        openGraph: {
            title: `${producto.nombre} | ${producto.empresa.nombre}`,
            description: descripcion,
            type: "website",
            ...(producto.imagenUrl ? { images: [producto.imagenUrl] } : {}),
        },
    };
}

export default async function PaginaProductoMarketplace({ params }: Params) {
    const { id } = await params;
    const detalle = await obtenerDetalle(id);
    if (!detalle) {
        notFound();
    }
    const { producto, relacionados } = detalle;

    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "Product",
        name: producto.nombre,
        sku: producto.sku,
        ...(producto.imagenUrl ? { image: producto.imagenUrl } : {}),
        brand: {
            "@type": "Brand",
            name: producto.empresa.nombre,
        },
        offers: {
            "@type": "Offer",
            url: `/marketplace/producto/${producto.id}`,
            priceCurrency: "UYU",
            price: Number(producto.precioVenta),
            availability:
                producto.stock > 0
                    ? "https://schema.org/InStock"
                    : "https://schema.org/OutOfStock",
        },
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            <VistaProducto producto={producto} relacionados={relacionados} />
        </>
    );
}
