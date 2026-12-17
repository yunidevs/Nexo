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

const MODELO_POR_DEFECTO = "gemini-3.1-flash-lite";

const respuestaGeminiSchema = z.object({
    candidates: z
        .array(
            z.object({
                content: z
                    .object({
                        parts: z
                            .array(
                                z.object({
                                    text: z.string().optional(),
                                    functionCall: z
                                        .object({
                                            name: z.string(),
                                            args: z
                                                .record(z.string(), z.unknown())
                                                .optional(),
                                        })
                                        .optional(),
                                }),
                            )
                            .optional(),
                    })
                    .optional(),
            }),
        )
        .optional(),
    usageMetadata: z
        .object({
            promptTokenCount: z.number().optional(),
            candidatesTokenCount: z.number().optional(),
        })
        .optional(),
});

function aFuncionDeclaraciones(herramientas: HerramientaIaSpec[]) {
    return herramientas.map((herramienta) => ({
        name: herramienta.nombre,
        description: herramienta.descripcion,
        parameters: herramienta.parametros,
    }));
}

function mapearRespuesta(
    datos: z.infer<typeof respuestaGeminiSchema>,
): ResultadoGeneracionIa {
    const partes =
        datos.candidates?.[0]?.content?.parts ?? [];
    const textos: string[] = [];
    const llamadas: LlamadaHerramientaIa[] = [];
    partes.forEach((parte, indice) => {
        if (typeof parte.text === "string" && parte.text.length > 0) {
            textos.push(parte.text);
        }
        if (parte.functionCall) {
            llamadas.push({
                id: `gemini-${indice}`,
                nombre: parte.functionCall.name,
                argumentos: parte.functionCall.args ?? {},
            });
        }
    });
    return {
        texto: textos.join("\n").trim(),
        llamadas,
        tokensEntrada: datos.usageMetadata?.promptTokenCount ?? 0,
        tokensSalida: datos.usageMetadata?.candidatesTokenCount ?? 0,
    };
}

export function createGeminiProvider(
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
                "No hay una clave de API configurada para Gemini.",
                400,
            );
        }
        const modelo = opciones.modelo || MODELO_POR_DEFECTO;
        const { datos } = await llamarApiJson<unknown>(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
            {
                headers: { "x-goog-api-key": opciones.apiKey },
                body: {
                    system_instruction: {
                        parts: [{ text: sistema }],
                    },
                    contents: mensajes.map((mensaje) => ({
                        role: mensaje.rol === "assistant" ? "model" : "user",
                        parts: [
                            { text: mensaje.contenido },
                            ...(mensaje.imagenes ?? []).map((imagen) => ({
                                inline_data: {
                                    mime_type: imagen.mime,
                                    data: imagen.data,
                                },
                            })),
                        ],
                    })),
                    ...(herramientas.length > 0
                        ? {
                              tools: [
                                  {
                                      function_declarations:
                                          aFuncionDeclaraciones(herramientas),
                                  },
                              ],
                          }
                        : {}),
                    generationConfig: {
                        temperature: opciones.temperatura,
                        maxOutputTokens: opciones.maxTokens,
                    },
                },
                timeoutMs: opciones.timeoutMs,
                fetcher,
                proveedor: "gemini",
            },
        );
        return mapearRespuesta(
            parsearConEsquema(respuestaGeminiSchema, datos, "gemini"),
        );
    };

    return {
        nombre: "gemini",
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
                            : "Error desconocido al conectar con Gemini.",
                };
            }
        },
    };
}
