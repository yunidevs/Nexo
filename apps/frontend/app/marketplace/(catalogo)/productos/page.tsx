import type { Metadata } from "next";
import { Suspense } from "react";
import { apiRequest } from "@/app/lib/api";
import {
    construirConsultaCatalogo,
    consultaCatalogoDesdeParametros,
    esCategoriasPublicas,
    esListaTiendas,
    esObjeto,
    esRespuestaCatalogo,
    type CategoriaPublica,
    type ResultadoCatalogo,
} from "@/app/lib/marketplace";
import {
    CatalogoCliente,
    type DatosCatalogoCliente,
} from "./catalogo-cliente";

export const metadata: Metadata = {
    title: "Productos",
    description:
        "Explorá el catálogo completo de Nexo Marketplace: productos de todas las tiendas con filtros por categoría, precio y disponibilidad.",
    alternates: { canonical: "/marketplace/productos" },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function parametrosDesdeSearchParams(
    searchParams: Record<string, string | string[] | undefined>,
): URLSearchParams {
    const parametros = new URLSearchParams();
    for (const [clave, valor] of Object.entries(searchParams)) {
        const texto = Array.isArray(valor) ? valor[0] : valor;
        if (texto) parametros.set(clave, texto);
    }
    return parametros;
}

async function cargarCatalogo(
    consulta: ReturnType<typeof consultaCatalogoDesdeParametros>,
): Promise<DatosCatalogoCliente> {
    const [resultadoCatalogo, resultadoCategorias, resultadoTiendas] =
        await Promise.allSettled([
            apiRequest(
                `/marketplace/catalogo${construirConsultaCatalogo(consulta)}`,
            ),
            apiRequest("/marketplace/catalogo/categorias"),
            apiRequest("/marketplace/tiendas"),
        ]);

    let resultado: ResultadoCatalogo | null = null;
    let error = "";
    if (resultadoCatalogo.status === "fulfilled") {
        const datos = resultadoCatalogo.value;
        if (esRespuestaCatalogo(datos)) {
            resultado = datos.catalogo;
        } else {
            error = "La API devolvió el catálogo con un formato no válido.";
        }
    } else {
        const motivo = resultadoCatalogo.reason;
        error =
            motivo instanceof Error
                ? motivo.message
                : "No se pudo cargar el catálogo.";
    }

    let categorias: CategoriaPublica[] = [];
    if (resultadoCategorias.status === "fulfilled") {
        const datos = resultadoCategorias.value;
        if (esObjeto(datos) && esCategoriasPublicas(datos.categorias)) {
            categorias = datos.categorias;
        }
    }

    let nombresEmpresas: Record<string, string> = {};
    if (resultadoTiendas.status === "fulfilled") {
        const datos = resultadoTiendas.value;
        if (esListaTiendas(datos)) {
            nombresEmpresas = Object.fromEntries(
                datos.tiendas.map((tienda) => [tienda.slug, tienda.nombre]),
            );
        }
    }

    return { resultado, categorias, nombresEmpresas, error };
}

export default async function PaginaProductosMarketplace({
    searchParams,
}: {
    searchParams: SearchParams;
}) {
    const parametros = parametrosDesdeSearchParams(await searchParams);
    const consulta = consultaCatalogoDesdeParametros(parametros);
    const datos = await cargarCatalogo(consulta);

    return (
        <Suspense
            fallback={
                <p className="py-20 text-center text-[13px] text-mp-text-soft">
                    Cargando el catálogo...
                </p>
            }
        >
            <CatalogoCliente datos={datos} />
        </Suspense>
    );
}
