// Un solo esc() para todo src/: de él depende que lo que viene de los datos no se cuele como HTML. Había cuatro
// copias (ui/formato.js y las tres páginas públicas) y una ya se había desviado: la de publico/main.js daba 'null'
// con null. Este test falla si vuelve a aparecer una copia.
import { test, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { esc } from './escape.js';
import { esc as escFormato } from './formato.js';

const SRC = join(import.meta.dirname, '..');
const archivos = dir => readdirSync(dir).flatMap(n => {
  const ruta = join(dir, n);
  return statSync(ruta).isDirectory() ? archivos(ruta) : /\.js$/.test(n) && !/\.test\.js$/.test(n) ? [ruta] : [];
});
const rel = r => relative(SRC, r).split(sep).join('/');

test('escapa los cinco caracteres que rompen el HTML, también la comilla simple', () => {
  expect(esc(`<a href="x" title='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
});

test('sin texto da vacío (nunca "null" ni "undefined"), y un número se escribe tal cual', () => {
  expect([esc(null), esc(undefined), esc(''), esc(0)]).toEqual(['', '', '', '0']);
});

test('ui/formato.js reexporta el mismo esc', () => {
  expect(escFormato).toBe(esc);
});

test('esc se define una sola vez en src/, en ui/escape.js', () => {
  const definen = archivos(SRC).filter(r => /\b(const|let|var)\s+esc\s*=|\bfunction\s+esc\s*\(/.test(readFileSync(r, 'utf8')));
  expect(definen.map(rel)).toEqual(['ui/escape.js']);
});

test('ui/escape.js no importa nada: las páginas públicas no arrastran ui/version.js ni la app', () => {
  expect(readFileSync(join(SRC, 'ui', 'escape.js'), 'utf8')).not.toMatch(/^\s*import\b/m);
});

test('las páginas públicas toman esc de ui/escape.js, no de ui/formato.js', () => {
  for (const f of ['main.js', 'lista.js', 'formulario.js']) {
    const txt = readFileSync(join(SRC, 'publico', f), 'utf8');
    expect(txt, f).toMatch(/import \{ esc \} from '\.\.\/ui\/escape\.js';/);
    expect(txt, f).not.toMatch(/ui\/formato\.js/);
  }
});
