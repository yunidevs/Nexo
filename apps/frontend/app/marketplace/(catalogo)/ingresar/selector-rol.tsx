"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Store, UserRound } from "lucide-react";
import { useState } from "react";
import {
    contenedor,
    eyebrow,
} from "@/app/components/marketplace/estilos";

type Rol = "cliente" | "empresa";

const opciones: {
    rol: Rol;
    titulo: string;
    descripcion: string;
    detalle: string;
    icono: typeof UserRound;
    destino: string;
}[] = [
    {
        rol: "cliente",
        titulo: "Soy cliente",
        descripcion: "Comprá en el marketplace",
        detalle:
            "Ingresá para seguir tus pedidos, volver a comprar y gestionar tu cuenta de comprador.",
        icono: UserRound,
        destino: "/cuenta/ingresar",
    },
    {
        rol: "empresa",
        titulo: "Tengo una empresa",
        descripcion: "Gestioná tu negocio",
        detalle:
            "Ingresá al panel para administrar ventas, stock, clientes, facturación y tu tienda online.",
        icono: Store,
        destino: "/auth/login",
    },
];

export function SelectorRol() {
    const router = useRouter();
    const [rol, setRol] = useState<Rol | null>(null);

    const elegido = opciones.find((opcion) => opcion.rol === rol);

    return (
        <main className={`${contenedor} flex flex-1 items-center py-10 sm:py-14`}>
            <div className="mx-auto w-full max-w-2xl">
                <Link
                    href="/marketplace"
                    className="mb-8 inline-flex items-center gap-1.5 text-[12px] font-medium text-mp-text-soft transition-colors hover:text-mp-primary"
                >
                    <ArrowLeft className="size-3.5" aria-hidden="true" />
                    Volver al marketplace
                </Link>

                <p className={eyebrow}>Acceso</p>
                <h1 className="mt-3 font-serif text-[1.9rem] leading-tight text-mp-text sm:text-[2.2rem]">
                    ¿Cómo querés ingresar?
                </h1>
                <p className="mt-2 max-w-lg text-sm leading-6 text-mp-text-soft">
                    Elegí tu perfil para continuar al ingreso correspondiente.
                </p>

                <div
                    role="radiogroup"
                    aria-label="Perfil de ingreso"
                    className="mt-8 grid gap-4 sm:grid-cols-2"
                >
                    {opciones.map((opcion) => {
                        const Icono = opcion.icono;
                        const activo = rol === opcion.rol;
                        return (
                            <button
                                key={opcion.rol}
                                type="button"
                                role="radio"
                                aria-checked={activo}
                                onClick={() => setRol(opcion.rol)}
                                className={`group relative flex flex-col items-start rounded-[16px] border bg-mp-elevated p-6 text-left transition-all duration-300 ease-out sm:p-7 ${
                                    activo
                                        ? "border-mp-primary shadow-[0_18px_36px_-24px_rgba(37,56,42,0.55)]"
                                        : "border-mp-border hover:-translate-y-0.5 hover:border-mp-primary/40"
                                }`}
                            >
                                <span
                                    className={`absolute right-5 top-5 grid size-6 place-items-center rounded-full border transition-colors duration-300 ${
                                        activo
                                            ? "border-mp-primary bg-mp-primary text-mp-on-accent"
                                            : "border-mp-border text-transparent group-hover:border-mp-primary/40"
                                    }`}
                                    aria-hidden="true"
                                >
                                    <Check className="size-3.5" />
                                </span>

                                <span
                                    className={`grid size-12 place-items-center rounded-[12px] transition-colors duration-300 ${
                                        activo
                                            ? "bg-mp-primary text-mp-on-accent"
                                            : "bg-mp-chip text-mp-olive group-hover:bg-mp-primary/10 group-hover:text-mp-primary"
                                    }`}
                                >
                                    <Icono className="size-6" strokeWidth={1.6} />
                                </span>

                                <span className="mt-5 font-serif text-[1.15rem] leading-tight text-mp-text">
                                    {opcion.titulo}
                                </span>
                                <span className="mt-0.5 text-[12px] font-semibold tracking-[0.04em] text-mp-olive uppercase">
                                    {opcion.descripcion}
                                </span>
                                <span className="mt-3 text-[13px] leading-6 text-mp-text-soft">
                                    {opcion.detalle}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <button
                    type="button"
                    disabled={!elegido}
                    onClick={() => elegido && router.push(elegido.destino)}
                    className="mt-8 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-mp-text px-6 text-[14px] font-semibold text-mp-surface transition-all duration-300 ease-out hover:bg-black hover:shadow-[0_16px_32px_-18px_rgba(0,0,0,0.6)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mp-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0 disabled:hover:shadow-none sm:w-auto sm:min-w-56"
                >
                    Continuar
                    <ArrowRight className="size-4" aria-hidden="true" />
                </button>
            </div>
        </main>
    );
}
