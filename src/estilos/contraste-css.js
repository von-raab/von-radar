// Apoyo de los tests de estilos (contraste-radar.test.js y pulido-v5.test.js; no entra al build): la razón de contraste de
// WCAG 2.x y los colores de B que define base.css, en claro, en oscuro elegido y en oscuro del sistema.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = readFileSync(join(import.meta.dirname, 'pantallas', 'base.css'), 'utf8');
const canal = v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminancia = hex => { const n = parseInt(hex.slice(1), 16); return 0.2126 * canal(n >> 16) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255); };
/** La razón de contraste entre dos colores #RRGGBB (de 1 a 21). */
export const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Los tokens --b-* con un color #RRGGBB del bloque de base.css que empieza con `inicio` (falla si no está). */
export const tokensDe = inicio => {
  const i = BASE.indexOf(inicio);
  if (i < 0) throw new Error(`no está el bloque ${inicio}`);
  const cuerpo = BASE.slice(i + inicio.length, BASE.indexOf('}', i));
  return Object.fromEntries([...cuerpo.matchAll(/(--b-[\w-]+)\s*:\s*(#[0-9A-Fa-f]{6})\b/g)].map(m => [m[1], m[2]]));
};
export const CLARO = tokensDe(':root[data-diseno="b"]{');
// Los dos oscuros traen solo lo que cambian: temaCompleto les suma lo del claro.
export const OSCURO = tokensDe(':root[data-diseno="b"][data-theme="dark"]{');
export const OSCURO_SISTEMA = tokensDe(':root[data-diseno="b"]:not([data-theme="light"]){');
export const temaCompleto = t => ({ ...CLARO, ...t });
