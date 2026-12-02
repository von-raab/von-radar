// Pulido de la v5 (revisión de S83–S91 y de mejoras, 2026-11-19): lo que se veía mal y que se puede revisar en el
// CSS. Lo que depende de medir en pantalla (que nada se monte, que la barra no corte) lo revisa además
// pruebas/pulido-v5.spec.mjs en un navegador.
import { describe, test, expect } from 'vitest';
import { leerArea } from './hojas.js';
import { contraste, CLARO, OSCURO as O, OSCURO_SISTEMA as OS, temaCompleto } from './contraste-css.js';

// un área de pantallas/ entera ('creadores' son los creadores-*.css), en el orden de app.css y sin comentarios
const css = area => leerArea('pantallas/' + area).replace(/\/\*[\s\S]*?\*\//g, '');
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

const OSCURO = temaCompleto(O), OSCURO_SISTEMA = temaCompleto(OS);   // los oscuros, con lo del claro que no cambian

describe('"Elegir todos" a medias (algunos elegidos) se distingue de la casilla vacía', () => {
  const r = reglas(css('creadores'));
  test('input.selcas tiene su estado intermedio: el relleno de la elegida y una raya', () => {
    const relleno = r.find(x => /input\.selcas:(is\([^)]*:indeterminate[^)]*\)|indeterminate)$/.test(x.selector));
    expect(relleno?.cuerpo, 'falta input.selcas:indeterminate').toMatch(/background:var\(--app-am\)/);
    const raya = r.find(x => /input\.selcas:indeterminate::after$/.test(x.selector));
    expect(raya?.cuerpo, 'falta la raya (::after) del intermedio').toMatch(/background:(#[0-9A-Fa-f]{6})/);
  });
  test('la raya contra el relleno llega a 3:1 (WCAG 1.4.11), en claro y en oscuro', () => {
    const raya = reglas(css('creadores')).find(x => /input\.selcas:indeterminate::after$/.test(x.selector));
    const color = raya.cuerpo.match(/background:(#[0-9A-Fa-f]{6})/)[1];
    for (const t of [CLARO, OSCURO]) expect(contraste(color, t['--app-am'])).toBeGreaterThanOrEqual(3);
  });
});

describe('Scouting a 390 px: "¿Por qué…?" no queda encima de "EMV · costo · envío"', () => {
  test('en el celular, la fila del porqué no se posiciona como el botón de sacar (su único td también es el último)', () => {
    const r = reglas(bloque(css('scouting'), '@container paso (max-width:639.98px)'));
    const absolutas = r.filter(x => /td:last-child/.test(x.selector) && /position:absolute/.test(x.cuerpo));
    expect(absolutas.length).toBeGreaterThan(0);
    for (const x of absolutas) expect(x.selector, x.selector).toMatch(/tr:not\(\.scpq\)/);
  });
});

describe('la barra del celular de un usuario equipo (7 entradas) no corta los nombres', () => {
  test('las columnas se reparten según lo que mide cada nombre, no en partes iguales', () => {
    const r = reglas(bloque(css('midia'), '@media (max-width:699.98px)'));
    const nav = r.find(x => x.selector === ':root[data-diseno="b"] body[data-menu-sesion] header nav');
    expect(nav?.cuerpo).toMatch(/grid-auto-columns:minmax\(min-content,\s*1fr\)/);
    expect(nav?.cuerpo).toMatch(/grid-auto-flow:column/);
  });
});

describe('el chip elegido en oscuro se ve contra su propio relleno', () => {
  for (const [nombre, t] of [['oscuro', OSCURO], ['oscuro del sistema', OSCURO_SISTEMA]]) {
    test(`en ${nombre}: el borde dorado contra el relleno del chip elegido (--app-am-100) llega a 4,5 y el texto sigue igual`, () => {
      expect(contraste(t['--app-am-borde'], t['--app-am-100'])).toBeGreaterThanOrEqual(4.5);
      // .pchip2.on (la ficha y comparar) va sobre --app-am-200: ahí, 3:1
      expect(contraste(t['--app-am-borde'], t['--app-am-200'])).toBeGreaterThanOrEqual(3);
      expect(contraste(t['--app-am-tinta'], t['--app-am-100'])).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('"a revisar" (ER imposible) en las líneas de datos de Clientes y Campañas', () => {
  test('en las sugerencias de Campañas, la línea de datos no parte "a revisar" en otra línea', () => {
    const r = reglas(css('campanas'));
    const linea = r.find(x => /#vCamp \.sugrow \.nm (> )?span$/.test(x.selector) && /display:block/.test(x.cuerpo));
    expect(linea?.selector).toMatch(/\.nm > span$/);
  });
  test('dentro de una línea de datos va del tamaño del texto (no al 80 % de 12,5 px)', () => {
    const r = reglas(css('base'));
    const enLinea = r.find(x => /\.dato/.test(x.selector) && /\.er-revisar$/.test(x.selector));
    expect(enLinea?.cuerpo).toMatch(/font-size:1em/);
    // la regla de la base (radar/campanas-y-estadistica.css, .sugrow .nm span{display:block}) también le llega: acá
    // vuelve a la línea
    expect(enLinea?.cuerpo).toMatch(/display:inline\b/);
    expect(enLinea?.selector).toMatch(/\.sugrow/);
  });
});

describe('"Atajos y ayuda" (dialog#ayuda) cabe entero en la pantalla', () => {
  // Desde S90 la hoja de atajos es más alta que la pantalla: el diálogo baja 12vh y, con max-height de 100dvh - 24px,
  // su final (el manual y "Ver el tutorial guiado") quedaba debajo del borde, sin poder alcanzarse ni con scroll.
  /** Un largo de CSS (calc con vh, dvh y px) en px, para una pantalla de `alto`. */
  const px = (largo, alto) => Function(`return ${largo.replace(/calc\(/g, '(')
    .replace(/(-?\d+(?:\.\d+)?)d?vh/g, (_, n) => `(${n}*${alto}/100)`).replace(/(-?\d+(?:\.\d+)?)px/g, '$1')}`)();
  test('lo que baja más su alto máximo no pasa del borde de abajo, en escritorio y en el celular', () => {
    const regla = reglas(css('base')).find(x => x.selector === ':root[data-diseno="b"] dialog.ayuda');
    const arriba = regla?.cuerpo.match(/inset:([^\s;]+)/)?.[1];
    const max = regla?.cuerpo.match(/max-height:([^;]+)/)?.[1];
    expect(arriba, 'inset').toBeTruthy();
    expect(max, 'max-height').toBeTruthy();
    for (const alto of [568, 720, 844, 900, 1080]) expect(px(arriba, alto) + px(max, alto), `a ${alto} px`).toBeLessThanOrEqual(alto);
  });
});

describe('al tacto, 44 px también en las piezas comprometidas y en el cruce de la vista de campaña', () => {
  // s72 ("en la vista de una campaña todo control mide 44 px o más"): "Agregar una pieza", la fecha y el estado que
  // abre la publicación (S87) medían 32 y 23 px; los links del resultado del cruce (S94), 19,5.
  const alTacto = archivo => reglas([...css(archivo).matchAll(/@media \(pointer:coarse\)\{/g)]
    .map(m => bloque(css(archivo).slice(m.index), '@media (pointer:coarse)')).join('\n'));
  const mide44 = (r, patron) => r.some(x => patron.test(x.selector) && /min-height:44px/.test(x.cuerpo));
  test('plan.css: "Agregar una pieza", la fecha, el estado que es link y los campos de agregar', () => {
    const r = alTacto('plan');
    for (const p of [/\.pl-mas\b/, /\.pl-fecha\b/, /a\.pl-estado\b/, /\.pl-campo\b/]) expect(mide44(r, p), String(p)).toBe(true);
  });
  test('campanas.css: los links del resultado del cruce', () => {
    expect(mide44(alTacto('campanas'), /\.cv-cruce-res \.lnk\b/)).toBe(true);
  });
});
