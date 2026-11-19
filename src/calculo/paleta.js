// Lo puro del buscador global ⌘K de B (S41): el índice que se arma una vez y la búsqueda que corre en
// cada tecla. Sin DOM: la normalización (sinAc de ui/formato.js) llega por parámetro, y la @ del comienzo
// la quita normU0, el mismo de la fusión de personas.
//
// Para contestar en menos de 50 ms con 6.500 creadores, cada entrada trae ya normalizado el texto donde se
// busca (`k`) y el título (`t`): en cada tecla solo se normaliza la consulta y se hace un `includes` por
// palabra. Cada grupo muestra hasta su tope (TOPES), y `total` dice cuántas calzaron.
import { normU0 } from './personas.js';
import { estaArchivada } from './campanas.js';

/** @typedef {'creador' | 'campana' | 'propuesta' | 'vista'} TipoPaleta */
/**
 * @typedef {object} EntradaPaleta
 * @property {TipoPaleta} tipo
 * @property {string | number} id el id de la persona, la campaña, la propuesta o la vista
 * @property {string} titulo lo que se lee primero (el usuario del creador, con arroba)
 * @property {string} sub la línea de abajo (el nombre, el cliente…)
 * @property {string} k el texto normalizado donde se busca
 * @property {string} t el título normalizado, sin la arroba
 * @property {number} peso para desempatar: más es antes (seguidores, fecha)
 * @property {string} [atajo] S90: el id de su atajo en calculo/atajos.js (una vista o acción), para mostrarlo a la derecha
 */
/** @typedef {{tipo: TipoPaleta, titulo: string, items: EntradaPaleta[], total: number}} GrupoPaleta */
/** @typedef {(s: string) => string} Normalizar quita tildes y pasa a minúsculas (sinAc) */

/** Los grupos, en el orden en que se muestran. */
export const GRUPOS = /** @type {const} */ ([
  ['creador', 'Creadores'], ['campana', 'Campañas'], ['propuesta', 'Propuestas'], ['vista', 'Vistas y acciones'],
]);
/** Cuántos resultados muestra cada grupo como máximo. */
export const TOPES = Object.freeze({ creador: 6, campana: 5, propuesta: 5, vista: 6 });

/**
 * Las palabras de la consulta: sin tildes, en minúsculas y sin la @ del comienzo.
 * @param {string} q
 * @param {Normalizar} norm
 * @returns {string[]}
 */
export const palabrasDe = (q, norm) => norm(q || '').trim().split(/\s+/).map(normU0).filter(Boolean);

/** @param {string | null | undefined} s */
const fecha = s => (s && Date.parse(s)) || 0;
/**
 * @param {TipoPaleta} tipo @param {string | number} id @param {string} titulo @param {string} sub
 * @param {string} texto @param {number} peso @param {Normalizar} norm
 * @returns {EntradaPaleta}
 */
const entrada = (tipo, id, titulo, sub, texto, peso, norm) =>
  ({ tipo, id, titulo, sub, k: norm(texto), t: normU0(norm(titulo)), peso });

/**
 * El índice de la paleta: una entrada por creador, campaña (solo las de tipo `campana`: los pools de
 * scouting no tienen vista), propuesta y vista o acción. Se arma una vez y se reusa en cada tecla.
 * @param {{
 *   creadores?: {id: string, u?: string, nom?: string, seg?: number | null, cuentas?: {u?: string}[]}[],
 *   campanas?: {id: string, nombre?: string, cliente?: string | null, desde?: string | null, tipo?: string}[],
 *   propuestas?: {id: string | number, nombre?: string | null, brief?: {cli?: string, camp?: string} | null, updated_at?: string | null}[],
 *   vistas?: {id: string, titulo: string, sub?: string, claves?: string, atajo?: string}[],
 * }} fuentes
 * @param {Normalizar} norm
 * @returns {EntradaPaleta[]}
 */
