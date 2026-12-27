import { redirect } from "next/navigation";

/**
 * La portada del marketplace ES el catálogo. Esta ruta se conserva como
 * alias para no romper enlaces externos o internos antiguos: redirige a
 * `/marketplace` conservando los parámetros de búsqueda y filtros.
 */
export default async function PaginaProductosLegacy({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const parametros = await searchParams;
    const consulta = new URLSearchParams();
    for (const [clave, valor] of Object.entries(parametros)) {
        const texto = Array.isArray(valor) ? valor[0] : valor;
        if (texto) consulta.set(clave, texto);
    }
    const sufijo = consulta.size > 0 ? `?${consulta.toString()}` : "";
    redirect(`/marketplace${sufijo}`);
}
