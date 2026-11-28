"use client";

import Link from "next/link";
import { ArrowUpRight, Check, Plus, Store } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ImagenProducto } from "@/app/components/marketplace/imagen-producto";
import { useCarrito } from "@/app/components/marketplace/carrito";
import { formatearImporte, type ProductoCatalogo } from "@/app/lib/marketplace";

interface TarjetaProductoProps {
    producto: ProductoCatalogo;
    /** Carga la fotografía con prioridad (primera tarjeta de la grilla). */
    prioritario?: boolean;
}

/** Texto de disponibilidad derivado del stock real de la publicación. */
function textoDisponibilidad(stock: number): string {
    if (stock <= 0) return "Agotado";
    if (stock <= 5) return `Últimas ${stock} unidades`;
    return "Disponible";
}

export function TarjetaProducto({
    producto,
    prioritario = false,
}: TarjetaProductoProps) {
    const { agregar } = useCarrito();
    const [agregado, setAgregado] = useState(false);
    const temporizador = useRef<number | null>(null);

    useEffect(
        () => () => {
            if (temporizador.current !== null) {
                window.clearTimeout(temporizador.current);
            }
        },
        [],
    );

    function agregarAlCarrito() {
        if (producto.stock === 0) return;
        agregar(
            {
                productoId: producto.id,
                sku: producto.sku,
                nombre: producto.nombre,
                precioVenta: Number(producto.precioVenta),
                imagenUrl: producto.imagenUrl,
                categoria: producto.categoria,
                stock: producto.stock,
                tiendaSlug: producto.empresa.slug,
                tiendaNombre: producto.empresa.nombre,
            },
            1,
        );
        setAgregado(true);
        if (temporizador.current !== null) {
            window.clearTimeout(temporizador.current);
        }
        temporizador.current = window.setTimeout(
            () => setAgregado(false),
            1600,
        );
    }

    const disponible = producto.stock > 0;
    const disponibilidad = textoDisponibilidad(producto.stock);
    const categoria = producto.categoria ?? "General";

    return (
        <article className="group relative flex h-full flex-col overflow-hidden rounded-[18px] border border-mp-border/90 bg-mp-elevated shadow-[0_1px_2px_rgba(37,56,42,0.05)] transition-[transform,box-shadow,border-color] duration-500 ease-out hover:-translate-y-1.5 hover:border-mp-primary/20 hover:shadow-[0_32px_60px_-36px_rgba(37,56,42,0.65)]">
            <Link
                href={`/marketplace/producto/${producto.id}`}
                className="relative block aspect-[4/5] w-full overflow-hidden bg-mp-warm"
                aria-label={`Ver detalle de ${producto.nombre}`}
            >
                <ImagenProducto
                    url={producto.imagenUrl}
                    alt={producto.nombre}
                    priority={prioritario}
                    sizes="(max-width: 420px) 50vw, (max-width: 768px) 33vw, (max-width: 1280px) 25vw, 280px"
                    tamanoIcono="size-10"
                    className={`object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06] ${
                        disponible ? "" : "opacity-55 grayscale"
                    }`}
                    textoSinImagen="Sin imagen"
                />

                <span className="absolute left-3 top-3 z-10 max-w-[calc(100%_-_3.5rem)] truncate rounded-full border border-white/70 bg-mp-elevated/85 px-2.5 py-1 text-[9px] font-semibold tracking-[0.14em] text-mp-olive-ink uppercase backdrop-blur-md">
                    {categoria}
                </span>

                {/* Afordancia visual: toda la zona ya es un enlace al detalle. */}
                <span
                    aria-hidden="true"
                    className="absolute right-3 top-3 z-10 grid size-8.5 place-items-center rounded-full border border-white/70 bg-mp-elevated/85 text-mp-primary shadow-[0_6px_16px_-8px_rgba(37,56,42,0.5)] backdrop-blur-md transition-all duration-300 ease-out group-hover:bg-mp-primary group-hover:text-mp-on-accent"
                >
                    <ArrowUpRight className="size-4" strokeWidth={1.8} />
                </span>

                {!disponible ? (
                    <span className="absolute inset-x-0 top-1/2 z-10 flex justify-center">
                        <span className="rounded-full bg-mp-primary/90 px-3.5 py-1.5 text-[9.5px] font-semibold tracking-[0.16em] text-mp-on-accent uppercase backdrop-blur-sm">
                            Agotado
                        </span>
                    </span>
                ) : null}
            </Link>

            <div className="flex flex-1 flex-col px-4 pb-4 pt-3.5">
                <p className="flex min-w-0 items-center gap-1.5 text-[9.5px] font-semibold tracking-[0.16em] text-mp-text-faint uppercase">
                    <Store
                        className="size-3 shrink-0 text-mp-olive"
                        strokeWidth={1.7}
                        aria-hidden="true"
                    />
                    <span className="truncate">{producto.empresa.nombre}</span>
                </p>

                <Link
                    href={`/marketplace/producto/${producto.id}`}
                    className="mt-2 line-clamp-2 text-[14.5px] leading-[1.32] font-semibold tracking-[-0.015em] text-mp-text transition-colors duration-300 hover:text-mp-primary"
                >
                    {producto.nombre}
                </Link>

                <div className="mt-auto pt-3.5">
                    <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
                        <p className="text-[16px] leading-none font-semibold tracking-[-0.03em] text-mp-text tabular-nums sm:text-[18px]">
                            {formatearImporte(producto.precioVenta)}
                        </p>
                        <p className="flex items-center gap-1.5 pb-0.5 text-[10.5px] font-medium text-mp-text-faint">
                            <span
                                aria-hidden="true"
                                className={`size-1.5 rounded-full ${
                                    disponible
                                        ? "bg-mp-success"
                                        : "bg-mp-text-faint/50"
                                }`}
                            />
                            {disponibilidad}
                        </p>
                    </div>

                    <button
                        type="button"
                        disabled={!disponible}
                        onClick={agregarAlCarrito}
                        aria-label={
                            disponible
                                ? `Agregar ${producto.nombre} al carrito`
                                : `${producto.nombre} sin existencias`
                        }
                        className={`mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full text-[12px] font-semibold transition-all duration-300 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mp-primary ${
                            agregado
                                ? "bg-mp-accent text-mp-primary"
                                : disponible
                                  ? "bg-mp-primary text-mp-on-accent hover:bg-mp-primary-hover hover:shadow-[0_14px_26px_-14px_rgba(37,56,42,0.85)] active:scale-[0.985]"
                                  : "cursor-not-allowed border border-mp-border bg-mp-warm/60 text-mp-text-faint/70"
                        }`}
                    >
                        {agregado ? (
                            <Check
                                className="size-3.5"
                                strokeWidth={2.2}
                                aria-hidden="true"
                            />
                        ) : (
                            <Plus
                                className="size-3.5"
                                strokeWidth={2.2}
                                aria-hidden="true"
                            />
                        )}
                        {agregado ? (
                            "Agregado"
                        ) : disponible ? (
                            <>
                                <span className="sm:hidden">Agregar</span>
                                <span className="hidden sm:inline">
                                    Agregar al carrito
                                </span>
                            </>
                        ) : (
                            "Sin existencias"
                        )}
                    </button>

                    <span aria-live="polite" className="sr-only">
                        {agregado
                            ? `${producto.nombre} agregado al carrito`
                            : ""}
                    </span>
                </div>
            </div>
        </article>
    );
}