export const indicePaleta = ({ creadores = [], campanas = [], propuestas = [], vistas = [] }, norm) => {
  const ix = [];
  for (const p of creadores) {
    // el usuario se muestra como viene (sin la @ repetida); el nombre va debajo si no es el mismo usuario
    const u = String(p.u ?? '').trim().replace(/^@+/, ''), nom = p.nom || '';
    const sub = u && normU0(norm(nom)) !== normU0(norm(u)) ? nom : '';
    ix.push(entrada('creador', p.id, u ? '@' + u : nom, sub,
      [u, nom, ...(p.cuentas || []).map(c => normU0(c.u))].join(' '), p.seg || 0, norm));
  }
  for (const c of campanas) {
    if (c.tipo !== 'campana' || estaArchivada(c)) continue;   // S68: las archivadas no se buscan
    ix.push(entrada('campana', c.id, c.nombre || 'Sin nombre', c.cliente || '',
      [c.nombre, c.cliente].join(' '), fecha(c.desde), norm));
  }
  for (const x of propuestas) {
    const b = x.brief || {};
    ix.push(entrada('propuesta', x.id, x.nombre || b.cli || 'Sin nombre', b.camp || '',
      [x.nombre, b.cli, b.camp].join(' '), fecha(x.updated_at), norm));
  }
  for (const v of vistas) {
    const e = entrada('vista', v.id, v.titulo, v.sub || '', [v.titulo, v.sub, v.claves].join(' '), 0, norm);
    ix.push(v.atajo ? { ...e, atajo: v.atajo } : e);
  }
  return ix;
};

// 0: el título empieza con la primera palabra; 1: alguna palabra del texto empieza con ella; 2: solo la contiene.
/** @param {EntradaPaleta} e @param {string} w */
const puntaje = (e, w) => e.t.startsWith(w) ? 0 : (e.k.startsWith(w) || e.k.includes(' ' + w)) ? 1 : 2;

/**
 * Busca en el índice: todas las palabras tienen que estar. En cada grupo van primero las que empiezan
 * igual y después las de más peso, hasta su tope. Sin texto, solo las vistas y acciones (todas).
 * @param {EntradaPaleta[]} indice
 * @param {string} q
 * @param {Normalizar} norm
 * @param {Readonly<Record<TipoPaleta, number>>} [topes]
 * @returns {GrupoPaleta[]} los grupos con algo, en el orden de GRUPOS
 */
export const buscarPaleta = (indice, q, norm, topes = TOPES) => {
  const ws = palabrasDe(q, norm);
  if (!ws.length) {
    const vistas = indice.filter(e => e.tipo === 'vista');
    return vistas.length ? [{ tipo: 'vista', titulo: GRUPOS[3][1], items: vistas, total: vistas.length }] : [];
  }
  /** @type {Record<string, {e: EntradaPaleta, s: number}[]>} */
  const por = { creador: [], campana: [], propuesta: [], vista: [] };
  for (const e of indice) {
    let ok = true;
    for (const w of ws) if (!e.k.includes(w)) { ok = false; break; }
    if (ok) por[e.tipo].push({ e, s: puntaje(e, ws[0]) });
  }
  return GRUPOS.flatMap(([tipo, titulo]) => {
    const l = por[tipo];
    if (!l.length) return [];
    l.sort((a, b) => a.s - b.s || b.e.peso - a.e.peso);
    return [{ tipo, titulo, items: l.slice(0, topes[tipo]).map(x => x.e), total: l.length }];
  });
};

/**
 * Dónde está la primera palabra dentro de `texto` (el original, con sus tildes), para marcarla.
 * Si normalizar cambia el largo del texto no se puede ubicar y no se marca nada.
 * @param {string} texto
 * @param {string[]} palabras
 * @param {Normalizar} norm
 * @returns {[number, number] | null}
 */
export const resaltar = (texto, palabras, norm) => {
  const w = palabras[0];
  if (!w || !texto) return null;
  const n = norm(texto);
  if (n.length !== texto.length) return null;
  const i = n.indexOf(w);
  return i < 0 ? null : [i, i + w.length];
};
