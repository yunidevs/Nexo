import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
    return {
        id: "/",
        name: "ProNexoHub",
        short_name: "ProNexoHub",
        description:
            "Gestiona clientes, inventario, ventas y operaciones de tu empresa.",
        lang: "es-UY",
        start_url: "/dashboard",
        scope: "/",
        display: "standalone",
        display_override: ["standalone", "minimal-ui"],
        orientation: "any",
        background_color: "#090a0d",
        theme_color: "#090a0d",
        categories: ["business", "productivity"],
        icons: [
            {
                src: "/icons/nexo-192.png",
                sizes: "192x192",
                type: "image/png",
            },
            {
                src: "/icons/nexo-512.png",
                sizes: "512x512",
                type: "image/png",
            },
            {
                src: "/icons/nexo-maskable-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "maskable",
            },
        ],
    };
}
