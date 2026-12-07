// S107 · P7: toda acción con data-accion se alcanza con el teclado. El listener de clic de ui/acciones.js manda el
// data-accion más cercano; con el teclado solo llegan los controles nativos (botón, enlace, campo) y lo que lleva
// role + tabindex (Enter y espacio lo activan como un clic). Este test lee las plantillas de src/ y de index.html:
// cada etiqueta con data-accion es un control nativo, tiene role y tabindex, está dentro de un botón o enlace, o
// lleva adentro un control con la misma acción (la fila de "Vista lista" de Creadores: el clic en la fila abre la
// ficha y el botón del @usuario es la vía del teclado). La fila de Creadores era la que fallaba.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const RAIZ = join(import.meta.dirname, '..', '..');
const archivos = [];
const recorrer = dir => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) recorrer(p);
    else if (/\.(js|html)$/.test(n) && !/\.test\.js$/.test(n)) archivos.push(p);
  }
};
recorrer(join(RAIZ, 'src'));
archivos.push(join(RAIZ, 'index.html'));

const NATIVOS = /^(button|a|input|select|textarea|summary|label|option)$/;
// el fin de una etiqueta: el primer > que no esté dentro de un ${…} de la plantilla
const finDeEtiqueta = (t, i) => {
  let prof = 0;
  for (let j = i; j < t.length; j++) {
    if (t[j] === '$' && t[j + 1] === '{') { prof++; j++; continue; }
    if (t[j] === '}' && prof) { prof--; continue; }
    if (t[j] === '>' && !prof) return j;
  }
  return -1;
};
const accionDe = attrs => /\sdata-accion="([^"$]*)"/.exec(attrs)?.[1] ?? null;
const enfocable = (etiqueta, attrs) => NATIVOS.test(etiqueta) || (/\srole=/.test(attrs) && /\stabindex=/.test(attrs));

/** Las etiquetas con data-accion que el teclado no alcanza, como "archivo:línea etiqueta acción". */
const sinTeclado = (texto, nombre = '') => {
  const malas = [];
  for (const m of texto.matchAll(/<([a-z][a-z0-9]*)\b/g)) {
    const fin = finDeEtiqueta(texto, m.index);
    if (fin < 0) continue;
    const attrs = texto.slice(m.index, fin);
    if (!/\sdata-accion=/.test(attrs)) continue;
    const etiqueta = m[1];
    if (enfocable(etiqueta, attrs)) continue;
    // dentro de un botón o un enlace que sigue abierto en la misma plantilla
    const antes = texto.slice(0, m.index);
    const plantilla = antes.slice(antes.lastIndexOf('`') + 1);
    const abierto = t => plantilla.lastIndexOf(`<${t}`) > plantilla.lastIndexOf(`</${t}>`);
    if (abierto('button') || abierto('a ')) continue;
    // o lleva adentro un control con la misma acción
    const accion = accionDe(attrs);
    const cierre = texto.indexOf(`</${etiqueta}>`, fin);
    const cuerpo = cierre > 0 ? texto.slice(fin, cierre) : '';
    if (accion && new RegExp(`<(button|a)\\b[^>]*data-accion="${accion}"`).test(cuerpo)) continue;
    // S117 (UX-9): también con una acción calculada, si el control de adentro lleva la misma expresión (la plantilla
    // de Creadores: <article data-accion="${esc(accion)}"> con el botón del nombre)
    const cruda = /\sdata-accion="([^"]*\$\{[^"]*)"/.exec(attrs)?.[1];
    if (cruda && new RegExp(`<(button|a)\\b[^>]*data-accion="${cruda.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(cuerpo)) continue;
    malas.push(`${nombre}:${antes.split('\n').length} <${etiqueta}> ${accion ?? '(acción calculada)'}`);
  }
  return malas;
};

describe('P7: toda acción con data-accion se alcanza con el teclado', () => {
  test('el escáner reconoce los casos', () => {
    expect(sinTeclado('<tr data-accion="ficha" data-id="1"><td><b>x</b></td></tr>')).toHaveLength(1);
    expect(sinTeclado('<tr data-accion="ficha"><td><button type="button" data-accion="ficha">x</button></td></tr>')).toEqual([]);
    expect(sinTeclado('<div data-accion="x" role="button" tabindex="0">a</div>')).toEqual([]);
    expect(sinTeclado('<button type="button"><span data-accion="x">a</span></button>')).toEqual([]);
    expect(sinTeclado('`<button>a</button>` + `<button>b`; x = `<div data-accion="x">a</div>`')).toHaveLength(1);
    expect(sinTeclado('<div class="${a > b ? 1 : 2}" data-accion="x">a</div>')).toHaveLength(1);
    expect(sinTeclado('<article data-accion="${esc(a)}"><button data-accion="${esc(a)}">x</button></article>')).toEqual([]);
    expect(sinTeclado('<article data-accion="${esc(a)}"><button data-accion="${esc(b)}">x</button></article>')).toHaveLength(1);
  });

  test('en src/ y en index.html, cada data-accion es un control, tiene role + tabindex o está con uno', () => {
    const malas = archivos.flatMap(f => sinTeclado(readFileSync(f, 'utf8'), f.slice(RAIZ.length + 1)));
    expect(malas).toEqual([]);
  });
});
