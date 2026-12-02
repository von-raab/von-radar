// S12 — Vite, ESLint, Vitest y CI. Ver docs/slices/S12-vite-lint-ci.md.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const leer = (...ruta) => readFileSync(path.join(RAIZ, ...ruta), 'utf8');

// S18: el build deja de ser de un solo archivo (sin vite-plugin-singlefile; ya no se publica en el
// artifact). La intención sigue: lo que se publica es solo lo que arma Vite, sin recursos de otros
// dominios fuera de las fuentes de Google, con robots.txt al lado.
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
    .filter((h) => !h.startsWith('/assets/') && !h.startsWith('https://fonts.googleapis.com/'))).toEqual([]);
  for (const pagina of ['index.html', 'publico.html', 'crear-clave.html']) {
    const html = leer('dist', pagina);
    // scripts y hojas de estilo: solo los de /assets/ (y las fuentes de Google)
    const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.filter((s) => !s.startsWith('/assets/'))).toEqual([]);
    const hojas = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(hojas.filter((h) => !h.startsWith('/assets/') && !h.startsWith('https://fonts.googleapis.com/'))).toEqual([]);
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

test('recorriendo las 8 vistas, el Radar no pide ningún dominio externo fuera de las fuentes', async ({ page }) => {
  const externos = new Set();
  page.on('request', (req) => {
    const { protocol, hostname } = new URL(req.url());
    if (/^https?:$/.test(protocol) && !['127.0.0.1', 'localhost'].includes(hostname)) externos.add(hostname);
  });
  const errores = await abrirRadar(page);
  for (const { boton, visible } of VISTAS) {
    await page.click(boton);
    await page.waitForSelector(visible);
  }
  expect([...externos].filter((h) => !['fonts.googleapis.com', 'fonts.gstatic.com'].includes(h))).toEqual([]);
  // las fuentes sí se piden, y responderlas vacías no deja errores en la consola
  expect(externos).toContain('fonts.googleapis.com');
  expect(errores).toEqual([]);
});

test('si la página pide otro dominio externo, se bloquea y queda en los errores del test', async ({ page }) => {
  const errores = await abrirRadar(page);
  const llego = await page.evaluate(() =>
    fetch('https://dominio-no-previsto.example/x').then(() => true, () => false));
  expect(llego).toBe(false);
  expect(errores).toContain('petición a un dominio externo no previsto: dominio-no-previsto.example');
});
