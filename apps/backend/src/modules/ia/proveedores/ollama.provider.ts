import { z } from "zod";
import type {
    AiProvider,
    HerramientaIaSpec,
    LlamadaHerramientaIa,
    MensajeIaProveedor,
    OpcionesProveedorIa,
    ResultadoGeneracionIa,
} from "../ia.types.js";
import { llamarApiJson, parsearConEsquema } from "./comun.js";

const MODELO_POR_DEFECTO = "llama3.1";

const respuestaOllamaSchema = z.object({
    message: z.object({
        content: z.string().optional(),
        tool_calls: z
            .array(
                z.object({
                    function: z.object({
                        name: z.string(),
                        arguments: z.record(z.string(), z.unknown()).optional(),
                    }),
                }),
            )
            .optional(),
    }),
    prompt_eval_count: z.number().optional(),
    eval_count: z.number().optional(),
});

function aHerramientasOllama(herramientas: HerramientaIaSpec[]) {
    return herramientas.map((herramienta) => ({
        type: "function",
        function: {
            name: herramienta.nombre,
            description: herramienta.descripcion,
            parameters: herramienta.parametros,
        },
    }));
}

function mapearRespuesta(
    datos: z.infer<typeof respuestaOllamaSchema>,
): ResultadoGeneracionIa {
    return {
        texto: (datos.message.content ?? "").trim(),
        llamadas: (datos.message.tool_calls ?? []).map(
            (llamada, indice): LlamadaHerramientaIa => ({
                id: `ollama-${indice}`,
                nombre: llamada.function.name,
                argumentos: llamada.function.arguments ?? {},
            }),
        ),
        tokensEntrada: datos.prompt_eval_count ?? 0,
        tokensSalida: datos.eval_count ?? 0,
    };
}

export function createOllamaProvider(
    fetcher: typeof fetch = fetch,
): AiProvider {
    const generar = async (
        sistema: string,
        mensajes: MensajeIaProveedor[],
        herramientas: HerramientaIaSpec[],
        opciones: OpcionesProveedorIa,
    ): Promise<ResultadoGeneracionIa> => {
        const baseUrl = (opciones.baseUrl ?? "http://localhost:11434").replace(
            /\/+$/,
            "",
        );
        const modelo = opciones.modelo || MODELO_POR_DEFECTO;
        const { datos } = await llamarApiJson<unknown>(
            `${baseUrl}/api/chat`,
            {
                body: {
                    model: modelo,
                    stream: false,
                    messages: [
                        { role: "system", content: sistema },
                        ...mensajes.map((mensaje) => ({
                            role: mensaje.rol,
                            content: mensaje.contenido,
                            ...(mensaje.imagenes && mensaje.imagenes.length > 0
                                ? {
                                      images: mensaje.imagenes.map(
                                          (imagen) => imagen.data,
                                      ),
                                  }
                                : {}),
                        })),
                    ],
                    ...(herramientas.length > 0
                        ? { tools: aHerramientasOllama(herramientas) }
                        : {}),
                    options: {
                        temperature: opciones.temperatura,
                        num_predict: opciones.maxTokens,
                    },
                },
                timeoutMs: opciones.timeoutMs,
                fetcher,
                proveedor: "ollama",
            },
        );
        return mapearRespuesta(
            parsearConEsquema(respuestaOllamaSchema, datos, "ollama"),
        );
    };

    return {
        nombre: "ollama",
        soportaImagenes: true,
        generar,
        async probar(opciones) {
            try {
                const baseUrl = (
                    opciones.baseUrl ?? "http://localhost:11434"
                ).replace(/\/+$/, "");
                await llamarApiJson<unknown>(`${baseUrl}/api/tags`, {
                    metodo: "GET",
                    timeoutMs: opciones.timeoutMs ?? 8_000,
                    fetcher,
                    proveedor: "ollama",
                });
                return { ok: true };
            } catch {
                return {
                    ok: false,
                    detalle:
                        "No se pudo conectar con Ollama. Verifica que el servicio esté en ejecución.",
                };
            }
        },
    };
}
