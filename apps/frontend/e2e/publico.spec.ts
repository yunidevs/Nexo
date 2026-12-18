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
        await expect(page).toHaveTitle(/Nexo Marketplace/);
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
