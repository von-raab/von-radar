// Los .js que puede llegar a bajar una página del build: los <script src> y los modulepreload de su HTML y, desde
// ahí, todo lo que cada archivo nombra de /assets/ (import estáticos, import() y la lista de __vite__mapDeps).
// Lo usa s12-build.spec.mjs para revisar que las páginas públicas no traigan supabase-js.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(import.meta.dirname, '..');

/** @param {string} dir 'dist' o 'dist-test' @param {string} pagina 'publico.html'… @returns {string[]} nombres en assets/ */
export const scriptsDe = (dir, pagina) => {
  const html = readFileSync(path.join(RAIZ, dir, pagina), 'utf8');
  const pendientes = [...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map(m => m[1]);
  const vistos = new Set();
  while (pendientes.length) {
    const f = pendientes.pop();
    if (vistos.has(f)) continue;
    vistos.add(f);
    const ruta = path.join(RAIZ, dir, 'assets', f);
    if (!existsSync(ruta)) continue;
    const js = readFileSync(ruta, 'utf8');
    for (const m of js.matchAll(/["'`](?:\.\/|\/assets\/|assets\/)([\w.-]+\.js)["'`]/g)) pendientes.push(m[1]);
  }
  return [...vistos].sort();
};

/**
 * Los de esos .js que traen supabase-js. Se reconoce por lo que tiene adentro (el cliente de Auth), no por el nombre:
 * en producción va en supabase-*.js, pero el build de test no separa los chunks y lo deja en otro nombre.
 * @param {string} dir @param {string} pagina @returns {string[]}
 */
export const conSupabaseJs = (dir, pagina) => scriptsDe(dir, pagina).filter((f) => {
  const ruta = path.join(RAIZ, dir, 'assets', f);
  return existsSync(ruta) && readFileSync(ruta, 'utf8').includes('GoTrueClient');
});
