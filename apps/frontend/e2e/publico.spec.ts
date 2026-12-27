import { expect, test } from "@playwright/test";

test.describe("páginas públicas", () => {
    test("la portada carga con su titular y llamadas a la acción", async ({
        page,
    }) => {
        await page.goto("/");
        await expect(
            page.getByRole("heading", { level: 1 }),
        ).toContainText("Tu negocio");
        await expect(
            page.getByRole("link", { name: "Descubrir Marketplace" }),
        ).toBeVisible();
    });

    test("el marketplace muestra el catálogo o un estado vacío controlado", async ({
        page,
    }) => {
        await page.goto("/marketplace");
        await expect(page).toHaveTitle(/ProNexoHub Marketplace/);
        // La página no debe quedar en blanco ni mostrar error fatal.
        await expect(page.locator("body")).not.toBeEmpty();
    });

    test("las rutas privadas declaran noindex", async ({ request }) => {
        const respuesta = await request.get("/dashboard");
        expect(respuesta.headers()["x-robots-tag"]).toContain("noindex");
    });

    test("las páginas públicas no declaran noindex", async ({ request }) => {
        const respuesta = await request.get("/marketplace");
        expect(respuesta.headers()["x-robots-tag"]).toBeUndefined();
    });
});

test.describe("aplicación instalable", () => {
    test("publica un manifest instalable con todos los iconos declarados", async ({
        request,
    }) => {
        const respuesta = await request.get("/manifest.webmanifest");
        expect(respuesta.ok()).toBeTruthy();

        const manifest = await respuesta.json();
        expect(manifest).toMatchObject({
            name: "ProNexoHub",
            short_name: "ProNexoHub",
            display: "standalone",
            start_url: "/dashboard",
            scope: "/",
        });
        expect(manifest.icons).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ sizes: "192x192" }),
                expect.objectContaining({ sizes: "512x512" }),
                expect.objectContaining({
                    sizes: "512x512",
                    purpose: "maskable",
                }),
            ]),
        );

        for (const icon of manifest.icons) {
            const respuestaIcono = await request.get(icon.src);
            expect(respuestaIcono.ok()).toBeTruthy();
            expect(respuestaIcono.headers()["content-type"]).toContain(
                "image/png",
            );
        }

        const pagina = await request.get("/");
        const html = await pagina.text();
        expect(html).toContain('rel="manifest"');
        expect(html).toContain('rel="apple-touch-icon"');
    });

    test("explica la instalación en Safari iOS y recuerda el descarte", async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.addInitScript(() => {
            Object.defineProperty(navigator, "userAgent", {
                configurable: true,
                value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
            });
            Object.defineProperty(navigator, "platform", {
                configurable: true,
                value: "iPhone",
            });
        });
        await page.goto("/");

        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(390);
        await page.getByRole("button", { name: "Cómo instalar" }).click();
        await expect(page.getByRole("dialog")).toContainText(
            "Añadir a pantalla de inicio",
        );
        const aviso = await page.getByRole("status").boundingBox();
        expect(aviso?.x).toBeGreaterThanOrEqual(0);
        expect((aviso?.x ?? 0) + (aviso?.width ?? 0)).toBeLessThanOrEqual(390);
        await page.getByRole("button", { name: "Cerrar instrucciones" }).click();
        await page.getByRole("button", { name: "Cerrar aviso de instalación" }).click();
        await page.reload();
        await expect(
            page.getByRole("button", { name: "Cómo instalar" }),
        ).toHaveCount(0);
    });

    test("abre el instalador del navegador tras el evento Android", async ({
        page,
    }) => {
        await page.goto("/");
        await page.evaluate(() => {
            const evento = Object.assign(
                new Event("beforeinstallprompt", { cancelable: true }),
                {
                    prompt: async () => undefined,
                    userChoice: Promise.resolve({
                        outcome: "accepted" as const,
                        platform: "web",
                    }),
                },
            );
            window.dispatchEvent(evento);
        });

        const instalar = page.getByRole("button", { name: "Instalar" });
        await expect(instalar).toBeVisible();
        await instalar.click();
        await expect(instalar).toHaveCount(0);
    });
});

test.describe("acceso", () => {
    test("la página de login valida el formulario vacío", async ({
        page,
    }) => {
        await page.goto("/auth/login");
        await page.getByRole("button", { name: "Iniciar sesión" }).click();
        await expect(
            page.getByText("El usuario es obligatorio."),
        ).toBeVisible();
        await expect(
            page.getByText("La contraseña es obligatoria."),
        ).toBeVisible();
    });
});
