// La barra de arriba al entrar (2026-11-17). El Radar abre en el Home sin pasar por mostrarVista (main.js), así que lo
// que mostrarVista esconde fuera de Creadores tiene que nacer escondido en index.html: "Vista lista" no hace nada en el
// Home y en el celular le quitaba lugar al logo ("Rada…"). El E2E es pruebas/uso-textos-y-filtros.spec.mjs.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const html = readFileSync(join(import.meta.dirname, '..', '..', 'index.html'), 'utf8');
const etiquetaDe = id => html.match(new RegExp(`<[a-z]+\\b[^>]*\\bid="${id}"[^>]*>`))?.[0] ?? '';
const clases = id => (etiquetaDe(id).match(/\bclass="([^"]*)"/)?.[1] ?? '').split(/\s+/);

test('"Vista lista" nace oculta: solo aparece en Creadores', () => {
  expect(etiquetaDe('bLista')).not.toBe('');
  expect(clases('bLista')).toContain('oculto');
});
