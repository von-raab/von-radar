// Los filtros guardados de Creadores (S42, solo en B): qué se guarda de los filtros de la búsqueda (`F` de
// estado.js), cómo se vuelve a poner lo guardado y las reglas del nombre. Lógica pura: recibe F por parámetro.
//
// Lo guardado es un objeto chico y estable, el que va a `filtros_guardados.filtros`:
//   {q, red[], tramo[], comuna, nicho, orden, segDesde, segHasta}
// con solo lo que filtra (sin filtros = {}). Los flags de A no se guardan: B no los muestra.
import { rangoDeTramos } from './personas.js';

/** Los órdenes del selector de Creadores (`#orden`), con cómo se dicen en el resumen. */
export const ORDENES = { seg: 'por seguidores', er: 'por engagement', emv: 'por EMV', muj: 'por audiencia femenina',
  u: 'por usuario' };
const ORDEN_DEF = 'seg';
export const NOMBRE_MAX = 80;

/**
 * @typedef {{q: string, red: Set<string>, tramo: Set<string>, flag: Set<string>, orden: string,
 *   comunaSel: string, nichoSel: string, segDesde: number | null, segHasta: number | null}} Filtros
 * @typedef {{q: string, red: string[], tramo: string[], comuna: string, nicho: string, orden: string,
 *   segDesde: number | null, segHasta: number | null}} Guardados
 * @typedef {{redes?: Iterable<string>, tramos?: Iterable<string>, comunas?: Iterable<string>,
 *   nichos?: Iterable<string>}} Opciones lo que existe hoy; lo guardado que ya no existe se deja fuera
 */

const texto = (/** @type {unknown} */ v) => typeof v === 'string' ? v.trim() : '';
const tope = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
const lista = (/** @type {unknown} */ v) => Array.isArray(v)
  ? [...new Set(v.filter(x => typeof x === 'string' && x))].sort() : [];

/**
 * Lo que se guarda de F: solo lo que filtra, con las etiquetas ordenadas (así dos iguales se ven iguales).
 * @param {Filtros} F
 * @returns {Partial<Guardados>}
 */
export const serializarFiltros = F => {
  const g = leerFiltros({ q: F.q, red: [...F.red], tramo: [...F.tramo], comuna: F.comunaSel, nicho: F.nichoSel,
    orden: F.orden, segDesde: F.segDesde, segHasta: F.segHasta });
  /** @type {Partial<Guardados>} */
  const s = {};
  if (g.q) s.q = g.q;
  if (g.red.length) s.red = g.red;
  if (g.tramo.length) s.tramo = g.tramo;
  if (g.comuna) s.comuna = g.comuna;
  if (g.nicho) s.nicho = g.nicho;
  if (g.orden !== ORDEN_DEF) s.orden = g.orden;
  if (g.segDesde != null) s.segDesde = g.segDesde;
  if (g.segHasta != null) s.segHasta = g.segHasta;
  return s;
};

/**
 * Lee lo guardado (que viene de la base: puede traer cualquier cosa) y lo deja completo y sano.
 * @param {unknown} obj
 * @param {Opciones} [op]
 * @returns {Guardados}
 */
export const leerFiltros = (obj, op = {}) => {
  const o = /** @type {Record<string, unknown>} */ (obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {});
  const dentro = (/** @type {Iterable<string> | undefined} */ hay) => {
    const s = hay ? new Set(hay) : null;
    return (/** @type {string} */ v) => !s || s.has(v);
  };
  const orden = typeof o.orden === 'string' && Object.hasOwn(ORDENES, o.orden) ? o.orden : ORDEN_DEF;
  const comuna = texto(o.comuna), nicho = texto(o.nicho);
  return {
    q: texto(o.q),
    red: lista(o.red).filter(dentro(op.redes)),
    tramo: lista(o.tramo).filter(dentro(op.tramos)),
    comuna: comuna && dentro(op.comunas)(comuna) ? comuna : '',
    nicho: nicho && dentro(op.nichos)(nicho) ? nicho : '',
    orden,
    segDesde: tope(o.segDesde),
    segHasta: tope(o.segHasta),
  };
};

/**
 * Pone en F lo guardado y deja en blanco lo demás (también los flags de A). Cambia F por dentro: los Set
 * son los mismos que ya tienen los otros módulos.
 * @param {Filtros} F
 * @param {unknown} guardados
 * @param {Opciones} [op]
 */
export const aplicarFiltros = (F, guardados, op) => {
  const g = leerFiltros(guardados, op);
  F.q = g.q;
  F.red.clear(); g.red.forEach(v => F.red.add(v));
  F.tramo.clear(); g.tramo.forEach(v => F.tramo.add(v));
  F.flag.clear();
  F.comunaSel = g.comuna;
  F.nichoSel = g.nicho;
  F.orden = g.orden;
  F.segDesde = g.segDesde;
  F.segHasta = g.segHasta;
  return F;
};

