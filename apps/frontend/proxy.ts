import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
    const protocoloReenviado = request.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim()
        .toLowerCase();
    const hostReenviado = request.headers
        .get("x-forwarded-host")
        ?.split(",")[0]
        ?.trim();
    let hostExterno = request.nextUrl.hostname;
    let puertoExterno: string | undefined;
    let hostReenviadoValido = false;
    let hostnameExterno = request.nextUrl.hostname;
    if (hostReenviado) {
        try {
            const hostAnalizado = new URL(`http://${hostReenviado}`);
            if (
                hostAnalizado.pathname === "/" &&
                !hostAnalizado.username &&
                !hostAnalizado.password
            ) {
                hostExterno = hostAnalizado.hostname;
                puertoExterno = hostAnalizado.port;
                hostnameExterno = hostAnalizado.hostname;
                hostReenviadoValido = true;
            }
        } catch {
            // Si el proxy envía un host inválido, conserva el host de la petición.
        }
    }
    const esHttps =
        protocoloReenviado === "https" ||
        (!protocoloReenviado && request.nextUrl.protocol === "https:");
    const hostLocal = ["localhost", "127.0.0.1", "[::1]"].includes(
        hostnameExterno,
    );

    if (process.env.NODE_ENV === "production" && !esHttps && !hostLocal) {
        const destinoSeguro = new URL(request.url);
        destinoSeguro.protocol = "https:";
        if (hostReenviadoValido) {
            destinoSeguro.hostname = hostExterno;
            destinoSeguro.port = puertoExterno ?? "";
        }
        return NextResponse.redirect(destinoSeguro, 308);
    }

    if (
        request.nextUrl.pathname === "/automatizacion-ia" ||
        request.nextUrl.pathname.startsWith("/automatizacion-ia/") ||
        request.nextUrl.pathname === "/whatsapp" ||
        request.nextUrl.pathname.startsWith("/whatsapp/")
    ) {
        return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    const respuesta = NextResponse.next();
    const rutasPrivadas = [
        "/auth",
        "/cuenta",
        "/dashboard",
        "/clientes",
        "/productos",
        "/inventario",
        "/categorias",
        "/proveedores",
        "/compras",
        "/ventas",
        "/facturas",
        "/cartera",
        "/reportes",
        "/empresa",
        "/usuarios",
        "/contabilidad",
        "/whatsapp",
        "/automatizacion-ia",
        "/seguimiento-pedido",
        "/marketplace/gestion",
        "/marketplace/resultado",
        "/marketplace/seguimiento",
    ];
    if (
        rutasPrivadas.some(
            (ruta) =>
                request.nextUrl.pathname === ruta ||
                request.nextUrl.pathname.startsWith(`${ruta}/`),
        )
    ) {
        respuesta.headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    if (esHttps) {
        respuesta.headers.set(
            "Strict-Transport-Security",
            "max-age=31536000",
        );
    }
    return respuesta;
}

// Rutas privadas o transaccionales: nunca deben indexarse. Se declara con
// la cabecera X-Robots-Tag (visible para el crawler aunque la página sea
// un client component) además del `disallow` de robots.txt para las rutas
// del ERP. Las páginas del marketplace que requieren sesión o muestran un
// resultado puntual sí se rastrean para que el noindex sea efectivo.
// El matcher debe ser un literal estático para que Next lo analice en
// compilación.
export const config = {
    matcher: [
        "/((?!_next/static|_next/image).*)",
    ],
};
