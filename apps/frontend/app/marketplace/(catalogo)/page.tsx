import type { Metadata } from "next";
import { apiRequest } from "@/app/lib/api";
import {
    construirConsultaCatalogo,
    esCategoriasPublicas,
    esObjeto,
    esRespuestaCatalogo,
    esTiendaMarketplace,
    type CategoriaPublica,
    type ProductoCatalogo,
    type TiendaMarketplace,
} from "@/app/lib/marketplace";
import {
    VistaInicioMarketplace,
    type DatosInicioMarketplace,
} from "./vista-inicio";

export const metadata: Metadata = {
    title: "Nexo Marketplace",
    description:
        "Descubrí productos de diferentes empresas en un solo lugar. Comprá de forma segura en Nexo Marketplace.",
    alternates: { canonical: "/marketplace" },
};

const CANTIDAD_PRODUCTOS = 8;
const CANTIDAD_NOVEDADES = 4;

function esListaTiendas(
    valor: unknown,
): valor is { tiendas: TiendaMarketplace[] } {
    return (
        esObjeto(valor) &&
        Array.isArray(valor.tiendas) &&
        valor.tiendas.every(esTiendaMarketplace)
    );
}

function esCategorias(
    valor: unknown,
): valor is { categorias: CategoriaPublica[] } {
    return (
        esObjeto(valor) && esCategoriasPublicas(valor.categorias)
    );
}

async function cargarInicio(): Promise<DatosInicioMarketplace> {
    const [
        resultadoPopulares,
        resultadoNovedades,
        resultadoTiendas,
        resultadoCategorias,
    ] = await Promise.allSettled([
        apiRequest(
            `/marketplace/catalogo${construirConsultaCatalogo({
                orden: "populares",
                porPagina: CANTIDAD_PRODUCTOS,
            })}`,
        ),
        apiRequest(
            `/marketplace/catalogo${construirConsultaCatalogo({
                orden: "recientes",
                porPagina: CANTIDAD_PRODUCTOS,
            })}`,
        ),
        apiRequest("/marketplace/tiendas"),
        apiRequest("/marketplace/catalogo/categorias"),
    ]);

    let populares: ProductoCatalogo[] = [];
    let totalProductos: number | null = null;
    let error = "";

    if (resultadoPopulares.status === "fulfilled") {
        const datos = resultadoPopulares.value;
        if (esRespuestaCatalogo(datos)) {
            populares = datos.catalogo.productos;
            totalProductos = datos.catalogo.total;
        }
    } else {
        const motivo = resultadoPopulares.reason;
        error =
            motivo instanceof Error
                ? motivo.message
                : "No se pudo cargar el marketplace.";
    }

    let novedades: ProductoCatalogo[] = [];
    if (resultadoNovedades.status === "fulfilled") {
        const datos = resultadoNovedades.value;
        if (esRespuestaCatalogo(datos)) {
            novedades = datos.catalogo.productos.slice(0, CANTIDAD_NOVEDADES);
        }
    }

    let tiendas: TiendaMarketplace[] = [];
    if (resultadoTiendas.status === "fulfilled") {
        const datos = resultadoTiendas.value;
        if (esListaTiendas(datos)) {
            tiendas = datos.tiendas.filter(
                (tienda) => tienda.productos.length > 0,
            );
        }
    }

    let categorias: CategoriaPublica[] = [];
    if (resultadoCategorias.status === "fulfilled") {
        const datos = resultadoCategorias.value;
        if (esCategorias(datos)) {
            categorias = datos.categorias;
        }
    }

    return { populares, novedades, totalProductos, tiendas, categorias, error };
}

export default async function PaginaInicioMarketplace() {
    const datos = await cargarInicio();
    return <VistaInicioMarketplace datos={datos} />;
}
