// Arma dist/, que es lo único que se publica.
//
// Hoy el Radar es un solo index.html, así que "construir" es copiar: index.html y lo que
// haya en public/. S12 trae Vite; cuando exista un vite.config.*, este script le pasa el
// trabajo y el resto de la configuración (vercel.json, el servidor de pruebas) sigue igual,
// porque todos miran dist/.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(RAIZ, 'dist');
const PUBLICO = path.join(RAIZ, 'public');

const hayVite = readdirSync(RAIZ).some((f) => /^vite\.config\.(m|c)?(j|t)s$/.test(f));

rmSync(DIST, { recursive: true, force: true });

if (hayVite) {
  execFileSync('npx', ['vite', 'build'], { cwd: RAIZ, stdio: 'inherit' });
} else {
  mkdirSync(DIST, { recursive: true });
  cpSync(path.join(RAIZ, 'index.html'), path.join(DIST, 'index.html'));
  // Vite copia public/ a dist/ tal cual; acá se hace lo mismo para que al llegar S12 no
  // haya que mover nada de sitio.
  if (existsSync(PUBLICO)) cpSync(PUBLICO, DIST, { recursive: true });
}

console.log(`dist/ listo: ${readdirSync(DIST).join(', ')}`);
