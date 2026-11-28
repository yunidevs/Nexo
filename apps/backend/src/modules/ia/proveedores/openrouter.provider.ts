import { z } from "zod";
import { AppError } from "../../../errors/app-error.js";
import type {
    AiProvider,
    HerramientaIaSpec,
    LlamadaHerramientaIa,
    MensajeIaProveedor,
    OpcionesProveedorIa,
    ResultadoGeneracionIa,
} from "../ia.types.js";
import { llamarApiJson, parsearConEsquema } from "./comun.js";

const MODELO_POR_DEFECTO = "meta-llama/llama-3.3-70b-instruct:free";
const BASE_URL = "https://openrouter.ai/api/v1";

const respuestaOpenRouterSchema = z.object({
    choices: z
        .array(
            z.object({
                message: z.object({
                    content: z.string().nullable().optional(),
                    tool_calls: z
                        .array(
                            z.object({
                                id: z.string().optional(),
                                function: z.object({
                                    name: z.string(),
                                    arguments: z.string(),
                                }),
                            }),
                        )
                        .optional(),
                }),
            }),
        )
        .optional(),
    usage: z
        .object({
            prompt_tokens: z.number().optional(),
            completion_tokens: z.number().optional(),
        })
        .optional(),
});

function parsearArgumentos(crudo: string): Record<string, unknown> {
    try {
        const valor: unknown = JSON.parse(crudo);
        if (
            typeof valor === "object" &&
            valor !== null &&
            !Array.isArray(valor)
        ) {
            return valor as Record<string, unknown>;
        }
    } catch {
        // Se devuelve objeto vacío: la validación zod de la herramienta
        // rechazará los parámetros y el modelo podrá corregir.
    }
    return {};
}

function aHerramientasOpenAi(herramientas: HerramientaIaSpec[]) {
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
    datos: z.infer<typeof respuestaOpenRouterSchema>,
): ResultadoGeneracionIa {
    const mensaje = datos.choices?.[0]?.message;
    const llamadas: LlamadaHerramientaIa[] = (mensaje?.tool_calls ?? []).map(
        (llamada, indice) => ({
            id: llamada.id ?? `openrouter-${indice}`,
            nombre: llamada.function.name,
            argumentos: parsearArgumentos(llamada.function.arguments),
        }),
    );
    return {
        texto: (mensaje?.content ?? "").trim(),
        llamadas,
        tokensEntrada: datos.usage?.prompt_tokens ?? 0,
        tokensSalida: datos.usage?.completion_tokens ?? 0,
    };
}

export function createOpenRouterProvider(
    fetcher: typeof fetch = fetch,
): AiProvider {
    const generar = async (
        sistema: string,
        mensajes: MensajeIaProveedor[],
        herramientas: HerramientaIaSpec[],
        opciones: OpcionesProveedorIa,
    ): Promise<ResultadoGeneracionIa> => {
        if (!opciones.apiKey) {
            throw new AppError(
                "IA_SIN_CREDENCIAL",
                "No hay una clave de API configurada para OpenRouter.",
                400,
            );
        }
        const modelo = opciones.modelo || MODELO_POR_DEFECTO;
        const { datos } = await llamarApiJson<unknown>(
            `${BASE_URL}/chat/completions`,
            {
                headers: {
                    Authorization: `Bearer ${opciones.apiKey}`,
                    "HTTP-Referer": "https://nexo-erp.local",
                    "X-Title": "NexoERP Automation",
                },
                body: {
                    model: modelo,
                    temperature: opciones.temperatura,
                    max_tokens: opciones.maxTokens,
                    messages: [
                        { role: "system", content: sistema },
                        ...mensajes.map((mensaje) => ({
                            role: mensaje.rol,
                            content:
                                mensaje.imagenes && mensaje.imagenes.length > 0
                                    ? [
                                          { type: "text", text: mensaje.contenido },
                                          ...mensaje.imagenes.map((imagen) => ({
                                              type: "image_url",
                                              image_url: {
                                                  url: `data:${imagen.mime};base64,${imagen.data}`,
                                              },
                                          })),
                                      ]
                                    : mensaje.contenido,
                        })),
                    ],
                    ...(herramientas.length > 0
                        ? { tools: aHerramientasOpenAi(herramientas) }
                        : {}),
                },
                timeoutMs: opciones.timeoutMs,
                fetcher,
                proveedor: "openrouter",
            },
        );
        return mapearRespuesta(
            parsearConEsquema(
                respuestaOpenRouterSchema,
                datos,
                "openrouter",
            ),
        );
    };

    return {
        nombre: "openrouter",
        soportaImagenes: true,
        generar,
        async probar(opciones) {
            if (!opciones.apiKey) {
                return { ok: false, detalle: "Falta la clave de API." };
            }
            try {
                await generar(
                    "Responde únicamente: ok",
                    [{ rol: "user", contenido: "ok" }],
                    [],
                    {
                        apiKey: opciones.apiKey,
                        modelo: opciones.modelo,
                        temperatura: 0,
                        maxTokens: 8,
                        timeoutMs: opciones.timeoutMs ?? 15_000,
                    },
                );
                return { ok: true };
            } catch (error) {
                return {
                    ok: false,
                    detalle:
                        error instanceof AppError
                            ? error.mensaje
                            : "Error desconocido al conectar con OpenRouter.",
                };
            }
        },
    };
}
