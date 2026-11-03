// S51 · Config de Playwright solo para la vigilancia de producción (.github/workflows/vigilancia-produccion.yml).
// Va aparte de playwright.config.mjs para que la CI normal no la corra (ese config la ignora con testIgnore):
// acá no hay webServer, ni Supabase local, ni globalSetup. Apunta a producción (RADAR_PROD_URL).
//
//   RADAR_PROD_URL=… VIGIA_USUARIO=… VIGIA_CLAVE=… [VERCEL_BYPASS=…] npx playwright test -c pruebas/vigia/playwright.vigia.config.mjs
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /vigia\.spec\.mjs$/,
  forbidOnly: true,
  // un reintento por si la red del runner falla una vez; el resultado que vale es el del último intento
  retries: 1,
  workers: 1,
  timeout: 180_000,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    // Producción tiene datos reales: nunca trazas, capturas ni videos.
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
});
