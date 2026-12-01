// S115 (COD-5): una declaración de radar/ que pantallas/ siempre pisa no hace nada y engaña a quien la lee. Siempre
// pisa = una regla de pantallas/ con `:root[data-diseno="b"] <el mismo selector>` (más específica: gana siempre), la
// misma propiedad (o un shorthand que la cubre) y sin un @media o @supports que la haga valer solo a veces. Había 72
// (el menú Más, .cmpdock, .miclave, .ptit, .aviso, .loader…, y el fondo blanco al imprimir, que nunca aplicó).
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOJAS } from './hojas.js';

const DIR = import.meta.dirname;
const PREFIJO = ':root[data-diseno="b"] ';
const norm = s => s.replace(/\s+/g, ' ').replace(/\s*([>+~,])\s*/g, '$1').replace(/'/g, '"').trim();

/**
 * Las declaraciones de una hoja: [{sel: [selectores], ctx: '@media …', prop, imp}]. Alcanza para este CSS (reglas
 * planas dentro de @media/@supports; respeta strings, paréntesis y comentarios).
 */
const declaraciones = css => {
  const out = [], pila = [];
  let buf = '', comillas = '', parens = 0;
  const texto = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const cerrarDecl = () => {
    const regla = pila.at(-1);
    const d = buf.trim(); buf = '';
    if (!regla || regla.tipo !== 'regla' || !d.includes(':')) return;
    const prop = d.slice(0, d.indexOf(':')).trim().toLowerCase();
    const ctx = pila.filter(p => p.tipo === 'at').map(p => p.texto).join(' | ');
    out.push({ sel: regla.sel, ctx, prop, imp: /!\s*important\s*$/.test(d) });
  };
  for (const c of texto) {
    if (comillas) { buf += c; if (c === comillas) comillas = ''; continue; }
    if (c === '"' || c === "'") { comillas = c; buf += c; continue; }
    if (c === '(') parens++;
    if (c === ')') parens--;
    if (parens > 0) { buf += c; continue; }
    if (c === '{') {
      const p = buf.trim(); buf = '';
      pila.push(p.startsWith('@') ? { tipo: 'at', texto: norm(p) } : { tipo: 'regla', sel: p.split(',').map(norm) });
    } else if (c === '}') { cerrarDecl(); pila.pop(); }
    else if (c === ';') cerrarDecl();
    else buf += c;
  }
  return out.filter(d => !d.ctx.includes('keyframes'));
};

// qué longhands cubre un shorthand (lo que usa este CSS)
const CUBRE = {
  margin: /^margin-/, padding: /^padding-/, background: /^background-/, font: /^font-|^line-height$/,
  border: /^border-(top|right|bottom|left)(-(width|style|color))?$|^border-(width|style|color)$/, gap: /^(row|column)-gap$/,
  'border-radius': /^border-(top|bottom)-(left|right)-radius$/, inset: /^(top|right|bottom|left)$/,
  transition: /^transition-/, overflow: /^overflow-(x|y)$/, flex: /^flex-(grow|shrink|basis)$/,
};
const cubre = (P, q) => P === q || Boolean(CUBRE[P]?.test(q));

const hojas = carpeta => HOJAS.filter(h => h.startsWith(carpeta)).flatMap(h =>
  declaraciones(readFileSync(join(DIR, h), 'utf8')).map(d => ({ ...d, h })));

test('ninguna declaración de radar/ queda siempre pisada por pantallas/', () => {
  const pisan = new Map();
  for (const d of hojas('pantallas/')) for (const s of d.sel) {
    if (!s.startsWith(norm(PREFIJO))) continue;
    const resto = norm(s.slice(norm(PREFIJO).length));
    pisan.set(resto, [...(pisan.get(resto) || []), d]);
  }
  const muertas = hojas('radar/').filter(d => d.sel.every(s => (pisan.get(s) || [])
    .some(p => cubre(p.prop, d.prop) && (p.ctx === '' || p.ctx === d.ctx) && (p.imp || !d.imp))));
  expect(muertas.map(d => `${d.h}: ${d.ctx ? d.ctx + ' ' : ''}${d.sel.join(',')} { ${d.prop} }`)).toEqual([]);
});
