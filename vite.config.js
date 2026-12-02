import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { configDefaults } from 'vitest/config';
import { readFileSync } from 'node:fs';
import { cabecerasDePreview, leerVercel } from './scripts/cabeceras-vercel.js';
import { conManual } from './scripts/manual.js';
import { cssSinComentarios } from './scripts/css-sin-comentarios.js';
import { archivosDelRadar } from './scripts/archivos-del-radar.js';

// npm run build       → dist/: lo que publica Vercel (index.html + assets/).
// npm run build:test  → dist-test/: igual, con el puente de pruebas (ver main.js).
//
// Desde S18 los datos no van en el bundle: la app los lee de Supabase después del login, y el build ya no es
// de un solo archivo (sin vite-plugin-singlefile: no se publica más en el artifact). src/app/arranque.js es la
// entrada: login y carga; src/app/main.js, el Radar, se importa recién con los datos en memoria y queda en su
// propio archivo.

// S53: las páginas públicas (/p/<tipo>/<token>) son otra entrada, publico.html, sin la app del Radar. En Vercel
// las manda ahí el `rewrites` de vercel.json; acá, este plugin hace lo mismo en `npm run dev` y en `vite preview`
// (los E2E). Solo las rutas /p/…: lo demás sigue cayendo en index.html como siempre.
export const RUTA_PUBLICA = /^\/p\/[^?#]*/;
// S80: /crear-clave?token_hash=…&type=… (el enlace del correo de invitación o de recuperación) es otra entrada más,
// crear-clave.html. La query se conserva: la lee la página.
export const RUTA_CREAR_CLAVE = /^\/crear-clave(?=$|[?#])/;
const rutasPublicas = () => {
  const reescribir = (req, _res, next) => {
    if (req.url && RUTA_PUBLICA.test(req.url)) req.url = '/publico.html';
    else if (req.url && RUTA_CREAR_CLAVE.test(req.url)) req.url = req.url.replace(RUTA_CREAR_CLAVE, '/crear-clave.html');
    next();
  };
  return {
    name: 'rutas-publicas',
    configureServer: (server) => { server.middlewares.use(reescribir); },
    configurePreviewServer: (server) => { server.middlewares.use(reescribir); },
  };
};

// S75: el manual dentro del Radar. manual.html (otra entrada, sin scripts) trae una marca que este plugin cambia por
// docs/manual-del-radar.md convertido (scripts/manual.js), en el build y en `npm run dev`.
const MANUAL_MD = fileURLToPath(new URL('./docs/manual-del-radar.md', import.meta.url));
const manualDelRadar = () => ({
  name: 'manual-del-radar',
  transformIndexHtml: {
    order: 'pre',
    handler: (html, ctx) => {
      if (!/(^|[\\/])manual\.html$/.test(ctx.filename || ctx.path)) return html;
      if (ctx.server) ctx.server.watcher.add(MANUAL_MD);
      return conManual(html, readFileSync(MANUAL_MD, 'utf8'));
    },
  },
});

// S115 (CAR-3): publico.html abre la conexión a Supabase de entrada (<link rel="preconnect">). El href lo pone el build
// con el origen de VITE_SUPABASE_URL; sin esa variable (un build sin .env) el link se quita, en vez de quedar apuntando
// a "%VITE_SUPABASE_URL%". Test: scripts/preconexion.test.js.
export const PRECONEXION = /<link rel="preconnect" href="%VITE_SUPABASE_URL%" crossorigin>\n?/;
/** @param {string} html @param {string | undefined} url */
export const conPreconexion = (html, url) => {
  let origen = '';
  try { origen = /^https?:$/.test(new URL(String(url)).protocol) ? new URL(String(url)).origin : ''; } catch { origen = ''; }
  return html.replace(PRECONEXION, m => (origen ? m.replace('%VITE_SUPABASE_URL%', origen) : ''));
};
const preconexionSupabase = () => {
  let url;
  return {
    name: 'preconexion-supabase',
    configResolved: (config) => { url = config.env.VITE_SUPABASE_URL; },
    transformIndexHtml: { order: 'pre', handler: (html) => conPreconexion(html, url) },
  };
};

// El puente de pruebas (la última línea de src/app/main.js) es un eval directo a propósito, y solo existe en el build
// de test: ahí Rolldown avisaba [EVAL] en cada `npm run build:test`. Se calla ese aviso y solo ese; cualquier otro eval
// o aviso sigue saliendo. Test: scripts/ruido-de-pruebas.test.js.
const callarEvalDelPuente = (nivel, log, seguir) => {
  if (log.code === 'EVAL' && /(^|[\\/])src[\\/]app[\\/]main\.js$/.test(log.id || '')) return;
  seguir(nivel, log);
};

// Node 25 trae un localStorage propio y cada worker de Vitest avisaba "`--localstorage-file` was provided without a
// valid path". Con Node 24 (.nvmrc, la CI) no se agrega nada; con 25 o más, los workers corren sin ese localStorage.
/** @param {string} version la de Node, como process.versions.node @returns {string[]} */
export const argsDeNode = (version) => (Number(String(version).split('.')[0]) >= 25 ? ['--no-experimental-webstorage'] : []);

const PRUEBAS = ['src/**/*.test.js', 'importador/**/*.test.js', 'scripts/**/*.test.js', 'supabase/functions/**/*.test.js'];
/** COD-2 (S116): los tests que corren procesos (bash, git, Postgres): van al proyecto "shell" de Vitest, con 30 s. */
export const PRUEBAS_DE_SHELL = ['scripts/base-local.test.js', 'scripts/cabeceras-vercel.test.js',
  'scripts/correo-produccion.test.js', 'scripts/limpiar-ramas.test.js', 'scripts/puente-libres.test.js',
  'scripts/tipos-de-la-base.test.js', 'scripts/hooks/guardia.test.js'];

// Seguridad (docs/PRD-seguridad.md, S-CI-3): toda variable VITE_ termina dentro del build, o sea en el navegador. Si
// una trae la clave secreta de Supabase (sb_secret_) o un JWT de service_role (la clave legacy), el build falla en vez
// de publicarla: con ella cualquiera se salta la RLS. Test: scripts/build-sin-claves.test.js.
/** @param {Record<string, string>} env @returns {string[]} los nombres de las variables con una clave secreta */
export const variablesConClaveSecreta = (env) => Object.entries(env).filter(([, v]) => {
  const valor = String(v).trim();
  if (valor.startsWith('sb_secret_')) return true;
  try { return JSON.parse(Buffer.from(valor.split('.')[1], 'base64url').toString()).role === 'service_role'; } catch { return false; }
}).map(([k]) => k);

export default defineConfig(({ mode }) => {
  const conClave = variablesConClaveSecreta(loadEnv(mode, process.cwd(), 'VITE_'));
  if (conClave.length) {
    throw new Error(`${conClave.join(', ')}: trae la clave secreta de Supabase y quedaría en el navegador. Va la ` +
      'publishable (docs/despliegue.md); rota la secreta si ya se publicó (runbook, anexo B).');
  }
  return {
  // S115 (CAR-1): el CSS sale sin comentarios (scripts/css-sin-comentarios.js); fuera de eso, sin minificar.
  // S115 (CAR-2): la lista de archivos de main.js que arranque.js pide antes (scripts/archivos-del-radar.js).
  // S115 (CAR-3): el preconnect de publico.html con el origen de VITE_SUPABASE_URL.
  plugins: [rutasPublicas(), manualDelRadar(), cssSinComentarios(), archivosDelRadar(), preconexionSupabase()],
  // S46: en producción las vistas que no necesita el Home (vistas/cargadores.js) van cada una en su archivo y se
  // piden con import() al abrirlas. En el build de test, cargadores-test.js las importa de forma estática: quedan en
  // el archivo de main.js y el eval del puente de pruebas sigue viendo sus nombres. La CSP no cambia.
  resolve: mode === 'test'
    ? { alias: [{ find: /^\.\/cargadores\.js$/, replacement: fileURLToPath(new URL('./src/vistas/cargadores-test.js', import.meta.url)) }] }
    : {},
  build: {
    outDir: mode === 'test' ? 'dist-test' : 'dist',
    // Sin minificar: el puente de pruebas es un eval directo y necesita los nombres de siempre (P, tramoDe…), y
    // producción no debe pasar por una transformación que cambie lo que los E2E ven. El CSS tampoco se minifica
    // (lightningcss junta selectores en :is() y reescribe las media queries: queda para otro paso, con un control
    // del CSSOM); solo pierde los comentarios (S115, CAR-1: el plugin cssSinComentarios).
    // 2026-11-18 · La excepción: en producción, el JS sale sin espacios ni comentarios (output.minify, abajo), sin
    // renombrar (mangle: false) ni reescribir o reordenar nada (compress: false). supabase-*.js baja de ~155 a ~68 KB
    // gzip. El build de test queda exactamente igual. Test: scripts/build-sin-espacios.test.js.
    minify: false,
    rollupOptions: {
      ...(mode === 'test' ? { onLog: callarEvalDelPuente } : {}),
      // S53: dos páginas. index.html es el Radar; publico.html, las páginas públicas (src/publico/). S75: y manual.html.
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        publico: fileURLToPath(new URL('./publico.html', import.meta.url)),
        // S75: el manual (docs/manual-del-radar.md), estático
        manual: fileURLToPath(new URL('./manual.html', import.meta.url)),
        // S80: la página para crear la contraseña desde el enlace del correo (src/crear-clave/)
        'crear-clave': fileURLToPath(new URL('./crear-clave.html', import.meta.url)),
      },
      // Vite 8 convierte los const/let de primer nivel en var. Se dejan como están: un const
      // usado antes de tiempo tiene que seguir fallando con ReferenceError, como antes.
      output: {
        topLevelVar: false,
        ...(mode === 'test' ? {} : { minify: { compress: false, mangle: false, codegen: { removeWhitespace: true } } }),
        // S46: pptxgenjs en su propio archivo, y los ayudantes de Vite (\0vite/preload-helper.js, el que pide un
        // import() con sus dependencias) en otro chico. Si no, Rolldown deja esos ayudantes (y los suyos,
        // \0rolldown/runtime.js) en el archivo de pptxgenjs, y main.js terminaba importando esos 540 KB al entrar.
        // Solo en producción: el build de test queda como antes (todo en index y main, para el puente de pruebas).
        ...(mode === 'test' ? {} : { codeSplitting: { groups: [
          // 2026-11-18: con ui/pptx-libs.js, que suma la jszip de pptxgenjs para comprimir el .pptx
          { name: 'pptxgen', test: /node_modules[\\/]pptxgenjs[\\/]|src[\\/]ui[\\/]pptx-libs\.js$/ },
          // S53: supabase-js lo usan las dos páginas (el Radar y las públicas): va en su archivo, con nombre.
          { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          { name: 'ayudantes', test: /^\0vite\//, priority: 10 },
        ] } }),
      },
    },
  },
  // S22: npm run preview sirve dist/ con las cabeceras de producción de vercel.json (la CSP en modo enforce,
  // apuntando al Supabase con que se armó el build), para ver el build tal como se publica. El build de test no:
  // su puente de pruebas es un eval, justo lo que la CSP prohíbe. El E2E de la CSP es pruebas/s22-csp.spec.mjs.
  // S71: con Cloudflare Turnstile en la CSP solo si el build trae VITE_TURNSTILE_SITE_KEY.
  preview: mode === 'test' ? {} : { headers: ((env) => cabecerasDePreview(leerVercel(), env.VITE_SUPABASE_URL,
    env.VITE_TURNSTILE_SITE_KEY))(loadEnv(mode, process.cwd(), 'VITE_')) },
  // Vitest: los tests unitarios de src/, los del importador (S17), los de scripts/ (S22) y los de las Edge Functions (S59). Los E2E de pruebas/ son de Playwright.
  // COD-2 (S116): dos proyectos. "unidad", con el testTimeout por defecto (5 s), y "shell": los que corren bash, git o
  // Postgres (PRUEBAS_DE_SHELL), con 30 s por test. Los que levantan Postgres corren solo con BASE_LOCAL=1.
  // Test: scripts/proyectos-vitest.test.js. Cómo correr todo: docs/arquitectura/pruebas.md.
  test: {
    execArgv: argsDeNode(process.versions.node),
    projects: [
      { extends: true, test: { name: 'unidad', include: PRUEBAS, exclude: [...configDefaults.exclude, ...PRUEBAS_DE_SHELL] } },
      { extends: true, test: { name: 'shell', include: PRUEBAS_DE_SHELL, testTimeout: 30_000 } },
    ],
  },
};
});
