"use client";

import Link from "next/link";
import { Store } from "lucide-react";
import { TarjetaProducto } from "@/app/components/marketplace/tarjeta-producto";
import {
    botonPrimario,
    contenedor,
    eyebrow,
    miga,
} from "@/app/components/marketplace/estilos";
import {
    categoriasDeTienda,
    construirConsultaCatalogo,
    formatearImporte,
    type ProductoCatalogo,
    type TiendaMarketplace,
} from "@/app/lib/marketplace";

interface VistaTiendaProps {
    tienda: TiendaMarketplace;
}

export function VistaTienda({ tienda }: VistaTiendaProps) {
    // Los productos de la respuesta de la tienda no traen la empresa anidada:
    // se completa con los datos de la propia tienda para reutilizar la tarjeta.
    const productos: ProductoCatalogo[] = tienda.productos.map((producto) => ({
        ...producto,
        empresa: {
            id: tienda.id,
            nombre: tienda.nombre,
            slug: tienda.slug,
        },
    }));
    const categorias = categoriasDeTienda(tienda);

    return (
        <main>
            <div className="border-b border-mp-border/80 bg-mp-surface/60">
                <div className={`${contenedor} py-6 sm:py-8`}>
                    <nav
                        aria-label="Ruta de navegación"
                        className="flex items-center gap-1.5"
                    >
                        <Link href="/marketplace" className={miga}>
                            Inicio
                        </Link>
                        <span aria-hidden="true" className="text-mp-text-faint">
                            /
                        </span>
                        <Link href="/marketplace/empresas" className={miga}>
                            Empresas
                        </Link>
                        <span aria-hidden="true" className="text-mp-text-faint">
                            /
                        </span>
                        <span className="text-[11.5px] font-medium text-mp-primary">
                            {tienda.nombre}
                        </span>
                    </nav>

                    <div className="mt-4 flex flex-wrap items-center gap-4">
                        <span
                            aria-hidden="true"
                            className="grid size-14 shrink-0 place-items-center rounded-full bg-mp-chip text-mp-primary"
                        >
                            <Store className="size-6" strokeWidth={1.4} />
                        </span>
                        <div className="min-w-0">
                            <p className={eyebrow}>
                                <span
                                    aria-hidden="true"
                                    className="h-px w-6 bg-mp-olive/40"
                                />
                                Tienda
                            </p>
                            <h1 className="mt-1.5 font-serif text-[2rem] leading-[1.1] tracking-[-0.015em] text-mp-primary sm:text-[2.4rem]">
                                {tienda.nombre}
                            </h1>
                            <p className="mt-1.5 text-[12.5px] text-mp-text-soft">
                                {productos.length}{" "}
                                {productos.length === 1
                                    ? "producto publicado"
                                    : "productos publicados"}{" "}
                                · Envío{" "}
                                {Number(tienda.costoEnvio) === 0
                                    ? "sin costo"
                                    : formatearImporte(tienda.costoEnvio)}
                            </p>
                        </div>
                        {categorias.length > 0 ? (
                            <ul
                                aria-label="Categorías de la tienda"
                                className="flex flex-wrap gap-1.5 lg:ml-auto"
                            >
                                {categorias.map((categoria) => (
                                    <li key={categoria.nombre}>
                                        <Link
                                            href={`/marketplace/productos${construirConsultaCatalogo({ empresa: tienda.slug, categoria: categoria.nombre })}`}
                                            className="inline-flex items-center rounded-full border border-mp-border bg-mp-elevated px-3 py-1.5 text-[11.5px] font-medium text-mp-text-soft transition-colors duration-300 hover:border-mp-primary/40 hover:text-mp-primary"
                                        >
                                            {categoria.nombre}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                    </div>
                </div>
            </div>

            <div className={`${contenedor} py-8 sm:py-10`}>
                {productos.length > 0 ? (
                    <div className="mp-cuadricula grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                        {productos.map((producto) => (
                            <TarjetaProducto
                                key={producto.id}
                                producto={producto}
                            />
                        ))}
                    </div>
                ) : (
                    <div className="rounded-[16px] border border-mp-border bg-mp-elevated px-6 py-14 text-center">
                        <h2 className="font-serif text-[1.35rem] text-mp-primary">
                            Esta tienda todavía no publicó productos
                        </h2>
                        <Link
                            href="/marketplace/productos"
                            className={`${botonPrimario} mt-5`}
                        >
                            Explorar otros productos
                        </Link>
                    </div>
                )}
            </div>
        </main>
    );
}
