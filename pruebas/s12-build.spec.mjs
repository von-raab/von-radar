// S12 — Vite, ESLint, Vitest y CI. Ver docs/slices/S12-vite-lint-ci.md.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';
import { scriptsDe, conSupabaseJs } from './grafo-build.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const leer = (...ruta) => readFileSync(path.join(RAIZ, ...ruta), 'utf8');

// S18: el build deja de ser de un solo archivo (sin vite-plugin-singlefile; ya no se publica en el
// artifact). La intención sigue: lo que se publica es solo lo que arma Vite, sin recursos de otros
// dominios, con robots.txt al lado. 2026-11-18: tampoco las fuentes de Google (src/estilos/fuentes.css).
const archivosDe = (dir) => readdirSync(path.join(RAIZ, dir), { recursive: true })
  .filter((f) => /\.(html|js|css)$/.test(f));

test('npm run build deja index.html, sus assets locales y robots.txt al lado', () => {
  const raiz = readdirSync(path.join(RAIZ, 'dist')).sort();
  // S53: publico.html es la entrada de las páginas públicas (/p/<tipo>/<token>); S75: manual.html, el manual (sin scripts)
  // S80: crear-clave.html, la página del enlace del correo
  expect(raiz).toEqual(['assets', 'crear-clave.html', 'index.html', 'manual.html', 'publico.html', 'robots.txt']);
  const manual = leer('dist', 'manual.html');
  expect(manual).not.toMatch(/<script/);
  expect([...manual.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1])
    .filter((h) => !h.startsWith('/assets/'))).toEqual([]);
  for (const pagina of ['index.html', 'publico.html', 'crear-clave.html', 'manual.html']) {
    const html = leer('dist', pagina);
    // 2026-11-18 · ni Google ni ningún otro dominio; el woff2 de Archivo se precarga con su nombre con hash
    expect(html, pagina).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(html, pagina).toMatch(/<link rel="preload" href="\/assets\/archivo-latin-[\w-]+\.woff2" as="font" type="font\/woff2" crossorigin>/);
    if (pagina === 'manual.html') continue;
    // scripts y hojas de estilo: solo los de /assets/
    const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.filter((s) => !s.startsWith('/assets/'))).toEqual([]);
    const hojas = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(hojas.filter((h) => !h.startsWith('/assets/'))).toEqual([]);
  }
  expect(leer('dist', 'robots.txt')).toMatch(/^Disallow: \/$/m);
});

test('el build de producción no trae el puente de pruebas ni eval(', () => {
  for (const f of archivosDe('dist')) {
    const publicado = leer('dist', f);
    expect(publicado, f).not.toContain('__radar');
    expect(publicado, f).not.toMatch(/\beval\s*\(/);
  }
  // y el de test sí lo trae: si no, el chequeo de arriba no estaría mirando nada
  expect(archivosDe('dist-test').some((f) => leer('dist-test', f).includes('window.__radar = (src) => eval(src)'))).toBe(true);
});

test('vercel.json construye con npm run build y publica dist/', () => {
  const config = JSON.parse(leer('vercel.json'));
  expect(config.buildCommand).toBe('npm run build');
  expect(config.outputDirectory).toBe('dist');
});

// Las 8 vistas del menú, como en humo.spec.mjs.
const VISTAS = [
  { boton: '#navHome', visible: '#vHome:not(.oculto)' },
  { boton: '#navBusca', visible: '#vBusca:not(.oculto)' },
  { boton: '#navCamps', visible: '#vCamps:not(.oculto)' },
  { boton: '#navScout', visible: '#vScout:not(.oculto)' },
  { boton: '#navAud', visible: '#vAud:not(.oculto)' },
  { boton: '#navEst', visible: '#vEst:not(.oculto)' },
  { boton: '#navRep', visible: '#vRep:not(.oculto)' },
  { boton: '#navMas', visible: '#menuMas.on' },
];

test('recorriendo las 8 vistas, el Radar no pide ningún dominio externo, y las fuentes salen del propio sitio', async ({ page }) => {
  const externos = new Set();
  const fuentes = [];
  page.on('request', (req) => {
    const { protocol, hostname } = new URL(req.url());
    if (/^https?:$/.test(protocol) && !['127.0.0.1', 'localhost'].includes(hostname)) externos.add(hostname);
  });
  page.on('response', (res) => {
    const { pathname } = new URL(res.url());
    if (/^\/assets\/.+\.woff2$/.test(pathname)) fuentes.push([pathname, res.status()]);
  });
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Audiencia, Estadística y Reportes son del admin
  for (const { boton, visible } of VISTAS) {
    await page.click(boton);
    await page.waitForSelector(visible);
  }
  expect([...externos]).toEqual([]);
  // 2026-11-18 · Archivo (el texto base) y Barlow Condensed (los titulares) llegan de /assets/ y se usan de verdad
  await page.evaluate(() => document.fonts.ready);
  expect(fuentes.some(([f]) => /\/archivo-latin-/.test(f))).toBe(true);
  expect(fuentes.some(([f]) => /\/barlow-condensed-\d00-latin-/.test(f))).toBe(true);
  expect(fuentes.filter(([, estado]) => estado !== 200 && estado !== 304)).toEqual([]);
  // FontFace.family puede venir entre comillas ("Barlow Condensed"): se comparan sin ellas
  expect(await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded')
    .map((f) => f.family.replace(/["']/g, ''))))
    .toEqual(expect.arrayContaining(['Archivo', 'Barlow Condensed']));
  expect(errores).toEqual([]);
});

test('si la página pide otro dominio externo, se bloquea y queda en los errores del test', async ({ page }) => {
  const errores = await abrirRadar(page);
  const llego = await page.evaluate(() =>
    fetch('https://dominio-no-previsto.example/x').then(() => true, () => false));
  expect(llego).toBe(false);
  expect(errores).toContain('petición a un dominio externo no previsto: dominio-no-previsto.example');
});

// mejoras (2026-11-18): las páginas públicas (/p/lista, /p/reporte, /p/formulario) hablan con la base por fetch
// (datos/cliente-publico.js): supabase-js pesaba 155 KB en gzip, el 88 % del JS de /p/lista. Solo crear-clave.html,
// que usa Auth, lo trae (datos/cliente-auth-publico.js). La CI arma dist/ con VITE_SUPABASE_URL y la clave: sin
// ellas el chunk de supabase-js no existe y este chequeo no estaría mirando nada (por eso el de crear-clave).
test('publico.html y sus páginas no bajan supabase-js; crear-clave.html sí', () => {
  for (const dir of ['dist', 'dist-test']) {
    const publico = scriptsDe(dir, 'publico.html');
    // el recorrido llega a las tres páginas (import() desde publico/main.js)
    for (const p of ['lista', 'reporte', 'formulario']) expect(publico.some(f => f.startsWith(`${p}-`)), `${dir} ${p}`).toBe(true);
    expect(conSupabaseJs(dir, 'publico.html'), dir).toEqual([]);
    expect(conSupabaseJs(dir, 'crear-clave.html').length, dir).toBe(1);
  }
  // en producción, además, ningún supabase-*.js en el HTML (modulepreload)
  expect(leer('dist', 'publico.html')).not.toMatch(/supabase-[^"]*\.js/);
  expect(leer('dist', 'crear-clave.html')).toMatch(/supabase-[^"]*\.js/);
});
