// Formato y escape de lo que se pinta: texto seguro para HTML, links seguros y números a la
// chilena (punto de miles, coma decimal).
import { esB } from './version.js';

// Escapa también la comilla simple: hay atributos armados entre comillas simples (data-graf,
// data-pto), y un apóstrofe en el texto los cortaba y dejaba colar otros atributos.
/**
 * Escapa un texto para meterlo en HTML, también entre comillas de un atributo.
 * @param {unknown} s
 * @returns {string}
 */
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// esc() cuida las comillas de un atributo, no el esquema del link: un href="javascript:…" se
// ejecuta al hacer clic aunque esté bien escapado. Un link que viene de los datos (planillas,
// campos que alguien pegó a mano) solo se pinta si es http, https o mailto; con cualquier otro
// esquema da '#', un destino que no hace nada. Se usa en TODO href armado con datos, por dentro
// de esc(): esc(urlSegura(link)). Si falta, falla el test que revisa esos href en index.html.
/**
 * @param {unknown} u
 * @returns {string} el link sin espacios en los bordes, o '#' si no es http, https ni mailto
 */
export const urlSegura = u => {
  const s = String(u ?? '').trim();
  return /^(https?|mailto):/i.test(s) ? s : '#';
};
/**
 * Sin acentos y en minúsculas, para buscar.
 * @param {string|null|undefined} s
 * @returns {string}
 */
export const sinAc = s => (s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
/**
 * Número redondeado, con punto de miles: 1.234.568.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export const nf = n => n == null ? '—' : Math.round(n).toLocaleString('es-CL');
/**
 * Número compacto: 1,6M · 13K · 1,5K · 716. En B, desde mil millones: 1,2 mil M.
 * @param {number|null|undefined} n
 * @returns {string}
 */
// Desde mil millones, en B (S40): "2,1 mil M" en vez de "2.085,5M", con un decimal como los millones. En A sigue
// igual. Sin documento (Node, los tests de calculo/) cuenta como A.
const milM = n => (typeof document !== 'undefined' && esB() && n >= 1e9)
  ? (n/1e9).toLocaleString('es-CL',{maximumFractionDigits:1})+' mil M' : null;
export const kf = n => {
  if (n == null) return '—';
  if (milM(n)) return milM(n);
  if (n >= 1e6) return (n/1e6).toLocaleString('es-CL',{maximumFractionDigits:1})+'M';
  if (n >= 1e4) return Math.round(n/1e3).toLocaleString('es-CL')+'K';
  if (n >= 1e3) return (n/1e3).toLocaleString('es-CL',{maximumFractionDigits:1})+'K';
  return Math.round(n).toLocaleString('es-CL');
};
/**
 * Fracción como porcentaje con d decimales: 0,05 → 5,0%.
 * @param {number|null|undefined} n
 * @param {number} [d]
 * @returns {string}
 */
export const pf = (n,d=1) => n == null ? '—' : (n*100).toLocaleString('es-CL',
  {minimumFractionDigits:d, maximumFractionDigits:d})+'%';
/**
 * Fracción como porcentaje entero: 0,456 → 46%.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export const p0 = n => n == null ? '—' : Math.round(n*100)+'%';
/**
 * Pesos con punto de miles; cero o nada es una raya.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export const clp = n => !n ? '—' : '$'+Math.round(n).toLocaleString('es-CL');
/**
 * Pesos compactos: $2,5M · $15K · $999; cero o nada es una raya. En B, desde mil millones: $2,1 mil M.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export const clpk = n => !n ? '—' : milM(n) ? '$'+milM(n) : n >= 1e6 ? '$'+(n/1e6).toLocaleString('es-CL',{maximumFractionDigits:1})+'M'
  : n >= 1e3 ? '$'+Math.round(n/1e3).toLocaleString('es-CL')+'K' : '$'+Math.round(n);
/**
 * Lee un número escrito a la chilena (1.234,5), a la inglesa (1234.5) o con un solo punto de
 * miles (150.000). Un punto seguido de exactamente tres dígitos y sin coma es separador de miles.
 * @param {unknown} s
 * @returns {number} NaN si no hay nada que leer
 */
export const numCL = s => {
  s = String(s ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return parseFloat(s);
};
