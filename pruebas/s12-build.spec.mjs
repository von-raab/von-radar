// S12 — Vite, ESLint, Vitest y CI. Ver docs/slices/S12-vite-lint-ci.md.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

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
