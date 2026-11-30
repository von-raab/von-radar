// En el celular (390 px), Ajustes y una campaña en tablero quedaban más anchas que la pantalla (793 y 871 px: había que
// deslizar la página de lado) y la caja "Cifras del export…" vieja salía del ancho de una palabra. Después, el barrido
// de 320 a 1024 px encontró tres más: Ajustes a 600 y 768 px (793 y 801), la cabecera de Creadores (y la ficha) a
// 320 px (358; con el dedo, 388 px a 320 y 360) y "Vencida hace 2 días" en las piezas comprometidas a 320 px (337).
// Y una que no ensanchaba la página: "Instagram" montado sobre "Quitar" en las piezas comprometidas a 320 px.
// Aquí, las reglas de CSS que lo arreglan. Lo que se mide en pantalla lo vigila la revisión visual: avisa y sale con 1 si una vista del
// después queda más ancha que la pantalla (scripts/revision-visual/capturar.mjs, medirDesborde).
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerArea } from './hojas.js';

const DIR = import.meta.dirname;
// un área entera ('radar', 'pantallas/base'…), con sus archivos en el orden de app.css y sin comentarios
const css = area => leerArea(area).replace(/\/\*[\s\S]*?\*\//g, '');
const reglas = texto => [...texto.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim().replace(/\s+/g, ' '), cuerpo: m[2] }));
/** Lo de adentro de todos los @media que empiezan así (admin-*.css tiene varios del mismo ancho). */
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
/** El texto sin ningún @media: las reglas que valen en todos los anchos. */
const sinMedia = texto => {
  let fuera = '';
  for (let i = 0; i < texto.length;) {
    const m = texto.indexOf('@media', i);
    if (m < 0) { fuera += texto.slice(i); break; }
    fuera += texto.slice(i, m);
    let n = 0, j = texto.indexOf('{', m);
    for (; j < texto.length; j++) {
      if (texto[j] === '{') n++;
      else if (texto[j] === '}' && --n === 0) break;
    }
    i = j + 1;
  }
  return fuera;
};

describe('Ajustes: la tabla de usuarios no ensancha la página (793 px a 390 y 600, 801 a 768)', () => {
  test('table.lst trae un ancho mínimo de 760 px (es el de la lista de creadores)', () => {
    expect(cuerpoDe(reglas(css('radar')), 'table.lst')).toMatch(/min-width:760px/);
  });
  test('la de usuarios (4 columnas) lo suelta en todos los anchos: cabe en su caja y los botones bajan de línea', () => {
    // Si lo soltara solo en tarjetas (bajo 560 px), entre 561 y ~800 px la tabla seguiría midiendo 760 px.
    const r = reglas(sinMedia(css('pantallas/admin')));
    expect(cuerpoDe(r, ':root[data-diseno="b"] #cfgUsuarios table.usr-tabla')).toMatch(/min-width:0\b/);
  });
  test('bajo 560 px sigue pasando a tarjetas', () => {
    const r = reglas(bloques(css('pantallas/admin'), '@media (max-width:560px)'));
    expect(r.some(x => /tbody/.test(x.selector) && /display:block/.test(x.cuerpo))).toBe(true);
  });
});

describe('La cabecera de Creadores a 320 px (y con el dedo a 360): "Vista lista" no ensancha la página', () => {
  // La fila de arriba del celular: el sello, la lupa, "Deshacer", los avisos y, en .hcta, "Vista lista", la sesión y
  // Kal.AI. Con su texto, "Vista lista" mide 80 px ("Vista plantillas", 109) y la fila no cabía.
  const base = css('pantallas/base');
  const r = reglas(bloques(base, '@media (max-width:699.98px)'));
  test('en el celular queda en un cuadrado de 34 px, sin el texto a la vista (sigue para los lectores de pantalla)', () => {
    const cuerpo = cuerpoDe(r, ':root[data-diseno="b"] .hcta #bLista');
    expect(cuerpo).toMatch(/width:34px/);
    expect(cuerpo).toMatch(/font-size:0\b/);
    expect(cuerpo).toMatch(/padding:0\b/);
  });
  test('con un dibujo para cada estado: la lista y, apretado ("Vista plantillas"), las plantillas', () => {
    expect(cuerpoDe(r, ':root[data-diseno="b"] .hcta #bLista::before')).toMatch(/mask:/);
    expect(cuerpoDe(r, ':root[data-diseno="b"] .hcta #bLista[aria-pressed="true"]::before')).toMatch(/mask-image:/);
  });
  test('con el dedo, 44 px como "Deshacer" y los avisos', () => {
    const t = reglas(bloques(base, '@media (pointer:coarse) and (max-width:699.98px)'));
    expect(cuerpoDe(t, ':root[data-diseno="b"] .hcta #bLista')).toMatch(/width:44px/);
  });
  test('bajo 360 px, menos aire entre los botones: así la fila deja su margen de 16 px a la derecha', () => {
    const t = reglas(bloques(base, '@media (max-width:359.98px)'));
    expect(cuerpoDe(t, ':root[data-diseno="b"] header')).toMatch(/column-gap:6px/);
    expect(cuerpoDe(t, ':root[data-diseno="b"] header .hcta')).toMatch(/gap:4px/);
  });
});

