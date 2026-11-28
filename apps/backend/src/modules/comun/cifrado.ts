import {
    createCipheriv,
    createDecipheriv,
    createHash,
    randomBytes,
} from "node:crypto";

/**
 * Cifrado simétrico AES-256-GCM para secretos almacenados en base de datos
 * (tokens de WhatsApp, API keys de proveedores de IA).
 *
 * La clave se deriva del secreto JWT de la aplicación mediante SHA-256, de
 * modo que rotar JWT_ACCESS_SECRET invalida los secretos cifrados (habrá
 * que volver a cargarlos). El formato almacenado es
 * `v1.<iv>.<tag>.<datos>` en base64url; nunca se guarda texto plano.
 */

const VERSION = "v1";
const ALGORITMO = "aes-256-gcm";
const LONGITUD_IV = 12;

function claveDerivada(secreto: string): Buffer {
    return createHash("sha256").update(`nexo-ia:${secreto}`).digest();
}

export function cifrarSecreto(
    texto: string,
    secreto: string,
): string {
    if (!secreto) {
        throw new Error(
            "No se puede cifrar un secreto sin clave de aplicación.",
        );
    }
    const iv = randomBytes(LONGITUD_IV);
    const cifrador = createCipheriv(ALGORITMO, claveDerivada(secreto), iv);
    const cifrado = Buffer.concat([
        cifrador.update(texto, "utf8"),
        cifrador.final(),
    ]);
    const tag = cifrador.getAuthTag();
    return [
        VERSION,
        iv.toString("base64url"),
        tag.toString("base64url"),
        cifrado.toString("base64url"),
    ].join(".");
}

export function descifrarSecreto(
    valor: string,
    secreto: string,
): string {
    if (!secreto) {
        throw new Error(
            "No se puede descifrar un secreto sin clave de aplicación.",
        );
    }
    const partes = valor.split(".");
    if (partes.length !== 4 || partes[0] !== VERSION) {
        throw new Error("El secreto cifrado tiene un formato no válido.");
    }
    const [, ivTexto, tagTexto, datosTexto] = partes;
    const descifrador = createDecipheriv(
        ALGORITMO,
        claveDerivada(secreto),
        Buffer.from(ivTexto ?? "", "base64url"),
    );
    descifrador.setAuthTag(Buffer.from(tagTexto ?? "", "base64url"));
    return Buffer.concat([
        descifrador.update(Buffer.from(datosTexto ?? "", "base64url")),
        descifrador.final(),
    ]).toString("utf8");
}

/** Últimos caracteres visibles de un secreto para mostrar en el panel. */
export function enmascararSecreto(valor: string | null | undefined): string {
    if (!valor) return "";
    const visible = valor.slice(-4);
    return `••••••••${visible}`;
}
