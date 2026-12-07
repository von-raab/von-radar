// UX-8 (S117): la ficha en el celular. Bajo 700 px la plantilla (.fcartaw) no sale: repetía el nombre y las cifras
// antes de la cabecera y empujaba Contacto dos pantallas abajo. Los saltos a Contacto e Historial (.fsaltos) salen solo
// ahí; desde 700 px, la plantilla vuelve a la izquierda y los saltos no hacen falta. Se prueba en Chromium con el E2E
// pruebas/s117-textos-teclado-y-uso.spec.mjs.
import { describe, test, expect } from 'vitest';
import { leerArea } from './hojas.js';

const css = leerArea('pantallas/creadores');
const bloqueCelular = () => {
  const i = css.indexOf('/* UX-8 (S117)');
  expect(i, 'el bloque de UX-8').toBeGreaterThan(-1);
  return css.slice(i, css.indexOf('}\n}', i) + 3);
};

describe('UX-8: la ficha bajo 700 px', () => {
  test('sin la plantilla y con los saltos', () => {
    const b = bloqueCelular();
    expect(b).toMatch(/@media \(max-width:699\.98px\)\{/);
    expect(b).toMatch(/\.ficha \.fcartaw\{display:none\}/);
    expect(b).toMatch(/\.ficha \.fsaltos\{display:flex/);
  });
  test('fuera del celular los saltos no salen', () => {
    expect(css).toMatch(/:root\[data-diseno="b"\] \.ficha \.fsaltos\{display:none\}/);
  });
});
