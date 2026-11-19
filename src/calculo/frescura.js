// De qué fecha son los datos (S94, solo en B): la queja de "datos viejos sin explicación". Lógica pura: la vista le
// pasa las fechas que tiene (la última carga del export, lo registrado a mano, lo que trajo la captura de Apify) y la
// fecha de hoy de Chile; acá se arma el texto. Con más de DIAS_VIEJO días, el dato queda "viejo" (la vista lo pinta en
// ámbar, y el texto lo dice primero: no solo el color).
import { diasEntre } from './alertas.js';
import { diaDeChile } from './midia.js';
import { diaCorto } from './cruce.js';

/** Desde cuántos días un dato es viejo. */
export const DIAS_VIEJO = 30;

/** El día (AAAA-MM-DD) de una fecha o de un instante (este, en la hora de Chile). @param {unknown} s */
const diaDe = s => (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(s) ? null : s.length > 10 ? diaDeChile(s) : s);
/** La más nueva de varias fechas, o null. @param {unknown[]} lista */
const masNueva = lista => lista.map(diaDe).filter(/** @returns {d is string} */ d => !!d).sort().pop() ?? null;
/** "hoy", "ayer", "hace 5 días". @param {number} d */
const haceTxt = d => (d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`);
/** Cuántos días tiene una fecha y si ya es vieja. @param {string} fecha @param {string} hoy */
const edad = (fecha, hoy) => { const dias = Math.max(0, diasEntre(fecha, hoy)); return { dias, viejo: dias > DIAS_VIEJO }; };

/**
 * La línea de debajo de las cifras de una campaña: "Cifras del export al 12 nov · a mano el 15 nov · Apify hoy", con
 * las fuentes que aplican. Si la más nueva tiene más de 30 días, queda vieja y dice hace cuánto.
 * @param {{export?: unknown, mano?: unknown, captura?: unknown, hoy: string}} fechas
 * @returns {{texto: string, viejo: boolean} | null}
 */
export const lineaCifras = ({ export: exp = null, mano = null, captura = null, hoy }) => {
  const e = diaDe(exp), m = diaDe(mano), c = diaDe(captura);
  const cuando = d => { const n = diasEntre(d, hoy); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : null; };
  const partes = [
    e ? `del export al ${diaCorto(e)}` : '',
    m ? `a mano ${cuando(m) ?? `el ${diaCorto(m)}`}` : '',
    c ? `Apify ${cuando(c) ?? `el ${diaCorto(c)}`}` : '',
  ].filter(Boolean);
  if (!partes.length) return null;
  const { dias, viejo } = edad(/** @type {string} */ (masNueva([e, m, c])), hoy);
  return { texto: `Cifras ${partes.join(' · ')}${viejo ? ` (${haceTxt(dias)})` : ''}`, viejo };
};

/**
 * La fecha de los seguidores y el ER de un creador: "Seguidores y ER al 2 nov (export)" (o Apify, si la captura de
 * perfiles es más nueva). Viejo con más de 30 días.
 * @param {{export?: unknown, captura?: unknown, hoy: string}} fechas
 * @returns {{texto: string, viejo: boolean} | null}
 */
export const frescuraPerfil = ({ export: exp = null, captura = null, hoy }) => {
  const e = diaDe(exp), c = diaDe(captura);
  const usa = c && (!e || c >= e) ? { fecha: c, fuente: 'Apify' } : e ? { fecha: e, fuente: 'export' } : null;
  if (!usa) return null;
  const { dias, viejo } = edad(usa.fecha, hoy);
  return { texto: `Seguidores y ER al ${diaCorto(usa.fecha)} (${usa.fuente}${viejo ? `, ${haceTxt(dias)}` : ''})`, viejo };
};

/**
 * La fecha del último export: la carga más nueva de las campañas que trajo el importador (en la base, origen 'import';
 * en memoria, 'base': estado.js, todasCampanas). Las creadas en el Radar ('radar') llevan como carga el día en que se
 * crearon: esas no cuentan.
 * @param {readonly {origen?: string | null, carga?: string | null}[]} campanas
 * @returns {string | null}
 */
export const fechaExport = campanas => masNueva(campanas.filter(c => c && c.origen !== 'radar').map(c => c.carga ?? null));
