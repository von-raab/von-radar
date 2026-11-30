// Formato y escape de lo que se pinta: texto seguro para HTML, links seguros y números a la
// chilena (punto de miles, coma decimal).
import { esc } from './escape.js';
import { erImposible, erParaCliente, porQueErImposible, ER_A_REVISAR } from '../calculo/engagement.js';

// esc vive en ui/escape.js (sin imports, para que lo usen también las páginas públicas); acá se reexporta.
export { esc };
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
// Nada o algo que no es número (NaN) es una raya: nunca se pinta "NaN" (S67). Para tsc, si no es nada es un número.
/** @param {number|null|undefined} n @returns {n is null | undefined} */
const nada = n => n == null || Number.isNaN(Number(n));
/**
 * Número redondeado, con punto de miles: 1.234.568.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export const nf = n => nada(n) ? '—' : Math.round(n).toLocaleString('es-CL');
// Desde mil millones (S40): "2,1 mil M" en vez de "2.085,5M", con un decimal como los millones.
// S67: se redondea antes de elegir la unidad. 999.950 redondeado a miles da 1.000K: eso ya es "1M" (y 999,6 es "1K").
/** @param {number} x */
const un1 = x => x.toLocaleString('es-CL', {maximumFractionDigits:1});
/**
 * Número compacto: 1,6M · 13K · 1,5K · 716. Desde mil millones: 1,2 mil M.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export const kf = n => {
  if (nada(n)) return '—';
  if (n < 1e3 && Math.round(n) < 1e3) return Math.round(n).toLocaleString('es-CL');
  if (n < 1e4 && Math.round(n/100) < 100) return un1(Math.round(n/100)/10)+'K';
  if (n < 1e6 && Math.round(n/1e3) < 1e3) return Math.round(n/1e3).toLocaleString('es-CL')+'K';
  const m = Math.round(n/1e5)/10;                // millones con un decimal
  if (m >= 1e3) return un1(Math.round(n/1e8)/10)+' mil M';
  return un1(m)+'M';
};
/**
 * Fracción como porcentaje con d decimales: 0,05 → 5,0%.
 * @param {number|null|undefined} n
 * @param {number} [d]
 * @returns {string}
 */
export const pf = (n,d=1) => nada(n) ? '—' : (n*100).toLocaleString('es-CL',
  {minimumFractionDigits:d, maximumFractionDigits:d})+'%';
/**
 * El engagement de una persona o una cuenta dentro del Radar, en HTML: como pf y, si es imposible (100 % o más,
 * mejoras er-imposible-a-revisar), "a revisar" con el porqué en el title. Lo que ve el cliente va con erParaCliente
 * (calculo/engagement.js): «—», sin marca.
 * @param {number|null|undefined} n
 * @param {number} [d]
 * @returns {string}
 */
export const erHtml = (n, d = 1) => erImposible(n)
  ? `<span class="er-revisar" title="${esc(porQueErImposible(pf(n, d)))}">${ER_A_REVISAR}</span>` : pf(n, d);
/**
 * El engagement en una línea de datos ("12K seg · 3,5% ER"). Si es imposible, la sigla va antes: "ER a revisar"
 * (pulido v5: "a revisar ER" se leía al revés).
 * @param {number|null|undefined} n
 * @param {number} [d]
 */
export const erEnLinea = (n, d = 1) => erImposible(n) ? `ER ${erHtml(n, d)}` : `${erHtml(n, d)} ER`;
/**
 * El engagement en lo que sale del Radar como texto (copiar una ficha, un informe o un brief; imprimir la propuesta),
 * que puede terminar en manos del cliente: como pf y, si es imposible, «—» sin marca (erParaCliente).
 * @param {number|null|undefined} n
 * @param {number} [d]
 * @returns {string}
 */
export const erCopia = (n, d = 1) => pf(erParaCliente(n), d);
/**
 * Fracción como porcentaje entero: 0,456 → 46%.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export const p0 = n => nada(n) ? '—' : Math.round(n*100)+'%';
/**
 * Pesos con punto de miles; cero o nada es una raya.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export const clp = n => !n || nada(n) ? '—' : '$'+Math.round(n).toLocaleString('es-CL');
/**
 * Pesos compactos, con el mismo criterio que kf: $2,5M · $15K · $1,5K · $999; cero o nada es una raya. En B, desde mil millones: $2,1 mil M.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export const clpk = n => !n || nada(n) ? '—' : '$'+kf(n);
/**
 * Lee un número escrito a la chilena (1.234,5), a la inglesa (1234.5) o con un solo punto de
 * miles (150.000). Un punto seguido de exactamente tres dígitos y sin coma es separador de miles,
 * salvo en un campo de fracción o porcentaje (`decimal`, S67): ahí "0.230" es 0,23 y no 230.
 * @param {unknown} s
 * @param {{decimal?: boolean}} [o] decimal: un único punto (sin coma) es la coma decimal
 * @returns {number} NaN si no hay nada que leer
 */
