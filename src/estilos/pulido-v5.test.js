// Pulido de la v5 (revisión de S83–S91 y de mejoras, 2026-11-19): lo que se veía mal en B y que se puede revisar en el
// CSS. Lo que depende de medir en pantalla (que nada se monte, que la barra no corte) lo revisa además
// pruebas/pulido-v5.spec.mjs en un navegador.
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR_B = join(import.meta.dirname, 'b');
const css = archivo => readFileSync(join(DIR_B, archivo), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const reglas = texto => [...texto.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim().replace(/\s+/g, ' '), cuerpo: m[2] }));
/** El bloque de un @media o @container (lo de adentro), por cómo empieza. */
const bloque = (texto, inicio) => {
  const i = texto.indexOf(inicio);
  if (i < 0) throw new Error(`no está ${inicio}`);
  let n = 0, j = texto.indexOf('{', i);
  const desde = j + 1;
  for (; j < texto.length; j++) {
    if (texto[j] === '{') n++;
    else if (texto[j] === '}' && --n === 0) break;
  }
  return texto.slice(desde, j);
};

// Luminancia y contraste de WCAG 2.x (como contraste-b.test.js)
const canal = v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = hex => { const n = parseInt(hex.slice(1), 16); return 0.2126 * canal(n >> 16) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255); };
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const BASE = readFileSync(join(DIR_B, 'base.css'), 'utf8');
const tokens = inicio => {
  const i = BASE.indexOf(inicio);
  return Object.fromEntries([...BASE.slice(i, BASE.indexOf('}', i)).matchAll(/(--b-[\w-]+)\s*:\s*(#[0-9A-Fa-f]{6})\b/g)].map(m => [m[1], m[2]]));
};
const CLARO = tokens(':root[data-diseno="b"]{');
const OSCURO = { ...CLARO, ...tokens(':root[data-diseno="b"][data-theme="dark"]{') };
const OSCURO_SISTEMA = { ...CLARO, ...tokens(':root[data-diseno="b"]:not([data-theme="light"]){') };

describe('"Elegir todos" a medias (algunos elegidos) se distingue de la casilla vacía', () => {
  const r = reglas(css('creadores.css'));
  test('input.selcas tiene su estado intermedio: el relleno de la elegida y una raya', () => {
    const relleno = r.find(x => /input\.selcas:(is\([^)]*:indeterminate[^)]*\)|indeterminate)$/.test(x.selector));
    expect(relleno?.cuerpo, 'falta input.selcas:indeterminate').toMatch(/background:var\(--b-am\)/);
    const raya = r.find(x => /input\.selcas:indeterminate::after$/.test(x.selector));
    expect(raya?.cuerpo, 'falta la raya (::after) del intermedio').toMatch(/background:(#[0-9A-Fa-f]{6})/);
  });
  test('la raya contra el relleno llega a 3:1 (WCAG 1.4.11), en claro y en oscuro', () => {
    const raya = reglas(css('creadores.css')).find(x => /input\.selcas:indeterminate::after$/.test(x.selector));
    const color = raya.cuerpo.match(/background:(#[0-9A-Fa-f]{6})/)[1];
    for (const t of [CLARO, OSCURO]) expect(contraste(color, t['--b-am'])).toBeGreaterThanOrEqual(3);
  });
});

describe('Scouting a 390 px: "¿Por qué…?" no queda encima de "EMV · costo · envío"', () => {
  test('en el celular, la fila del porqué no se posiciona como el botón de sacar (su único td también es el último)', () => {
    const r = reglas(bloque(css('scouting.css'), '@container paso (max-width:639.98px)'));
    const absolutas = r.filter(x => /td:last-child/.test(x.selector) && /position:absolute/.test(x.cuerpo));
    expect(absolutas.length).toBeGreaterThan(0);
    for (const x of absolutas) expect(x.selector, x.selector).toMatch(/tr:not\(\.scpq\)/);
  });
});

describe('la barra del celular de un usuario equipo (7 entradas) no corta los nombres', () => {
  test('las columnas se reparten según lo que mide cada nombre, no en partes iguales', () => {
    const r = reglas(bloque(css('midia.css'), '@media (max-width:699.98px)'));
    const nav = r.find(x => x.selector === ':root[data-diseno="b"] body[data-menu-sesion] header nav');
    expect(nav?.cuerpo).toMatch(/grid-auto-columns:minmax\(min-content,\s*1fr\)/);
    expect(nav?.cuerpo).toMatch(/grid-auto-flow:column/);
  });
});

describe('el chip elegido en oscuro se ve contra su propio relleno', () => {
  for (const [nombre, t] of [['oscuro', OSCURO], ['oscuro del sistema', OSCURO_SISTEMA]]) {
    test(`en ${nombre}: el borde dorado contra el relleno del chip elegido (--b-am-100) llega a 4,5 y el texto sigue igual`, () => {
      expect(contraste(t['--b-am-borde'], t['--b-am-100'])).toBeGreaterThanOrEqual(4.5);
      // .pchip2.on (la ficha y comparar) va sobre --b-am-200: ahí, 3:1
      expect(contraste(t['--b-am-borde'], t['--b-am-200'])).toBeGreaterThanOrEqual(3);
      expect(contraste(t['--b-am-tinta'], t['--b-am-100'])).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('"a revisar" (ER imposible) en las líneas de datos de Clientes y Campañas', () => {
  test('en las sugerencias de Campañas, la línea de datos no parte "a revisar" en otra línea', () => {
    const r = reglas(css('campanas.css'));
    const linea = r.find(x => /#vCamp \.sugrow \.nm (> )?span$/.test(x.selector) && /display:block/.test(x.cuerpo));
    expect(linea?.selector).toMatch(/\.nm > span$/);
  });
  test('dentro de una línea de datos va del tamaño del texto (no al 80 % de 12,5 px)', () => {
    const r = reglas(css('base.css'));
    const enLinea = r.find(x => /\.dato/.test(x.selector) && /\.er-revisar$/.test(x.selector));
    expect(enLinea?.cuerpo).toMatch(/font-size:1em/);
    // la regla de A (radar.css, .sugrow .nm span{display:block}) también le llega: en B vuelve a la línea
    expect(enLinea?.cuerpo).toMatch(/display:inline\b/);
    expect(enLinea?.selector).toMatch(/\.sugrow/);
  });
});
