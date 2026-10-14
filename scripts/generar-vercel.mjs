// Escribe vercel.json a partir de seguridad/politica.mjs.
//
//   node scripts/generar-vercel.mjs              → lo escribe
//   node scripts/generar-vercel.mjs --verificar  → falla si el del repo quedó viejo
//
// vercel.json se commitea igual (es lo que lee Vercel), pero nadie lo edita a mano.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cabeceras, RUTA_TODAS } from '../seguridad/politica.mjs';

export const RUTA_VERCEL_JSON = path.join(
  path.dirname(fileURLToPath(import.meta.url)), '..', 'vercel.json',
);

export const vercelJson = () => ({
  $schema: 'https://openapi.vercel.sh/vercel.json',
  // Hoy `npm run construir` copia index.html y public/ a dist/. Cuando entre S12 pasa a ser
  // `vite build` y esto no cambia. Publicar dist/ y no la raíz del repo tiene además un
  // efecto que importa: docs/ y pruebas/ dejan de quedar servidas en internet.
  buildCommand: 'npm run construir',
  outputDirectory: 'dist',
  framework: null,
  // Un commit que solo toca documentación no tiene por qué dejar otra copia del bundle
  // desplegada. Código de salida 0 = Vercel se salta el build; 1 = lo hace igual.
  ignoreCommand: "git diff --quiet HEAD^ HEAD -- ':(exclude)docs/**' ':(exclude)*.md'",
  // Sin rewrites de SPA: el Radar nunca cambia la URL (no usa history.pushState ni hash),
  // así que la única ruta que existe es "/". Agregar un catch-all solo escondería 404s.
  headers: [{ source: RUTA_TODAS, headers: cabeceras() }],
});

const comoTexto = () => `${JSON.stringify(vercelJson(), null, 2)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const nuevo = comoTexto();
  if (process.argv.includes('--verificar')) {
    const actual = readFileSync(RUTA_VERCEL_JSON, 'utf8');
    if (actual !== nuevo) {
      console.error('vercel.json no coincide con seguridad/politica.mjs.');
      console.error('Corre: npm run seguridad:generar');
      process.exit(1);
    }
    console.log('vercel.json está al día.');
  } else {
    writeFileSync(RUTA_VERCEL_JSON, nuevo);
    console.log('vercel.json escrito desde seguridad/politica.mjs.');
  }
}
