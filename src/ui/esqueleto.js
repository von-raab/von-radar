// Los esqueletos de carga y los errores dentro del bloque (S44, solo en B). Mientras un panel espera lo que lee
// aparte de la carga inicial (las tareas a mano, Eficiencia, Auditoría, los filtros guardados), se pinta su
// diseño final con barras grises planas del tamaño real de cada valor: los títulos y las cabeceras van al tiro,
// las filas guardan su alto y nada se corre cuando llega el dato. Sin brillo ni degradados (b/base.css). Si la
// lectura falla, el bloque dice qué falló, cuándo fue la última lectura buena y "Reintentar".
// Quien pinta decide con esB(): en A se queda con sus textos de siempre.
import { esc } from './formato.js';
import { fraseError, horaCorta } from '../calculo/avisos.js';

/** Las últimas lecturas buenas por bloque ('ef-uso', 'aud', …), para decirlas en el error. */
const BIEN = new Map();
/** Anota que el bloque se leyó bien ahora. @param {string} clave */
export const marcarBien = clave => { BIEN.set(clave, new Date()); };
/** "10:42", o null si el bloque nunca se leyó bien en esta sesión. @param {string} clave */
export const ultimaBien = clave => horaCorta(BIEN.get(clave) || null);

/**
 * Una barra gris del tamaño del dato que reemplaza.
 * @param {string | number} ancho '60%' o px
 * @param {number} [alto] px
 */
export const barra = (ancho, alto = 12) =>
  `<span class="esq" style="width:${typeof ancho === 'number' ? ancho + 'px' : ancho};height:${alto}px" aria-hidden="true"></span>`;

/**
 * El envoltorio de un bloque que carga: aria-busy y, para los lectores de pantalla, qué se está leyendo.
 * @param {string} que "Leyendo la actividad…"
 * @param {string} html las barras
 * @param {string} [clase]
 */
export const esqueleto = (que, html, clase = '') =>
  `<div class="esqueleto${clase ? ' ' + clase : ''}" data-esqueleto aria-busy="true">${que ? `<span class="esq-sr">${esc(que)}</span>` : ''}${html}</div>`;

const ANCHOS = ['72%', '48%', '64%', '40%', '56%', '68%'];

/**
 * Una tabla con sus cabeceras de verdad y filas de barras (cada fila con el alto de las de verdad).
 * @param {{que: string, cabeza: string[], filas?: number, clase?: string, num?: number[]}} o
 *   `num`: las columnas numéricas (alineadas a la derecha, barras cortas)
 */
export const esqTabla = ({ que, cabeza, filas = 5, clase = 'lst', num = [] }) => esqueleto(que,
  `<table class="${clase} esq-tabla"><thead><tr>${cabeza.map((h, i) => `<th${num.includes(i) ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${Array.from({ length: filas }, (_, f) => `<tr>${cabeza.map((_, i) =>
      `<td${num.includes(i) ? ' class="num"' : ''}>${barra(num.includes(i) ? 36 : ANCHOS[(f + i) % ANCHOS.length], 12)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);

/**
 * Cifras con su etiqueta de verdad y una barra en el lugar del número.
 * @param {{que: string, etiquetas: string[], clase?: string, celda?: string, alto?: number}} o
 */
export const esqCifras = ({ que, etiquetas, clase = 'cifras3', celda = 'cf', alto = 22 }) => esqueleto(que,
  `<div class="${clase}">${etiquetas.map((l, i) => `<div class="${celda}"><b>${barra([56, 44, 64, 40][i % 4], alto)}</b><span>${esc(l)}</span></div>`).join('')}</div>`);

/**
 * Líneas de texto (una lista corta, una nota).
 * @param {{que: string, lineas?: number, alto?: number, clase?: string}} o
 */
export const esqLineas = ({ que, lineas = 3, alto = 14, clase = '' }) => esqueleto(que,
  Array.from({ length: lineas }, (_, i) => `<div class="esq-linea">${barra(ANCHOS[i % ANCHOS.length], alto)}</div>`).join(''), clase);

/**
 * El error dentro del bloque: una frase y "Reintentar".
 * @param {{que: string, clave: string, accion: string, clase?: string}} o
 *   `que`: "las campañas"; `clave`: la de marcarBien; `accion`: el data-accion del botón
 */
export const errorBloque = ({ que, clave, accion, clase = '' }) =>
  `<p class="bloque-error${clase ? ' ' + clase : ''}" role="alert"><span>${esc(fraseError(que, ultimaBien(clave)))}</span>
    <button type="button" class="lnk" data-accion="${esc(accion)}">Reintentar</button></p>`;
