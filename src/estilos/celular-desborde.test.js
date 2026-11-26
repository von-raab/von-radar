// En el celular (390 px), Ajustes y una campaña en tablero quedaban más anchas que la pantalla (793 y 871 px: había que
// deslizar la página de lado) y la caja "Cifras del export…" vieja salía del ancho de una palabra. Aquí, las reglas
// de CSS que lo arreglan. Lo que se mide en pantalla lo vigila la revisión visual: avisa y sale con 1 si una vista del
// después queda más ancha que la pantalla (scripts/revision-visual/capturar.mjs, medirDesborde).
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = import.meta.dirname;
const css = archivo => readFileSync(join(DIR, archivo), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const reglas = texto => [...texto.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim().replace(/\s+/g, ' '), cuerpo: m[2] }));
/** Lo de adentro de todos los @media que empiezan así (admin.css tiene varios del mismo ancho). */
const bloques = (texto, inicio) => {
  const partes = [];
  for (let i = texto.indexOf(inicio); i >= 0; i = texto.indexOf(inicio, i + 1)) {
    let n = 0, j = texto.indexOf('{', i);
    const desde = j + 1;
    for (; j < texto.length; j++) {
      if (texto[j] === '{') n++;
      else if (texto[j] === '}' && --n === 0) break;
    }
    partes.push(texto.slice(desde, j));
  }
  if (!partes.length) throw new Error(`no está ${inicio}`);
  return partes.join('\n');
};
const cuerpoDe = (lista, selector) => lista.filter(x => x.selector === selector).map(x => x.cuerpo).join(';');

describe('Ajustes a 390 px: la tabla de usuarios en tarjetas no ensancha la página', () => {
  test('table.lst trae un ancho mínimo de 760 px (por eso hay que soltarlo en el celular)', () => {
    expect(cuerpoDe(reglas(css('radar.css')), 'table.lst')).toMatch(/min-width:760px/);
  });
  test('donde la tabla pasa a tarjetas (max-width:560px), suelta ese ancho mínimo', () => {
    const r = reglas(bloques(css('b/admin.css'), '@media (max-width:560px)'));
    expect(r.some(x => /tbody/.test(x.selector) && /display:block/.test(x.cuerpo)), 'ya no pasa a tarjetas ahí').toBe(true);
    expect(cuerpoDe(r, ':root[data-diseno="b"] #cfgUsuarios table.usr-tabla')).toMatch(/min-width:0\b/);
  });
});

describe('Una campaña a 390 px: el texto "solo para lectores" de la tabla de piezas no ensancha la página', () => {
  const r = reglas(css('b/campanas.css'));
  test('.cv-sr es absolute (sale del flujo y cuenta desde su bloque contenedor)', () => {
    expect(cuerpoDe(r, ':root[data-diseno="b"] #vCampana .cv-sr')).toMatch(/position:absolute/);
  });
  test('la caja que desliza la tabla es su bloque contenedor: position:relative junto a overflow-x:auto', () => {
    const cuerpo = cuerpoDe(r, ':root[data-diseno="b"] #vCampana .cv-tabla');
    expect(cuerpo).toMatch(/overflow-x:auto/);
    expect(cuerpo).toMatch(/position:relative/);
  });
});

describe('"Cifras del export…" vieja: del ancho de su texto, no de una palabra', () => {
  test('no se encoge (el margin-right:100% que la deja sola en su línea la encogía) y no pasa del ancho de la caja', () => {
    const cuerpo = cuerpoDe(reglas(css('b/campanas.css')), ':root[data-diseno="b"] #vCampana .cv-fresca.vieja');
    expect(cuerpo).toMatch(/margin-right:100%/);
    expect(cuerpo).toMatch(/flex:0 0 auto/);
    expect(cuerpo).toMatch(/max-width:100%/);
  });
});
