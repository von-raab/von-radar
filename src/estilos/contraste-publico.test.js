// S105 (P6 y P11) · Las páginas públicas (/p/…): el borde de los campos y las opciones llega a 3:1 (WCAG 1.4.11) en
// claro y en oscuro, la opción elegida (Sí, No, la talla, Sí/No/Duda de la lista) se reconoce sin el color, y
// "Reintentar" de la lista se puede tocar con el dedo. El arreglo de la app (--app-control-borde) vive en
// contraste-radar.test.js; las páginas públicas usan sus propios tokens --p-* de publico.css.
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contraste } from './contraste-css.js';

const leer = archivo => readFileSync(join(import.meta.dirname, archivo), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const PUBLICO = leer('publico.css');

/** Los tokens --p-* con un color #RRGGBB del primer bloque que empieza en `inicio`. */
const tokens = (css, inicio) => {
  const i = css.indexOf(inicio);
  if (i < 0) throw new Error(`no está el bloque ${inicio}`);
  const cuerpo = css.slice(i + inicio.length, css.indexOf('}', i));
  return Object.fromEntries([...cuerpo.matchAll(/(--p-[\w-]+)\s*:\s*(#[0-9A-Fa-f]{6})\b/g)].map(m => [m[1], m[2]]));
};
const CLARO = tokens(PUBLICO, ':root{');
const OSCURO = { ...CLARO, ...tokens(PUBLICO, '@media (prefers-color-scheme:dark){:root{') };

/** Las reglas de un CSS: selector (con los espacios juntados) y cuerpo. */
const reglas = css => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(m => ({ selector: m[1].trim().replace(/\s+/g, ' '), cuerpo: m[2] }));
const reglaDe = (archivo, selector) => reglas(leer(archivo)).filter(r => r.selector.split(/,(?![^(]*\))/).map(x => x.trim()).includes(selector));

describe('P6: --p-control-borde llega a 3:1', () => {
  for (const [nombre, tema] of [['claro', CLARO], ['oscuro', OSCURO]]) {
    test(`en ${nombre}, contra la superficie, el fondo y lo elevado`, () => {
      const borde = tema['--p-control-borde'];
      expect(borde, '--p-control-borde no está definido').toMatch(/^#[0-9A-Fa-f]{6}$/);
      for (const f of ['--p-surface', '--p-ground', '--p-raised']) {
        expect(contraste(borde, tema[f]), `${borde} sobre ${f} ${tema[f]}`).toBeGreaterThanOrEqual(3);
      }
    });
  }
  test('el oscuro tiene su propio borde (el del claro se perdería en el fondo oscuro)', () => {
    expect(tokens(PUBLICO, '@media (prefers-color-scheme:dark){:root{')['--p-control-borde']).toBeDefined();
  });
});

// Los controles que se reconocen por su borde: los campos, el combobox de la comuna, las opciones del formulario y de
// la lista, y los botones secundarios de la lista y la revisión.
const CONTROLES = [
  ['formulario-publico.css', '.fc-campo :is(input[type="text"],input[type="tel"],textarea)'],
  ['formulario-publico.css', '.fc-campo select'],
  ['formulario-publico.css', '.fc-cbx .cbx-in'],
  ['formulario-publico.css', '.fc-opcion'],
  ['formulario-publico.css', '.fc-vop'],
  ['publico-lista.css', '.pl-op'],
  ['publico-lista.css', '.pl-coment textarea'],
  ['publico-lista.css', '.pl-sec'],
  ['publico-revision.css', '.rv-op.cambios'],
  ['publico-revision.css', '.rv-form textarea'],
  ['publico-revision.css', '.rv-sec'],
];

describe('P6: los controles pintan su borde con --p-control-borde', () => {
  for (const [archivo, selector] of CONTROLES) {
    test(`${archivo}: ${selector}`, () => {
      const r = reglaDe(archivo, selector);
      expect(r.length, `no está la regla ${selector}`).toBeGreaterThan(0);
      const bordes = r.flatMap(x => [...x.cuerpo.matchAll(/(?:^|;)\s*(border(?:-color)?)\s*:([^;]*)/g)].map(m => m[2]));
      expect(bordes.length, `${selector} no pinta borde`).toBeGreaterThan(0);
      for (const b of bordes) expect(b, selector).toContain('var(--p-control-borde)');
    });
  }
});

// La opción elegida no se distingue solo por el amarillo (1,41:1 contra blanco): suma un borde de 2 px en la tinta
// (1 px de borde + 1 px de anillo por dentro, sin mover nada) y, en Sí/No y en la lista, un visto.
const ELEGIDAS = [
  ['formulario-publico.css', '.fc-opcion:has(input:checked)', true],
  ['formulario-publico.css', '.fc-vop:has(input:checked)', false],
  ['publico-lista.css', '.pl-op[aria-pressed="true"]', true],
];

describe('P6: la opción elegida se ve sin el color', () => {
  for (const [archivo, selector, visto] of ELEGIDAS) {
    test(`${archivo}: ${selector}, en claro y en oscuro`, () => {
      const cuerpo = reglaDe(archivo, selector).map(r => r.cuerpo).join(';');
      expect(cuerpo).toMatch(/border-color\s*:\s*var\(--p-text\)/);
      expect(cuerpo).toMatch(/box-shadow\s*:\s*inset 0 0 0 1px var\(--p-text\)/);
      if (visto) {
        const marca = reglaDe(archivo, `${selector}::before`).map(r => r.cuerpo).join(';');
        expect(marca, `${selector}::before`).toMatch(/content\s*:/);
        expect(marca).toMatch(/border-width\s*:\s*0 2px 2px 0/);
      }
    });
  }
  // la tinta del anillo contra el fondo de la página, en los dos temas (--p-text cambia con el tema)
  test('el anillo de la tinta se ve contra el fondo', () => {
    for (const t of [CLARO, OSCURO]) expect(contraste(t['--p-text'], t['--p-ground'])).toBeGreaterThanOrEqual(3);
  });
});

describe('P11: "Reintentar" de la lista se puede tocar con el dedo', () => {
  test('.pl-link mide 44 px de alto en una pantalla táctil, como .rv-link', () => {
    for (const [archivo, clase] of [['publico-lista.css', '.pl-link'], ['publico-revision.css', '.rv-link']]) {
      const css = leer(archivo);
      const i = css.indexOf('@media (pointer:coarse){');
      expect(i, `${archivo} sin @media (pointer:coarse)`).toBeGreaterThan(-1);
      let fin = css.indexOf('{', i) + 1;
      for (let hondo = 1; hondo && fin < css.length; fin++) hondo += css[fin] === '{' ? 1 : css[fin] === '}' ? -1 : 0;
      const bloque = css.slice(i, fin).replace(/\s+/g, '');
      const regla = new RegExp(`\\${clase}\\{([^}]*)\\}`).exec(bloque)?.[1] ?? '';
      expect(regla, clase).toMatch(/min-height:44px/);
      expect(regla, clase).toMatch(/padding:/);
    }
  });
});