/**
 * Lo guardado con la categoría como rango de seguidores (2026-11-17: en B ya no hay etiquetas de tramo; la categoría son
 * los atajos del rango). Un filtro guardado con tramos pasa a su rango, salvo que ya trajera un rango: ese manda.
 * @param {unknown} guardados
 * @param {Opciones} [op]
 * @returns {Guardados}
 */
export const categoriaComoRango = (guardados, op) => {
  const g = leerFiltros(guardados, op);
  if (!g.tramo.length) return g;
  const r = g.segDesde == null && g.segHasta == null ? rangoDeTramos(g.tramo) : null;
  return { ...g, tramo: [], ...(r ? { segDesde: r.desde, segHasta: r.hasta } : {}) };
};

/** Si F tiene algo que valga la pena guardar (el orden solo ya cuenta). @param {Filtros} F */
export const hayFiltros = F => Object.keys(serializarFiltros(F)).length > 0;

/** Si F es justo lo guardado. @param {Filtros} F @param {unknown} guardados */
export const mismosFiltros = (F, guardados) => {
  const g = leerFiltros(guardados);
  const a = serializarFiltros(F);
  const b = serializarFiltros({ q: g.q, red: new Set(g.red), tramo: new Set(g.tramo), flag: new Set(),
    comunaSel: g.comuna, nichoSel: g.nicho, orden: g.orden, segDesde: g.segDesde, segHasta: g.segHasta });
  return JSON.stringify(a) === JSON.stringify(b);
};

/* ---------- el nombre ---------- */

/** El nombre sin espacios de más, hasta 80 letras. @param {unknown} s */
export const normalizarNombre = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NOMBRE_MAX);
const clave = (/** @type {string} */ s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Si el nombre sirve: no vacío y distinto de los otros filtros de la persona (sin mirar mayúsculas ni
 * acentos). `idPropio` es el del filtro que se está renombrando: su propio nombre no cuenta como repetido.
 * @param {unknown} nombre
 * @param {{id: any, nombre: string}[]} existentes
 * @param {any} [idPropio]
 * @returns {{ok: true, nombre: string} | {ok: false, error: string}}
 */
export const validarNombre = (nombre, existentes, idPropio) => {
  const n = normalizarNombre(nombre);
  if (!n) return { ok: false, error: 'Ponle un nombre.' };
  const k = clave(n);
  const otro = existentes.find(f => f.id !== idPropio && clave(normalizarNombre(f.nombre)) === k);
  if (otro) return { ok: false, error: `Ya tienes un filtro llamado "${otro.nombre}".` };
  return { ok: true, nombre: n };
};

/* ---------- lo que se muestra ---------- */

const miles = (/** @type {number} */ n) => n.toLocaleString('es-CL');

/**
 * Lo que filtra, en una línea ("TikTok · Micro-influencer · Providencia · 10.000–100.000 seguidores").
 * `et` trae cómo se dice cada red y cada tramo (RED y TRAMO_LBL).
 * @param {unknown} guardados
 * @param {{red?: Record<string, string>, tramo?: Record<string, string>}} [et]
 */
export const resumenFiltros = (guardados, et = {}) => {
  const g = leerFiltros(guardados);
  // las redes en el orden en que se guardaron no importan: van en el orden de `et.red` (el de la barra)
  const enOrden = (/** @type {string[]} */ vs, /** @type {Record<string, string> | undefined} */ m) => m
    ? [...vs].sort((a, b) => Object.keys(m).indexOf(a) - Object.keys(m).indexOf(b)).map(v => m[v] || v) : vs;
  const p = [];
  if (g.q) p.push(`“${g.q}”`);
  if (g.red.length) p.push(enOrden(g.red, et.red).join(', '));
  if (g.tramo.length) p.push(enOrden(g.tramo, et.tramo).join(', '));
  if (g.comuna) p.push(g.comuna);
  if (g.nicho) p.push(g.nicho);
  if (g.segDesde != null && g.segHasta != null) p.push(`${miles(g.segDesde)}–${miles(g.segHasta)} seguidores`);
  else if (g.segDesde != null) p.push(`desde ${miles(g.segDesde)} seguidores`);
  else if (g.segHasta != null) p.push(`hasta ${miles(g.segHasta)} seguidores`);
  if (g.orden !== ORDEN_DEF) p.push(ORDENES[/** @type {keyof typeof ORDENES} */ (g.orden)]);
  return p.length ? p.join(' · ') : 'Toda la cartera';
};

/**
 * Los filtros por nombre, como en un diccionario (sin cambiar la lista que recibe).
 * @template {{nombre: string}} T
 * @param {T[]} l
 * @returns {T[]}
 */
export const ordenarGuardados = l => [...l].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
