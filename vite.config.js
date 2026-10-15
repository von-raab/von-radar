import { defineConfig } from 'vite';

// npm run build       → dist/: lo que publica Vercel (index.html + assets/).
// npm run build:test  → dist-test/: igual, con el puente de pruebas (ver main.js).
//
// Desde S18 los datos no van en el bundle: la app los lee de Supabase después del login, y el build ya no es
// de un solo archivo (sin vite-plugin-singlefile: no se publica más en el artifact). src/arranque.js es la
// entrada: login y carga; src/main.js, el Radar, se importa recién con los datos en memoria y queda en su
// propio archivo.

export default defineConfig(({ mode }) => ({
  // Solo el test de humo de Vitest importa src/datos/datos.json (el importador lo lee con fs): sin esto Vite
  // lo convertiría en ~180.000 líneas de objetos literales.
  json: { stringify: true, namedExports: false },
  build: {
    outDir: mode === 'test' ? 'dist-test' : 'dist',
    // Sin minificar, tampoco en producción: los E2E corren contra el build de test, así que el
    // de producción no debe pasar por una transformación que ellos no ven. Además el puente de
    // pruebas es un eval directo y necesita los nombres de siempre (P, tramoDe…).
    minify: false,
    rollupOptions: {
      // Vite 8 convierte los const/let de primer nivel en var. Se dejan como están: un const
      // usado antes de tiempo tiene que seguir fallando con ReferenceError, como antes.
      output: { topLevelVar: false },
    },
  },
  // Vitest: los tests unitarios de src/ y los del importador (S17). Los E2E de pruebas/ son de Playwright.
  test: { include: ['src/**/*.test.js', 'importador/**/*.test.js'] },
}));