describe('Creadores a 320 px con el dedo: la fila de arriba cabe (338 px: siete botones de 44 px no caben en 288)', () => {
  // El sello (28), la lupa, "Deshacer", los avisos, "Vista lista" y Kal.AI (44 cada uno) y la sesión (36): 284 px sin
  // aire entre ellos, en 288. La sesión abre el mismo menú que "Más" (o "Mi cuenta"), que en el celular está en la barra
  // de abajo: ahí, y solo ahí, se va de la fila.
  test('con el dedo, bajo 360 px y con "Vista lista" a la vista, la sesión deja la fila', () => {
    const t = reglas(bloques(css('pantallas/base'), '@media (pointer:coarse) and (max-width:359.98px)'));
    expect(cuerpoDe(t, ':root[data-diseno="b"] header:has(#bLista:not(.oculto)) .quien')).toMatch(/display:none/);
  });
  test('la sesión y "Más" abren el mismo menú', () => {
    const html = readFileSync(join(DIR, '..', '..', 'index.html'), 'utf8');
    expect(html).toMatch(/id="navMas"[^>]*aria-controls="menuMas"/);
    expect(html).toMatch(/class="quien" id="quien"[^>]*aria-controls="menuMas"/);
  });
});

describe('Las piezas comprometidas a 320 px: el estado no ensancha la página', () => {
  // A 320 px, al estado le quedan 82 px y "Vencida hace 2 días" mide 128 en una línea; "Publicada sin aprobación", 150.
  test('en el celular, el estado y la aprobación bajan de línea si no caben (antes, white-space:nowrap)', () => {
    const r = reglas(bloques(css('pantallas/plan'), '@media (max-width:640px)'));
    const cuerpo = cuerpoDe(r, ':root[data-diseno="b"] #vCampana .pl-estados > :is(.pl-estado,.pl-aprob)');
    expect(cuerpo).toMatch(/white-space:normal/);
    expect(cuerpo).toMatch(/min-width:0\b/);
    expect(r.some(x => /\.pl-estado\b/.test(x.selector) && /white-space:nowrap/.test(x.cuerpo))).toBe(false);
  });
});

describe('Una campaña a 390 px: el texto "solo para lectores" de la tabla de piezas no ensancha la página', () => {
  const r = reglas(css('pantallas/campanas'));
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
    const cuerpo = cuerpoDe(reglas(css('pantallas/campanas')), ':root[data-diseno="b"] #vCampana .cv-fresca.vieja');
    expect(cuerpo).toMatch(/margin-right:100%/);
    expect(cuerpo).toMatch(/flex:0 0 auto/);
    expect(cuerpo).toMatch(/max-width:100%/);
  });
});

