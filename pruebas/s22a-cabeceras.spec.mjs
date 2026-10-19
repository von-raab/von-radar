import { test, expect } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { bloquearRedExterna, ponerSesion } from './radar.mjs';

// Servidor local que reproduce las cabeceras de vercel.json (solo la regla "/(.*)" que vale para todos los hosts)
// y sirve lo mismo que Vercel: su outputDirectory (dist/, el build de producción de npm run build).
// La CSP (S22) va en reglas aparte, según el host: la prueban scripts/cabeceras-vercel.test.js y s22-csp.spec.mjs.
const RAIZ = path.resolve(import.meta.dirname, '..');
const CONFIG = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'));
const PUBLICO = path.join(RAIZ, CONFIG.outputDirectory);
const CABECERAS = Object.fromEntries(
  CONFIG.headers.filter((h) => h.source === '/(.*)' && !h.has && !h.missing)
    .flatMap((h) => h.headers).map((h) => [h.key, h.value]),
);
// Desde S18 el build trae sus assets aparte: con nosniff, un .js sin su tipo no se ejecuta.
const TIPOS = { '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

let servidor;
let base;

test.beforeAll(async () => {
  servidor = http.createServer((req, res) => {
    const ruta = new URL(req.url, 'http://x').pathname;
    const archivo = path.join(PUBLICO, ruta === '/' ? 'index.html' : ruta.slice(1));
    const dentro = archivo.startsWith(PUBLICO + path.sep);
    const cuerpo = dentro && fs.existsSync(archivo) && fs.statSync(archivo).isFile() ? fs.readFileSync(archivo) : null;
    for (const [k, v] of Object.entries(CABECERAS)) res.setHeader(k, v);
    res.statusCode = cuerpo ? 200 : 404;
    res.setHeader('Content-Type', TIPOS[path.extname(archivo)] || 'application/octet-stream');
    res.end(cuerpo ?? 'no encontrado');
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});

test.afterAll(() => new Promise((ok) => servidor.close(ok)));

const ESPERADAS = [
  'X-Robots-Tag', 'Strict-Transport-Security', 'X-Content-Type-Options',
  'Referrer-Policy', 'X-Frame-Options', 'Permissions-Policy',
];

test('vercel.json define las 6 cabeceras con los valores pedidos', () => {
  expect(Object.keys(CABECERAS).sort()).toEqual([...ESPERADAS].sort());
  expect(CABECERAS['X-Robots-Tag']).toBe('noindex, nofollow, noarchive');
  expect(CABECERAS['Strict-Transport-Security']).toBe('max-age=63072000; includeSubDomains');
  expect(CABECERAS['X-Content-Type-Options']).toBe('nosniff');
  expect(CABECERAS['Referrer-Policy']).toBe('no-referrer');
  expect(CABECERAS['X-Frame-Options']).toBe('DENY');
  for (const p of ['camera=()', 'microphone=()', 'geolocation=()']) expect(CABECERAS['Permissions-Policy']).toContain(p);
});

test('vercel.json salta el build cuando solo cambian docs o markdown', () => {
  expect(CONFIG.ignoreCommand).toContain("':(exclude)docs'");
  expect(CONFIG.ignoreCommand).toContain("':(exclude)*.md'");
});

test('el servidor aplica las 6 cabeceras en / y en robots.txt', async ({ request }) => {
  for (const ruta of ['/', '/robots.txt']) {
    const r = await request.get(base + ruta);
    expect(r.status()).toBe(200);
    for (const [k, v] of Object.entries(CABECERAS)) expect(r.headers()[k.toLowerCase()]).toBe(v);
  }
});

test('robots.txt responde Disallow: /', async ({ request }) => {
  const r = await request.get(base + '/robots.txt');
  expect(await r.text()).toMatch(/^Disallow: \/$/m);
});

test('la app carga con las cabeceras sin errores de consola', async ({ page }) => {
  // S18: con sesión (la del rol equipo), porque sin ella la app se queda en la pantalla de entrar.
  await ponerSesion(page);
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(base + '/');
  await page.waitForSelector('#hKpis .hk');
  expect(errores).toEqual([]);
});
