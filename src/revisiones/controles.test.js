// Todo campo tiene nombre (2026-11-17, WCAG 1.3.1 / 4.1.2): el escaneo del árbol de accesibilidad de las 12 vistas
// encontró cuatro sin nombre, los selectores Comuna, Contenido y Ordenar de Creadores y el de Reportes: un lector de
// pantalla decía «cuadro combinado, Todas» sin decir qué filtra. Un campo tiene nombre si un <label> lo envuelve o lo
// apunta con for, o si trae aria-label / aria-labelledby (o, como cuenta el navegador, placeholder). El E2E es
// pruebas/uso-textos-y-filtros.spec.mjs (getByLabel).
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = join(import.meta.dirname, '..', '..');
const leer = ruta => readFileSync(join(raiz, ruta), 'utf8').replace(/<!--[\s\S]*?-->/g, ' ');

/** Los campos de un HTML sin nombre: [id o etiqueta]. */
const sinNombre = html => {
  const out = [];
  for (const m of html.matchAll(/<(select|input|textarea)\b[^>]*>/g)) {
    const tag = m[0];
    if (/\btype="(hidden|button|submit)"/.test(tag)) continue;
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    const conAria = /\baria-label(ledby)?="[^"]+"/.test(tag) || /\bplaceholder="[^"]+"/.test(tag);
    const conFor = id && new RegExp(`<label\\b[^>]*\\bfor="${id}"`).test(html);
    const antes = html.slice(0, m.index);
    const envuelto = antes.lastIndexOf('<label') > antes.lastIndexOf('</label>');
    if (!conAria && !conFor && !envuelto) out.push(id || tag);
  }
  return out;
};

test('index.html: ningún campo sin nombre', () => {
  expect(sinNombre(leer('index.html'))).toEqual([]);
});

test('Creadores: Comuna, Contenido y Ordenar se llaman como su rótulo visible', () => {
  const html = leer('index.html');
  for (const [id, rotulo] of [['fComuna', 'Comuna'], ['fNicho', 'Contenido'], ['orden', 'Ordenar']])
    expect(html, id).toMatch(new RegExp(`<label\\b[^>]*\\bfor="${id}"[^>]*>${rotulo}</label>`));
});

test('Reportes: el selector de campaña tiene nombre', () => {
  expect(sinNombre(leer('src/vistas/reportes.js'))).toEqual([]);
  expect(leer('src/vistas/reportes.js')).toMatch(/<select id="repSel"[^>]*aria-label="Campaña del reporte"/);
});
