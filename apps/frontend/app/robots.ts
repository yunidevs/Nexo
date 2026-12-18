import type { MetadataRoute } from "next";

const SITIO = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

// Solo el marketplace es público e indexable; el resto es el ERP privado.
const RUTAS_PRIVADAS = [
    "/auth",
    "/automatizacion-ia",
    "/cartera",
    "/categorias",
    "/clientes",
    "/compras",
    "/contabilidad",
    "/cuenta",
    "/dashboard",
    "/empresa",
    "/facturas",
    "/inventario",
    "/productos",
    "/proveedores",
    "/reportes",
    "/seguimiento-pedido",
    "/usuarios",
    "/ventas",
    "/whatsapp",
];

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [
            {
                userAgent: "*",
                allow: "/",
                disallow: RUTAS_PRIVADAS,
            },
        ],
        sitemap: `${SITIO}/sitemap.xml`,
    };
}
