import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
    if (
        request.nextUrl.pathname === "/automatizacion-ia" ||
        request.nextUrl.pathname.startsWith("/automatizacion-ia/") ||
        request.nextUrl.pathname === "/whatsapp" ||
        request.nextUrl.pathname.startsWith("/whatsapp/")
    ) {
        return NextResponse.redirect(new URL("/dashboard", request.url));
    }
    const respuesta = NextResponse.next();
    respuesta.headers.set("X-Robots-Tag", "noindex, nofollow");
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
        "/auth/:path*",
        "/cuenta/:path*",
        "/dashboard/:path*",
        "/clientes/:path*",
        "/productos/:path*",
        "/inventario/:path*",
        "/categorias/:path*",
        "/proveedores/:path*",
        "/compras/:path*",
        "/ventas/:path*",
        "/facturas/:path*",
        "/cartera/:path*",
        "/reportes/:path*",
        "/empresa/:path*",
        "/usuarios/:path*",
        "/contabilidad/:path*",
        "/whatsapp/:path*",
        "/automatizacion-ia/:path*",
        "/seguimiento-pedido/:path*",
        "/marketplace/gestion/:path*",
        "/marketplace/resultado/:path*",
        "/marketplace/seguimiento/:path*",
    ],
};
