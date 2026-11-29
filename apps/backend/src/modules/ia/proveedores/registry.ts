import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../../../config.js";
import { descifrarSecreto } from "../../comun/cifrado.js";
import type {
    AiProvider,
    OpcionesProveedorIa,
    ProveedorIaNombre,
} from "../ia.types.js";
import { esProveedorIa } from "../ia.types.js";
import { createGeminiProvider } from "./gemini.provider.js";
import { createOllamaProvider } from "./ollama.provider.js";
import { createOpenRouterProvider } from "./openrouter.provider.js";

export interface ProveedorResuelto {
    proveedor: AiProvider;
    nombre: ProveedorIaNombre;
    modelo?: string | undefined;
    apiKey?: string | undefined;
    baseUrl?: string | undefined;
}

export interface ConfiguracionIaEfectiva {
    proveedorPrincipal: string;
    modeloPrincipal: string | null;
    proveedorFallback: string | null;
    modeloFallback: string | null;
    apiKeyCifrada: string | null;
    temperatura: number;
    maxTokens: number;
    timeoutMs: number;
    maxIteracionesHerramientas: number;
    maxMensajesContexto: number;
}

const MODELOS_POR_DEFECTO: Record<ProveedorIaNombre, string> = {
    gemini: "gemini-3.1-flash-lite",
    openrouter: "nvidia/nemotron-3.5-lightning:free",
    ollama: "llama3.1",
};

function crearProveedor(nombre: ProveedorIaNombre): AiProvider {
    switch (nombre) {
        case "gemini":
            return createGeminiProvider();
        case "openrouter":
            return createOpenRouterProvider();
        case "ollama":
            return createOllamaProvider();
    }
}

function apiKeyGlobal(
    nombre: ProveedorIaNombre,
    config: AppConfig,
): string | undefined {
    if (nombre === "gemini") return config.geminiApiKey || undefined;
    if (nombre === "openrouter") {
        return config.openrouterApiKey || undefined;
    }
    return undefined; // Ollama no usa API key.
}

/**
 * Resuelve la cadena ordenada de proveedores a intentar: primero el
 * principal y luego el fallback si está configurado y es distinto. La API
 * key se toma de la configuración cifrada de la empresa o, en su defecto,
 * de la variable de entorno global.
 */
export function resolverCadenaProveedores(
    configuracion: ConfiguracionIaEfectiva,
    config: AppConfig,
    jwtSecret: string,
): ProveedorResuelto[] {
    const candidatos: {
        nombre: string;
        modelo: string | null;
    }[] = [
        {
            nombre: configuracion.proveedorPrincipal,
            modelo: configuracion.modeloPrincipal,
        },
        {
            nombre: configuracion.proveedorFallback ?? "",
            modelo: configuracion.modeloFallback,
        },
    ];

    let apiKeyEmpresa: string | undefined;
    if (configuracion.apiKeyCifrada) {
        try {
            apiKeyEmpresa = descifrarSecreto(
                configuracion.apiKeyCifrada,
                jwtSecret,
            );
        } catch {
            apiKeyEmpresa = undefined;
        }
    }

    const cadena: ProveedorResuelto[] = [];
    const vistos = new Set<string>();
    let esPrincipal = true;
    for (const candidato of candidatos) {
        if (!esProveedorIa(candidato.nombre)) continue;
        if (vistos.has(candidato.nombre)) continue;
        vistos.add(candidato.nombre);
        // La clave de la empresa solo se envía a su proveedor principal:
        // nunca se comparten credenciales entre proveedores distintos.
        const apiKey = esPrincipal
            ? (apiKeyEmpresa ?? apiKeyGlobal(candidato.nombre, config))
            : apiKeyGlobal(candidato.nombre, config);
        esPrincipal = false;
        cadena.push({
            proveedor: crearProveedor(candidato.nombre),
            nombre: candidato.nombre,
            modelo:
                candidato.modelo?.trim() ||
                MODELOS_POR_DEFECTO[candidato.nombre],
            apiKey,
            ...(candidato.nombre === "ollama"
                ? { baseUrl: config.ollamaBaseUrl }
                : {}),
        });
    }
    return cadena;
}

/** Carga la configuración IA de la empresa (o valores por defecto). */
export async function cargarConfiguracionIa(
    prisma: PrismaClient,
    empresaId: string,
): Promise<ConfiguracionIaEfectiva> {
    const fila = await prisma.configuracionAsistenteIA.findUnique({
        where: { empresaId },
    });
    return {
        proveedorPrincipal: fila?.proveedorPrincipal ?? "gemini",
        modeloPrincipal: fila?.modeloPrincipal ?? null,
        proveedorFallback: fila?.proveedorFallback ?? null,
        modeloFallback: fila?.modeloFallback ?? null,
        apiKeyCifrada: fila?.apiKeyCifrada ?? null,
        temperatura: fila ? Number(fila.temperatura) : 0.3,
        maxTokens: fila?.maxTokens ?? 1024,
        timeoutMs: fila?.timeoutMs ?? 30000,
        maxIteracionesHerramientas:
            fila?.maxIteracionesHerramientas ?? 6,
        maxMensajesContexto: fila?.maxMensajesContexto ?? 20,
    };
}
