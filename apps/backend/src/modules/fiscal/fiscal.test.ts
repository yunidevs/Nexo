import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
    crearAdaptadorHttp,
    obtenerAdaptadorFiscal,
    type DatosFacturaFiscal,
} from "./adaptador-fiscal.js";

const factura: DatosFacturaFiscal = {
    facturaId: "f1",
    numero: 7,
    fecha: "2026-11-27T00:00:00.000Z",
    clienteNombre: "Cliente SA",
    subtotal: 100,
    descuento: 0,
    impuesto: 22,
    total: 122,
    detalles: [
        {
            descripcion: "Producto",
            cantidad: 1,
            precioUnitario: 100,
            subtotal: 100,
            tasaIva: 22,
            impuesto: 22,
        },
    ],
};

const CLAVES = [
    "CFE_PROVEEDOR_URL",
    "CFE_PROVEEDOR_TOKEN",
    "CFE_PROVEEDOR_TIMEOUT_MS",
] as const;

const valoresOriginales = new Map<string, string | undefined>();

function fijarEnv(clave: string, valor: string | undefined) {
    if (!valoresOriginales.has(clave)) {
        valoresOriginales.set(clave, process.env[clave]);
    }
    if (valor === undefined) {
        delete process.env[clave];
    } else {
        process.env[clave] = valor;
    }
}

afterEach(() => {
    for (const clave of CLAVES) {
        const original = valoresOriginales.get(clave);
        if (original === undefined) {
            delete process.env[clave];
        } else {
            process.env[clave] = original;
        }
    }
    valoresOriginales.clear();
});

describe("adaptador fiscal HTTP", () => {
    it("devuelve PENDIENTE cuando no hay proveedor configurado", async () => {
        for (const clave of CLAVES) fijarEnv(clave, undefined);
        const resultado = await crearAdaptadorHttp("UY").timbrar(factura);
        assert.equal(resultado.estado, "PENDIENTE");
        assert.match(resultado.motivo ?? "", /CFE_PROVEEDOR_URL/);
    });

    it("timbra correctamente cuando el proveedor responde", async () => {
        fijarEnv("CFE_PROVEEDOR_URL", "https://proveedor.test/cfe");
        fijarEnv("CFE_PROVEEDOR_TOKEN", "secreto");
        const fetchOriginal = globalThis.fetch;
        let cuerpoRecibido: unknown;
        let authRecibido: string | null = null;
        globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
            cuerpoRecibido = JSON.parse(String(init?.body));
            authRecibido = new Headers(init?.headers).get("authorization");
            return new Response(
                JSON.stringify({ cfeNumero: "CFE-000123", cfeFecha: "2026-11-27" }),
                { status: 200, headers: { "content-type": "application/json" } },
            );
        }) as typeof fetch;
        try {
            const resultado = await obtenerAdaptadorFiscal("uy").timbrar(factura);
            assert.equal(resultado.estado, "TIMBRADO");
            assert.equal(resultado.cfeNumero, "CFE-000123");
            assert.equal(authRecibido, "Bearer secreto");
            assert.equal(
                (cuerpoRecibido as DatosFacturaFiscal).numero,
                7,
            );
        } finally {
            globalThis.fetch = fetchOriginal;
        }
    });

    it("reporta ERROR cuando el proveedor responde con fallo HTTP", async () => {
        fijarEnv("CFE_PROVEEDOR_URL", "https://proveedor.test/cfe");
        const fetchOriginal = globalThis.fetch;
        globalThis.fetch = (async () =>
            new Response("caído", { status: 503 })) as typeof fetch;
        try {
            const resultado = await crearAdaptadorHttp("UY").timbrar(factura);
            assert.equal(resultado.estado, "ERROR");
            assert.match(resultado.motivo ?? "", /503/);
        } finally {
            globalThis.fetch = fetchOriginal;
        }
    });
});
