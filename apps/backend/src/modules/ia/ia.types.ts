/**
 * Tipos compartidos del módulo de IA. La interfaz del proveedor es el
 * denominador común de Gemini, OpenRouter y Ollama: mensajes de texto,
 * herramientas con JSON Schema y llamadas a funciones.
 */

export const PROVEEDORES_IA = ["gemini", "openrouter", "ollama"] as const;
export type ProveedorIaNombre = (typeof PROVEEDORES_IA)[number];

export function esProveedorIa(valor: unknown): valor is ProveedorIaNombre {
    return (
        typeof valor === "string" &&
        (PROVEEDORES_IA as readonly string[]).includes(valor)
    );
}

export interface ImagenMensajeIa {
    mime: string;
    /** Contenido en base64 (sin prefijo data:). */
    data: string;
}

export interface MensajeIaProveedor {
    rol: "user" | "assistant";
    contenido: string;
    imagenes?: ImagenMensajeIa[];
}

export interface HerramientaIaSpec {
    nombre: string;
    descripcion: string;
    /** JSON Schema del objeto de parámetros. */
    parametros: Record<string, unknown>;
}

export interface LlamadaHerramientaIa {
    id: string;
    nombre: string;
    argumentos: Record<string, unknown>;
}

export interface ResultadoGeneracionIa {
    texto: string;
    llamadas: LlamadaHerramientaIa[];
    tokensEntrada: number;
    tokensSalida: number;
}

export interface OpcionesProveedorIa {
    apiKey?: string | undefined;
    modelo?: string | undefined;
    baseUrl?: string | undefined;
    temperatura: number;
    maxTokens: number;
    timeoutMs: number;
}

export interface PruebaProveedorIa {
    ok: boolean;
    detalle?: string | undefined;
}

export interface AiProvider {
    readonly nombre: ProveedorIaNombre;
    /** true si el modelo admite imágenes en los mensajes del usuario. */
    readonly soportaImagenes: boolean;
    generar(
        sistema: string,
        mensajes: MensajeIaProveedor[],
        herramientas: HerramientaIaSpec[],
        opciones: OpcionesProveedorIa,
    ): Promise<ResultadoGeneracionIa>;
    probar(
        opciones: Pick<OpcionesProveedorIa, "apiKey" | "modelo" | "baseUrl" | "timeoutMs">,
    ): Promise<PruebaProveedorIa>;
}

/** Estado del borrador de pedido dentro de ConversacionIA.contexto. */
export interface ItemBorradorPedido {
    productoId: string;
    nombre: string;
    cantidad: number;
    precioUnitario: string;
    disponible: number;
}

export interface DatosClienteBorrador {
    nombre?: string | undefined;
    correo?: string | undefined;
    telefono?: string | undefined;
    departamento?: string | undefined;
    localidad?: string | undefined;
    direccion?: string | undefined;
}

export interface PedidoBorradorIa {
    estado: "RECOLECTANDO" | "LISTO_PARA_CONFIRMAR" | "CREADO";
    items: ItemBorradorPedido[];
    datosCliente: DatosClienteBorrador;
    faltantes: string[];
    resumen: string;
    claveIdempotencia: string;
    pedidoId?: string | undefined;
    urlPago?: string | undefined;
    creadoEn: string;
    actualizadoEn: string;
}

export interface ContextoConversacionIa {
    pedidoBorrador?: PedidoBorradorIa;
    ultimoAvisoFueraHorario?: string;
    productosVistos?: string[];
}
