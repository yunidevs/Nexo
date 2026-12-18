import { defineConfig, devices } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000";

/**
 * Tests E2E del frontend. Requieren el stack levantado:
 *   npm run dev:api   (backend en :4000, con DATABASE_URL válida)
 *   npm run dev:web   (frontend en :3000)
 * o definir E2E_BASE_URL/E2E_API_URL apuntando a un entorno ya desplegado.
 */
export default defineConfig({
    testDir: "./e2e",
    timeout: 30_000,
    retries: process.env.CI ? 1 : 0,
    workers: process.env.CI ? 1 : undefined,
    reporter: process.env.CI ? "github" : "list",
    use: {
        baseURL: BASE_URL,
        trace: "retain-on-failure",
    },
    projects: [
        { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    ],
    metadata: { apiUrl: API_URL },
});
