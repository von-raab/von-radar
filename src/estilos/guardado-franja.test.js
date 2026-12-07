// S113 (UX-1): desde 1100 px el aviso "No se guardó… Reintentar" vivía al fondo de la barra lateral, fuera de la
// pantalla a 1280×860 y 1440×900, y en el celular lo tapaba la ficha abierta. Ahora también va en una franja arriba
// del contenido (#guardadoFranja, ui/guardado.js decide cuándo se ve). Aquí, el HTML y las reglas de CSS que la ponen
// a la vista; en pantalla lo mide pruebas/s113-errores-a-la-vista.spec.mjs (boundingBox dentro del viewport).
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contraste, CLARO, OSCURO, OSCURO_SISTEMA, temaCompleto } from './contraste-css.js';

const DIR = import.meta.dirname;
const base = readFileSync(join(DIR, 'pantallas', 'base-tokens-y-barra.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const html = readFileSync(join(DIR, '..', '..', 'index.html'), 'utf8');
const reglas = texto => [...texto.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(m => ({ selector: m[1].trim().replace(/\s+/g, ' '), cuerpo: m[2] }));
/** Lo de adentro de los @media que empiezan así. */
const bloque = inicio => {
  const partes = [];
  for (let i = base.indexOf(inicio); i >= 0; i = base.indexOf(inicio, i + 1)) {
    let n = 0, j = base.indexOf('{', i);
    const desde = j + 1;
    for (; j < base.length; j++) { if (base[j] === '{') n++; else if (base[j] === '}' && --n === 0) break; }
    partes.push(base.slice(desde, j));
  }
  if (!partes.length) throw new Error(`no está ${inicio}`);
  return partes.join('\n');
};
const cuerpoDe = (texto, selector) => reglas(texto).filter(x => x.selector === selector).map(x => x.cuerpo).join(';');
const F = ':root[data-diseno="b"] .guardado-franja';

describe('S113: la franja del error de guardado', () => {
  test('va en el body, fuera de la barra (que con una capa abierta queda inert), con su texto, su botón y su ✕', () => {
    const m = /<\/header>\s*(<!--[\s\S]*?-->\s*)?<div class="guardado-franja" id="guardadoFranja" hidden>([\s\S]*?)<\/div>/.exec(html);
    expect(m, 'la franja va justo después de </header>').toBeTruthy();
    const adentro = m[2];
    expect(adentro).toMatch(/<p class="gfr-txt" id="guardadoFranjaTxt"><\/p>/);
    expect(adentro).toMatch(/<button type="button" class="guardado-acc gfr-acc" id="guardadoFranjaAcc">Reintentar<\/button>/);
    expect(adentro).toMatch(/<button type="button" class="gfr-x" id="guardadoFranjaX" aria-label="Ocultar el aviso de guardado"/);
    // no es otro role="status": el de la barra ya lo anuncia (S107, P13)
    expect(adentro).not.toMatch(/role=/);
  });

  test('desde 1100 px, arriba del contenido y pegada arriba al desplazarse; lo enfocado no queda debajo', () => {
    const r = bloque('@media (min-width:1100px)');
    expect(cuerpoDe(r, F)).toMatch(/position:sticky;top:0/);
    expect(cuerpoDe(r, ':root[data-diseno="b"]:has(#guardadoFranja:not([hidden]))')).toMatch(/scroll-padding-top:/);
  });

  test('bajo 1100 px, fija arriba y solo con una capa abierta (sin capa, la barra de arriba ya dice el error)', () => {
    const r = bloque('@media (max-width:1099.98px)');
    expect(cuerpoDe(r, F)).toMatch(/position:fixed;top:0;left:0;right:0/);
    expect(cuerpoDe(r, ':root[data-diseno="b"]:not(:has(:is(#ficha,#cmpw,#propw,#nfow).on)) .guardado-franja'))
      .toMatch(/display:none/);
  });

  test('encima de la ficha, su fondo y #cmpw (z-index 61, 60 y 70), y la ficha abierta empieza abajo de la franja', () => {
    expect(Number(/z-index:(\d+)/.exec(cuerpoDe(base, F))?.[1])).toBeGreaterThan(70);
    expect(cuerpoDe(base, ':root[data-diseno="b"]:has(#guardadoFranja:not([hidden])) .ficha')).toMatch(/top:var\(--app-franja\)/);
  });

  test('oculta (hidden), no se dibuja; su texto llega a dos líneas sin ensanchar nada', () => {
    expect(cuerpoDe(base, `${F}[hidden]`)).toMatch(/display:none/);
    const txt = cuerpoDe(base, ':root[data-diseno="b"] .gfr-txt');
    expect(txt).toMatch(/min-width:0/);
    expect(txt).toMatch(/-webkit-line-clamp:2/);
  });

  for (const [nombre, tema] of [['claro', CLARO], ['oscuro', temaCompleto(OSCURO)], ['oscuro del sistema', temaCompleto(OSCURO_SISTEMA)]]) {
    test(`en ${nombre}: el texto a 4,5:1 sobre su fondo y el borde a 3:1 contra la página`, () => {
      expect(cuerpoDe(base, F)).toMatch(/background:var\(--app-neg-bg\);color:var\(--app-text\);border-bottom:1px solid var\(--app-neg\)/);
      expect(contraste(tema['--app-text'], tema['--app-neg-bg'])).toBeGreaterThanOrEqual(4.5);
      expect(contraste(tema['--app-neg'], tema['--app-ground'])).toBeGreaterThanOrEqual(3);
      // sin conexión: los colores de "Sin conexión" de la barra, con un borde que se ve
      expect(cuerpoDe(base, `${F}[data-estado="sin-conexion"]`)).toMatch(/background:var\(--app-warn-bg\);border-bottom-color:var\(--app-warn-ink\)/);
      expect(contraste(tema['--app-text'], tema['--app-warn-bg'])).toBeGreaterThanOrEqual(4.5);
      expect(contraste(tema['--app-warn-ink'], tema['--app-ground'])).toBeGreaterThanOrEqual(3);
    });
  }
});