export const numCL = (s, { decimal = false } = {}) => {
  let t = String(s ?? '').trim().replace(/\s/g, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (decimal && /^-?\d*\.\d+$/.test(t)) return parseFloat(t);
  else if ((t.match(/\./g) || []).length > 1 || /^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return parseFloat(t);
};

/**
 * Los tipos de campo numérico (revisión 2026-11-16, #6). Cada campo dice el suyo en `data-num`:
 * `monto` (pesos) y `cantidad` (seguidores) llevan punto de miles, "50.000" es cincuenta mil; `fraccion` (un
 * porcentaje o una fracción, S67) lleva punto decimal, "0.230" es 0,23.
 */
export const TIPOS_NUM = /** @type {const} */ (['monto', 'cantidad', 'fraccion']);
const MILES_COMA = /^-?\d{1,3}(,\d{3}){2,}$/, MILES_COMA_DUDA = /^-?\d{1,3},\d{3}$/;
/**
 * Lo escrito en un campo numérico, leído según su tipo (TIPOS_NUM). Un monto puede traer "$" adelante y una fracción
 * "%" al final; fuera de eso, solo dígitos, puntos, comas, espacios y el signo. NaN si está vacío o no se entiende
 * ("50.000abc" no es 50: el campo avisa en vez de adivinar).
 * @param {unknown} texto
 * @param {string | undefined} tipo
 * @returns {number}
 */
export const leerNumero = (texto, tipo) => {
  let t = String(texto ?? '').replace(/\s/g, '');
  if (tipo === 'monto') t = t.replace(/^\$/, '');
  if (tipo === 'fraccion') t = t.replace(/%$/, '');
  if (tipo === 'monto' || tipo === 'cantidad') {
    // la coma de miles a la inglesa: con dos grupos o más no hay duda ("3,000,000"); con uno solo ("150,000") podría
    // ser 150 con decimales, y el campo pregunta (avisoNumero) en vez de adivinar. numCL no cambia (S67).
    if (MILES_COMA.test(t)) return parseFloat(t.replace(/,/g, ''));
    if (MILES_COMA_DUDA.test(t)) return NaN;
  }
  return /^-?[\d.,]*\d[\d.,]*$/.test(t) ? numCL(t, { decimal: tipo === 'fraccion' }) : NaN;
};
const EJEMPLO_NUM = /** @type {Record<string, string>} */ ({ monto: '50.000', cantidad: '10.000', fraccion: '0,5' });
/**
 * Lo que dice un campo numérico cuando lo escrito no sirve (#6, como los avisos de Ajustes de S67); null si está vacío o
 * es un número de 0 o más.
 * @param {unknown} texto
 * @param {string | undefined} tipo
 * @returns {string | null}
 */
export const avisoNumero = (texto, tipo) => {
  if (!String(texto ?? '').trim()) return null;
  const t = String(texto).replace(/\s/g, '').replace(/^\$/, '');
  if ((tipo === 'monto' || tipo === 'cantidad') && MILES_COMA_DUDA.test(t))
    return `¿Son miles? Escríbelos con punto: ${t.replace(',', '.')}.`;
  const v = leerNumero(texto, tipo);
  if (Number.isNaN(v)) return `No es un número: escríbelo como ${EJEMPLO_NUM[tipo || ''] || EJEMPLO_NUM.monto}.`;
  return v < 0 ? 'Tiene que ser 0 o más.' : null;
};

// Fechas y listas que se pintan igual en varias vistas (antes copiadas en cada una). Las que tienen otro formato a
// propósito (con año, con día de la semana…) siguen en su vista.
/**
 * Una fecha AAAA-MM-DD como "2 de noviembre" (al mediodía local, lejos de los cambios de hora).
 * @param {string} iso
 * @returns {string}
 */
export const fechaTxt = iso => new Date(iso + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });
/**
 * Un momento (timestamptz) como "5 nov, 03:30 p. m.": día, mes corto y hora.
 * @param {string} iso
 * @returns {string}
 */
export const fechaHora = iso => new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/**
 * "a", "a y b", "a, b y c" (una lista vacía da '').
 * @param {string[]} l
 * @returns {string}
 */
export const listaY = l => l.length < 2 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];

/**
 * La tarjeta de una cifra (Despacho, Auditoría, Eficiencia y Scouting): la cifra va tal cual (puede traer HTML), el
 * rótulo y la bajada (si hay) escapados; `i` escalona su entrada.
 * @param {string} v @param {string} l @param {string} s2 @param {number} i
 */
export const kpi = (v, l, s2, i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`;
