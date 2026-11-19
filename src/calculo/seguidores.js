// @ts-check
// S101 · Seguidores en la ficha de B: de dónde y de cuándo es la cifra ("al 17 nov (Apify)", "(export)") y cómo
// cambió en las últimas lecturas de perfiles_metricas ("subió 3 % en 2 meses", con su línea chica). La captura deja en
// cada cuenta `seg_fuente` ('apify' | 'export') y `seg_fecha`; sin eso, la cifra es la del export de siempre.
import { diaTxt } from './captura.js';

/** Las lecturas que dibuja la línea chica. */
export const MAX_LECTURAS = 8;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @typedef {{red: string, seg_fuente?: unknown, seg_fecha?: unknown}} CuentaConOrigen
 * @typedef {{fecha: string, seguidores: number | null}} Lectura
 */

/** "al 17 nov (Apify)", "hoy (Apify)", "(export)". @param {CuentaConOrigen} c @param {string} hoy */
const origenDe = (c, hoy) => {
  const fuente = c.seg_fuente === 'apify' ? 'Apify' : 'export';
  const fecha = typeof c.seg_fecha === 'string' && DIA.test(c.seg_fecha) && (c.seg_fuente === 'apify' || c.seg_fuente === 'export')
    ? c.seg_fecha : null;
  if (!fecha) return `(${fuente})`;
  const d = diaTxt(fecha, hoy);
  return `${d === 'hoy' || d === 'ayer' ? d : `al ${d}`} (${fuente})`;
};

/**
 * De dónde y de cuándo son los seguidores de un creador. Si todas sus cuentas dicen lo mismo, una vez (con
 * `soloSiDifieren`, null: eso ya lo dice la línea de frescura de la ficha, S94); si no, por red ("Instagram al 17 nov
 * (Apify) · TikTok (export)"). null sin cuentas.
 * @param {readonly CuentaConOrigen[]} cuentas
 * @param {{hoy: string, nombres: Readonly<Record<string, string>>, soloSiDifieren?: boolean}} o `hoy`: 'YYYY-MM-DD'
 *   (Chile); `nombres`: de cada red
 * @returns {string | null}
 */
export const origenSeguidores = (cuentas, { hoy, nombres, soloSiDifieren = false }) => {
  if (!cuentas.length) return null;
  const textos = cuentas.map(c => origenDe(c, hoy));
  if (textos.every(t => t === textos[0])) return soloSiDifieren ? null : textos[0];
  return cuentas.map((c, i) => `${nombres[c.red] || c.red} ${textos[i]}`).join(' · ');
};

/**
 * La lectura de Apify más nueva de las cuentas de un creador ('YYYY-MM-DD'), o null: es la fecha "captura" de la línea
 * de frescura de la ficha (frescuraPerfil, S94).
 * @param {readonly CuentaConOrigen[]} cuentas
 * @returns {string | null}
 */
export const fechaApify = cuentas => cuentas.reduce((/** @type {string | null} */ max, c) =>
  (c.seg_fuente === 'apify' && typeof c.seg_fecha === 'string' && DIA.test(c.seg_fecha) && (!max || c.seg_fecha > max)
    ? c.seg_fecha : max), null);

/** Días entre dos 'YYYY-MM-DD'. @param {string} a @param {string} b */
const dias = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
/** "10 días", "3 semanas", "2 meses". @param {number} n */
const lapso = n => {
  const plural = (/** @type {number} */ k, /** @type {string} */ uno, /** @type {string} */ varios) => `${k} ${k === 1 ? uno : varios}`;
  if (n < 14 && n % 7 !== 0) return plural(n, 'día', 'días');
  if (n < 28) return plural(Math.round(n / 7), 'semana', 'semanas');
  return plural(Math.max(1, Math.round(n / 30.4)), 'mes', 'meses');
};

/**
 * Cómo cambiaron los seguidores de una cuenta: las últimas MAX_LECTURAS lecturas (de la más vieja a la más nueva, una
 * por día) y el texto ("subió 3 % en 2 meses", "bajó 1,5 % en 3 semanas", "se mantuvo en 10 días"). null con menos de
 * dos lecturas con cifra.
 * @param {readonly Lectura[]} lecturas en cualquier orden
 * @returns {{puntos: Lectura[], texto: string} | null}
 */
export const tendenciaSeguidores = lecturas => {
  /** @type {Map<string, Lectura>} */
  const porDia = new Map();
  for (const x of lecturas) {
    if (!x || typeof x.fecha !== 'string' || !DIA.test(x.fecha)) continue;
    if (typeof x.seguidores !== 'number' || !Number.isFinite(x.seguidores) || porDia.has(x.fecha)) continue;
    porDia.set(x.fecha, { fecha: x.fecha, seguidores: x.seguidores });
  }
  const puntos = [...porDia.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).slice(-MAX_LECTURAS);
  if (puntos.length < 2) return null;
  const a = /** @type {number} */ (puntos[0].seguidores), b = /** @type {number} */ (puntos[puntos.length - 1].seguidores);
  const en = `en ${lapso(dias(puntos[0].fecha, puntos[puntos.length - 1].fecha))}`;
  if (a === 0) return { puntos, texto: b > 0 ? `subió ${en}` : `se mantuvo ${en}` };
  const pct = ((b - a) / a) * 100;
  if (Math.abs(pct) < 0.5) return { puntos, texto: `se mantuvo ${en}` };
  const p = Math.abs(pct).toLocaleString('es-CL', { maximumFractionDigits: 1 });
  return { puntos, texto: `${pct > 0 ? 'subió' : 'bajó'} ${p} % ${en}` };
};

/** Un número con hasta un decimal, sin ".0". @param {number} x */
const corto = x => String(Math.round(x * 10) / 10);

/**
 * Los puntos de una línea chica (el `points` de un `<polyline>`): de izquierda a derecha, el valor más alto arriba,
 * con 1 de margen para que el trazo no se corte. Todo igual: al medio.
 * @param {readonly number[]} valores @param {{ancho: number, alto: number}} caja
 * @returns {string}
 */
export const trazoLinea = (valores, { ancho, alto }) => {
  const max = Math.max(...valores), min = Math.min(...valores);
  const paso = valores.length > 1 ? (ancho - 2) / (valores.length - 1) : 0;
  return valores.map((v, i) => {
    const y = max === min ? alto / 2 : 1 + ((max - v) / (max - min)) * (alto - 2);
    return `${corto(1 + i * paso)},${corto(y)}`;
  }).join(' ');
};