describe('Las piezas comprometidas bajo 390 px: la red se lee entera y no se monta sobre "Quitar"', () => {
  // La grilla del celular (20px auto minmax(0,1fr) auto) ponía el formato (fila 1) y la fecha (fila 2, 136 px) en la
  // misma columna: la columna salía de 136 px aunque el formato mida 30 y a la red le quedaban 18 px a 320 (58 a 360).
  // "Instagram" con su ícono mide 63 y no baja de línea (white-space:nowrap): se montaba 33 px sobre "Quitar". No
  // ensanchaba la página, así que la revisión visual no lo veía (ahora lo avisa: capturar.mjs, medirMontados).
  const cuerpo = s => cuerpoDe(reglas(bloques(css('pantallas/plan'), '@media (max-width:389.98px)')), `:root[data-diseno="b"] #vCampana ${s}`);
  test('cinco columnas: la casilla, el formato, una auxiliar, la que se estira y "Quitar"', () => {
    expect(cuerpo('.pl-pieza')).toMatch(/grid-template-columns:20px auto auto minmax\(0,1fr\) auto/);
  });
  test('la fecha cruza el formato y la auxiliar: ya no le da su ancho a la columna del formato', () => {
    expect(cuerpo('.pl-fecha')).toMatch(/grid-column:2 \/ 4/);
  });
  test('la red va justo después del formato, hasta "Quitar"; el estado, después de la fecha hasta el borde', () => {
    expect(cuerpo('.pl-pieza :is(.cv-red,.pl-sinred)')).toMatch(/grid-column:3 \/ 5/);
    expect(cuerpo('.pl-estados')).toMatch(/grid-column:4 \/ 6/);
    expect(cuerpo('.pl-quitar')).toMatch(/grid-column:5\b/);
  });
  test('"Quitar" se toca con el dedo: 44 px al tacto', () => {
    const t = reglas(bloques(css('pantallas/plan'), '@media (pointer:coarse)'));
    const q = cuerpoDe(t, ':root[data-diseno="b"] #vCampana .pl-quitar');
    expect(q).toMatch(/min-height:44px/);
    expect(q).toMatch(/min-width:44px/);
  });
});

describe('S107 · P11: las casillas chicas tienen 44 px al tacto, sin cambiar su dibujo', () => {
  // La casilla de elegir de las tarjetas de Creadores mide 22×22 y está sobre la tarjeta que abre la ficha: un toque
  // corrido abría la ficha. La de elegir una pieza comprometida mide 16×16. Al tacto, la zona crece a 44×44 alrededor
  // del mismo dibujo: un ::before centrado en la de Creadores y una etiqueta que envuelve la de la pieza (como
  // .tb-selbox del tablero).
  const px = (cuerpo, prop) => Number(new RegExp(`(?:^|;)\\s*${prop}:(-?\\d+)px`).exec(cuerpo)?.[1]);
  // Revisión v5.1: el ::before absoluto se mide desde la caja de adentro (la del relleno), no desde la de afuera: con
  // box-sizing:border-box (el de Chromium para un checkbox), 22 px menos los 2 px de borde de cada lado son 18, y
  // inset:-11px daba 40×40. Se resta el borde de input.selcas.
  test('Creadores: el ::before de la casilla de la tarjeta cubre 44×44 centrado, contado desde adentro del borde', () => {
    const t = reglas(bloques(css('pantallas/creadores'), '@media (pointer:coarse)'));
    const c = cuerpoDe(t, ':root[data-diseno="b"] #grid .item > .carta-sel::before');
    expect(c).toMatch(/content:""/);
    expect(c).toMatch(/position:absolute/);
    const base = cuerpoDe(reglas(sinMedia(css('pantallas/creadores'))), ':root[data-diseno="b"] input.selcas');
    const borde = Number(/border:(\d+)px solid/.exec(base)?.[1]);
    expect(borde).toBe(2);
    expect(22 - 2 * borde - 2 * px(c, 'inset')).toBeGreaterThanOrEqual(44);
    // el dibujo sigue de 22×22
    expect(cuerpoDe(reglas(sinMedia(css('pantallas/creadores'))), ':root[data-diseno="b"] #grid .item > .carta-sel'))
      .toMatch(/width:22px;height:22px/);
  });
  test('la pieza comprometida: su casilla va en una etiqueta de 44×44 al tacto; la casilla sigue de 16×16', () => {
    const t = reglas(bloques(css('pantallas/plan'), '@media (pointer:coarse)'));
    const c = cuerpoDe(t, ':root[data-diseno="b"] #vCampana .pl-selbox');
    expect(px(c, 'width')).toBeGreaterThanOrEqual(44);
    expect(px(c, 'height')).toBeGreaterThanOrEqual(44);
    // los márgenes negativos devuelven los 28 px de más: la fila no cambia de alto ni de ancho
    expect(px(c, 'margin')).toBe(-14);
    expect(cuerpoDe(reglas(sinMedia(css('pantallas/plan'))), ':root[data-diseno="b"] #vCampana .pl-sel')).toMatch(/width:16px;height:16px/);
    const plan = readFileSync(join(DIR, '..', 'vistas', 'plan.js'), 'utf8');
    expect(plan).toMatch(/<label class="pl-selbox"><input type="checkbox" class="pl-sel"/);
  });
});

