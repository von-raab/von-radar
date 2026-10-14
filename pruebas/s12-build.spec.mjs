// S12 — Vite, ESLint, Vitest y CI. Ver docs/slices/S12-vite-lint-ci.md.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const leer = (...ruta) => readFileSync(path.join(RAIZ, ...ruta), 'utf8');

test('npm run build deja un solo archivo: dist/index.html, con robots.txt al lado', () => {
  expect(readdirSync(path.join(RAIZ, 'dist')).sort()).toEqual(['index.html', 'robots.txt']);
  const html = leer('dist', 'index.html');
  // nada que cargar aparte: ni scripts ni hojas de estilo locales (solo las fuentes de Google)
  expect(html).not.toMatch(/<script[^>]*\ssrc=/);
  const hojas = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)].map((m) => m[0]);
  expect(hojas.filter((l) => !l.includes('href="https://fonts.googleapis.com/'))).toEqual([]);
  expect(leer('dist', 'robots.txt')).toMatch(/^Disallow: \/$/m);
});

test('el build de producción no trae el puente de pruebas ni eval(', () => {
  const publicado = leer('dist', 'index.html');
  expect(publicado).not.toContain('__radar');
  expect(publicado).not.toMatch(/\beval\s*\(/);
  // y el de test sí lo trae: si no, el chequeo de arriba no estaría mirando nada
  expect(leer('dist-test', 'index.html')).toContain('window.__radar = (src) => eval(src)');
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
