// Un solo esc() para todo src/: de él depende que lo que viene de los datos no se cuele como HTML. Había cuatro
// copias (ui/formato.js y las tres páginas públicas) y una ya se había desviado: la de publico/main.js daba 'null'
// con null. Este test falla si vuelve a aparecer una copia.
// Que se defina una sola vez y que las páginas públicas lo tomen de aquí: src/revisiones/escape-y-formato.test.js.
import { test, expect } from 'vitest';
import { esc } from './escape.js';
import { esc as escFormato } from './formato.js';

test('escapa los cinco caracteres que rompen el HTML, también la comilla simple', () => {
  expect(esc(`<a href="x" title='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
});

test('sin texto da vacío (nunca "null" ni "undefined"), y un número se escribe tal cual', () => {
  expect([esc(null), esc(undefined), esc(''), esc(0)]).toEqual(['', '', '', '0']);
});

test('ui/formato.js reexporta el mismo esc', () => {
  expect(escFormato).toBe(esc);
});