// Revisión v5.1 de S107: con la barra plegada (64 px) el botón de al lado del guardado queda en su dibujo.
describe('revisión v5.1: con la barra plegada, el botón del guardado queda en su dibujo', () => {
  test('"Reintentar" (82 px) se salía de la barra de 64 px: ↻ o ✕, con su title', () => {
    const r = reglas(bloques(css('pantallas/base'), '@media (min-width:1100px)'));
    const p = ':root[data-diseno="b"][data-menu="plegado"] .hcta .guardado-acc';
    expect(cuerpoDe(r, p)).toMatch(/width:34px;height:34px;padding:0;font-size:0/);
    expect(cuerpoDe(r, `${p}::before`)).toMatch(/content:"↻"/);
    expect(cuerpoDe(r, `${p}[aria-label]::before`)).toMatch(/content:"✕"/);
  });
});

// Con un error de guardado a la vista, la fila de arriba del celular y de la tablet era más ancha que la pantalla: el
// texto del error y su botón iban en la fila, al lado de la sesión (Creadores: 485 px a 390, 822 a 768; con el dedo,
// 535 y 852). Bajo 1100 px el aviso va en su propia franja, abajo de la barra de arriba, a todo el ancho.
describe('con un error de guardado, la fila de arriba cabe: bajo 1100 px el aviso va en su propia franja', () => {
  const base = css('pantallas/base');
  const html = readFileSync(join(DIR, '..', '..', 'index.html'), 'utf8');
  const ERROR = ':is([data-estado="error"],[data-estado="sin-conexion"])';
  const fila = `:root[data-diseno="b"] .guardado-fila:has(> .guardado${ERROR})`;
  test('el estado y su botón van juntos en .guardado-fila, dentro de .hcta (el orden del foco no cambia)', () => {
    expect(html).toMatch(/<div class="hcta">\s*(<!--[\s\S]*?-->\s*)?<div class="guardado-fila"[^>]*>\s*<span class="guardado" id="guardado"[\s\S]*?<\/span>\s*<button[^>]*id="guardadoAcc"[^>]*>[^<]*<\/button>\s*<\/div>/);
  });
  test('en el escritorio la envoltura no existe para el dibujo (display:contents): la barra lateral queda igual', () => {
    expect(cuerpoDe(reglas(sinMedia(base)), ':root[data-diseno="b"] .guardado-fila')).toMatch(/display:contents/);
  });
  test('bajo 1100 px, con un error o sin conexión, la franja sale del flujo de la fila y va a todo el ancho', () => {
    const r = reglas(bloques(base, '@media (max-width:1099.98px)'));
    const cuerpo = cuerpoDe(r, fila);
    expect(cuerpo).toMatch(/display:flex/);
    expect(cuerpo).toMatch(/position:absolute/);
    expect(cuerpo).toMatch(/left:16px/);
    expect(cuerpo).toMatch(/right:16px/);
    expect(cuerpo).toMatch(/height:44px/);
    // la barra de arriba le guarda su lugar: la franja no tapa nada
    expect(cuerpoDe(r, `:root[data-diseno="b"] header:has(.guardado${ERROR})`)).toMatch(/padding-bottom:calc\(44px \+/);
  });
  test('el texto usa el ancho que queda (hasta dos líneas) y ya no se achica para caber en la fila', () => {
    const r = reglas(bloques(base, '@media (max-width:1099.98px)'));
    const cuerpo = cuerpoDe(r, `${fila} .guardado`);
    expect(cuerpo).toMatch(/max-width:none/);
    expect(cuerpo).toMatch(/-webkit-line-clamp:2/);
    // el aire de arriba y de abajo va en un borde transparente (pinta el fondo): en el padding se asomaba la 3.ª línea
    expect(cuerpo).toMatch(/padding-block:0/);
    expect(cuerpo).toMatch(/border-block:4px solid transparent/);
    expect(r.some(x => /guardado:has\(\+ \.guardado-acc/.test(x.selector))).toBe(false);
  });
  test('en la franja hay lugar para la palabra del botón ("Reintentar", como dice el aviso): no queda en su dibujo', () => {
    const r = reglas(bloques(base, '@media (max-width:699.98px)'));
    expect(r.some(x => /guardado-acc/.test(x.selector))).toBe(false);
  });
  test('con el dedo, el botón sigue de 44 px', () => {
    expect(cuerpoDe(reglas(bloques(base, '@media (pointer:coarse)')), ':root[data-diseno="b"] .guardado-acc'))
      .toMatch(/min-width:44px;min-height:44px/);
  });
});
