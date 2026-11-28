import type { MetadataRoute } from "next";
import { apiRequest } from "@/app/lib/api";
import {
    esListaTiendas,
    esRespuestaCatalogo,
} from "@/app/lib/marketplace";

const SITIO = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

const RUTAS_ESTATICAS: MetadataRoute.Sitemap = [
    { url: `${SITIO}/marketplace`, changeFrequency: "daily", priority: 1 },
    {
        url: `${SITIO}/marketplace/productos`,
        changeFrequency: "daily",
        priority: 0.9,
    },
    {
        url: `${SITIO}/marketplace/categorias`,
        changeFrequency: "weekly",
        priority: 0.7,
    },
    {
        url: `${SITIO}/marketplace/empresas`,
        changeFrequency: "weekly",
        priority: 0.7,
    },
];

async function obtenerProductos(): Promise<string[]> {
    const productos: string[] = [];
    // Máximo 20 páginas de 48 = 960 productos indexados por sitemap.
    for (let pagina = 1; pagina <= 20; pagina += 1) {
        try {
            const datos = await apiRequest(
                `/marketplace/catalogo?pagina=${pagina}&porPagina=48`,
            );
            if (!esRespuestaCatalogo(datos)) break;
            const { catalogo } = datos;
            for (const producto of catalogo.productos) {
                productos.push(producto.id);
            }
            if (pagina >= catalogo.totalPaginas) break;
        } catch {
            break;
        }
    }
    return productos;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const [productos, tiendas] = await Promise.all([
        obtenerProductos(),
        apiRequest("/marketplace/tiendas")
            .then((datos) =>
                esListaTiendas(datos)
                    ? datos.tiendas.map((tienda) => tienda.slug)
                    : [],
            )
            .catch(() => [] as string[]),
    ]);

    return [
        ...RUTAS_ESTATICAS,
        ...tiendas.map((slug) => ({
            url: `${SITIO}/marketplace/tienda/${slug}`,
            changeFrequency: "daily" as const,
            priority: 0.8,
        })),
        ...productos.map((id) => ({
            url: `${SITIO}/marketplace/producto/${id}`,
            changeFrequency: "weekly" as const,
            priority: 0.6,
        })),
    ];
}
