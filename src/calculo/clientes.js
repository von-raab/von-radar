// El panel por cliente o marca (S58, solo en B): las campañas agrupadas por su cliente (campanas.cliente, con el
// nombre normalizado) y, por cliente, las cifras de sus campañas en un período. Las cifras de cada campaña salen
// de cifrasDeCampana (calculo/seguimiento.js), la misma fuente que la lista de Campañas en B y la vista de la
// campaña: así un cliente suma exactamente lo que se ve campaña por campaña. Lógica pura: campañas, personas y
// "hoy" llegan por parámetro.
import { creadoresDeCampana, cifrasCampana, piezasRegistradas, medidosDe, piezasDe, noAcepto } from './seguimiento.js';
import { cifrasConPiezas } from './piezas.js';
import { sinArchivadas } from './campanas.js';

/** El nombre que se muestra para las campañas sin cliente. */
export const SIN_CLIENTE = 'Sin cliente';

/** Cuántos "mejores creadores" se muestran por cliente. */
export const MAX_MEJORES = 8;

/** Los períodos del selector: [clave, nombre]. */
export const PERIODOS_CLIENTE = /** @type {const} */ ([
  ['todo', 'Todo'], ['12m', 'Últimos 12 meses'], ['anio', 'Este año'], ['90d', 'Últimos 90 días']]);

/**
 * @typedef {{id: string, nombre?: string | null, cliente?: string | null, tipo?: string | null,
 *   desde?: string | null, hasta?: string | null, carga?: string | null}} Campana
 * @typedef {{id?: unknown, u?: unknown, hist?: any[], top_posts?: any[]}} Persona
 */

/**
 * La clave con que se agrupa un cliente: sin espacios de más, en minúsculas y sin acentos. Vacío → ''.
 * @param {unknown} nombre
 */
export const claveCliente = nombre => String(nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

/** @param {unknown} nombre */
const limpioCli = nombre => String(nombre ?? '').replace(/\s+/g, ' ').trim();

/**
 * Las campañas (solo tipo "campana": los pools no son campañas ejecutadas) agrupadas por cliente. El nombre que
 * se muestra es la forma más frecuente (en empate, la primera vista). Ordenados por nombre; "Sin cliente" al final.
 * @template {Campana} C
 * @param {readonly C[]} campanas
 * @returns {{clave: string, nombre: string, campanas: C[]}[]}
 */
export const agruparClientes = campanas => {
  /** @type {Map<string, {campanas: C[], formas: Map<string, number>}>} */
  const por = new Map();
  for (const c of campanas) {
    if (c.tipo !== 'campana') continue;
    const clave = claveCliente(c.cliente);
    let g = por.get(clave);
    if (!g) { g = { campanas: [], formas: new Map() }; por.set(clave, g); }
    g.campanas.push(c);
    const f = limpioCli(c.cliente);
    if (f) g.formas.set(f, (g.formas.get(f) || 0) + 1);
  }
  return [...por.entries()].map(([clave, g]) => {
    let nombre = SIN_CLIENTE, max = 0;
    for (const [f, n] of g.formas) if (n > max) { nombre = f; max = n; }
    return { clave, nombre, campanas: g.campanas };
  }).sort((a, b) => Number(a.clave === '') - Number(b.clave === '') || a.nombre.localeCompare(b.nombre, 'es'));
};

/**
 * La fecha con que una campaña entra en un período: su inicio; si no tiene, su término; si no, el día de la carga.
 * @param {Campana} c
 * @returns {string | null} AAAA-MM-DD
 */
export const fechaCampana = c => {
  const f = c.desde || c.hasta || c.carga;
  return f ? String(f).slice(0, 10) : null;
};

/** @param {string} iso @param {number} dias */
const diaMasCli = (iso, dias) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
};
/** @param {string} iso @param {number} anios */
const anioMas = (iso, anios) => `${Number(iso.slice(0, 4)) + anios}${iso.slice(4)}`;

/**
 * Las fechas de un período (incluidas las dos puntas) y las del período anterior con que se compara. "todo" (o un
 * período que no existe) no tiene límites ni anterior.
 * @param {string} periodo una clave de PERIODOS_CLIENTE
 * @param {string} hoy AAAA-MM-DD
 * @returns {{desde: string | null, hasta: string | null, antes: {desde: string, hasta: string} | null}}
 */
export const rangoCliente = (periodo, hoy) => {
  if (periodo === '12m') {
    const desde = diaMasCli(anioMas(hoy, -1), 1);
    return { desde, hasta: hoy, antes: { desde: anioMas(desde, -1), hasta: diaMasCli(desde, -1) } };
  }
  if (periodo === 'anio') {
    const desde = `${hoy.slice(0, 4)}-01-01`;
    return { desde, hasta: hoy, antes: { desde: anioMas(desde, -1), hasta: anioMas(hoy, -1) } };
  }
  if (periodo === '90d') {
    const desde = diaMasCli(hoy, -89);
    return { desde, hasta: hoy, antes: { desde: diaMasCli(desde, -90), hasta: diaMasCli(desde, -1) } };
  }
  return { desde: null, hasta: null, antes: null };
};

/**
 * ¿La campaña cae en el período? Sin límites, todas; con límites, solo las que tienen fecha dentro.
 * @param {Campana} c @param {string | null | undefined} desde @param {string | null | undefined} hasta
 */
const enPeriodo = (c, desde, hasta) => {
  if (!desde && !hasta) return true;
  const f = fechaCampana(c);
  return !!f && (!desde || f >= desde) && (!hasta || f <= hasta);
};

/** @param {unknown} v */
const nCli = v => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };

/** Los meses AAAA-MM de `a` a `b`, los dos incluidos. @param {string} a @param {string} b */
const mesesEntre = (a, b) => {
  const out = [];
  let [y, m] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  while ((y < yb || (y === yb && m <= mb)) && out.length < 240) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
};

/**
 * Las cifras de un cliente en un período: cuántas campañas, creadores únicos (invitados a alguna de ellas; desde el
 * 2026-11-17 sin quien no aceptó y no tiene nada medido),
 * piezas, impresiones y EMV (la suma de cifrasDeCampana de cada una; null si nada está medido), el ER medio (el
 * promedio de las piezas con ER de esas campañas), la evolución por mes (cada campaña en el mes de su fecha), los
 * mejores creadores por EMV y una fila por campaña (de la más nueva a la más vieja).
 * @param {{campanas: readonly Campana[], personas: readonly Persona[], desde?: string | null, hasta?: string | null,
 *   porCampana?: Map<string, {p: any, h: any}[]>}} o `porCampana`: los creadores de cada campaña ya calculados
 */
export const resumenCliente = ({ campanas, personas, desde = null, hasta = null, porCampana }) => {
  const sel = campanas.filter(c => enPeriodo(c, desde, hasta))
    .sort((a, b) => String(fechaCampana(b) || '').localeCompare(String(fechaCampana(a) || '')));
  const ids = new Set(sel.map(c => c.id));
  /** @type {number | null} */ let piezas = null;
  /** @type {number | null} */ let impresiones = null;
  /** @type {number | null} */ let emv = null;
  /** @type {Set<unknown>} */
  const creadores = new Set();
  /** @type {Map<unknown, {p: any, emv: number, impresiones: number, piezas: number, campanas: number}>} */
  const porCreador = new Map();
  /** @type {Map<string, {emv: number, impresiones: number, piezas: number}>} */
  const porMes = new Map();
  const filas = sel.map(c => {
    const gente = porCampana?.get(c.id) || creadoresDeCampana(personas, c);
    // lo mismo que cifrasDeCampana: con las piezas registradas en el Radar (S56)
    const reg = piezasRegistradas(personas, c.id);
    const medidos = medidosDe(gente);   // S61: lo que el export ya midió no se suma dos veces
    const k = cifrasConPiezas(cifrasCampana(gente.map(f => f.h)), reg, medidos);
    if (k.piezas != null) piezas = (piezas || 0) + k.piezas;
    if (k.alcance != null) impresiones = (impresiones || 0) + k.alcance;
    if (k.emv != null) emv = (emv || 0) + k.emv;
    for (const { p, h } of gente) {
      if (noAcepto(h) && !nCli(h.emv) && !nCli(h.imp) && !nCli(piezasDe(h).publicadas)) continue;   // 2026-11-17: historial
      creadores.add(p.id ?? p);
      let m = porCreador.get(p.id ?? p);
      if (!m) { m = { p, emv: 0, impresiones: 0, piezas: 0, campanas: 0 }; porCreador.set(p.id ?? p, m); }
      // las publicadas (piezasDe): en una invitación del Radar `pub` son las comprometidas (revisión 2026-11-16, #12)
      m.emv += nCli(h.emv); m.impresiones += nCli(h.imp); m.piezas += nCli(piezasDe(h).publicadas); m.campanas++;
      if (!medidos.has(String(p.id))) for (const t of reg) if (t.persona_id === String(p.id)) { m.emv += nCli(t.emv); m.impresiones += nCli(t.impresiones); m.piezas++; }
    }
    const f = fechaCampana(c);
    if (f) {
      const mes = f.slice(0, 7);
      const x = porMes.get(mes) || { emv: 0, impresiones: 0, piezas: 0 };
      x.emv += k.emv || 0; x.impresiones += k.alcance || 0; x.piezas += k.piezas || 0;
      porMes.set(mes, x);
    }
    return { c, k };
  });
  // ER medio: las piezas medidas de estas campañas
  let suma = 0, cuantas = 0;
  for (const p of personas) for (const t of p.top_posts || []) {
    const er = Number(t?.er);
    if (t?.cid != null && ids.has(t.cid) && t.er != null && Number.isFinite(er)) { suma += er; cuantas++; }
  }
  const conMes = [...porMes.keys()].sort();
  const ini = desde ? desde.slice(0, 7) : conMes[0];
  const fin = hasta ? hasta.slice(0, 7) : conMes[conMes.length - 1];
  const meses = ini && fin ? mesesEntre(ini, fin).map(mes => ({ mes, ...(porMes.get(mes) || { emv: 0, impresiones: 0, piezas: 0 }) })) : [];
  const mejores = [...porCreador.values()].filter(m => m.emv > 0)
    .sort((a, b) => b.emv - a.emv || String(a.p.u).localeCompare(String(b.p.u), 'es')).slice(0, MAX_MEJORES);
  return { campanas: sel.length, creadores: creadores.size, piezas, impresiones, emv,
    er: cuantas ? suma / cuantas : null, meses, mejores, filas };
};

/** @typedef {ReturnType<typeof resumenCliente>} ResumenCliente */

/**
 * La lista de clientes del panel: por cliente, sus cifras en el período (`r`) y las del período anterior
 * (`antes`, null en "todo"). Solo los clientes con alguna campaña en el período, ordenados por EMV (y por nombre).
 * @param {{campanas: readonly Campana[], personas: readonly Persona[], periodo: string, hoy: string}} o
 */
export const panelClientes = ({ campanas, personas, periodo, hoy }) => {
  const rango = rangoCliente(periodo, hoy);
  const grupos = agruparClientes(sinArchivadas(campanas));   // S68: una archivada no cuenta
  const porCampana = new Map(grupos.flatMap(g => g.campanas).map(c => [c.id, creadoresDeCampana(personas, c)]));
  return grupos.map(g => ({
    clave: g.clave, nombre: g.nombre, todas: g.campanas.length,
    r: resumenCliente({ campanas: g.campanas, personas, desde: rango.desde, hasta: rango.hasta, porCampana }),
    antes: rango.antes ? resumenCliente({ campanas: g.campanas, personas, ...rango.antes, porCampana }) : null,
  })).filter(x => x.r.campanas > 0)
    .sort((a, b) => (b.r.emv || 0) - (a.r.emv || 0) || a.nombre.localeCompare(b.nombre, 'es'));
};

/**
 * El cambio relativo frente al período anterior (0,5 = +50 %). Sin base (anterior vacío o cero): null.
 * @param {number | null | undefined} actual @param {number | null | undefined} anterior
 */
export const variacion = (actual, anterior) =>
  actual == null || !anterior ? null : (actual - anterior) / anterior;

/** @param {number | null | undefined} v @param {string} [format] */
const numCli = (v, format) => v == null || !Number.isFinite(v) ? {} : { value: v, type: Number, ...(format ? { format } : {}) };
/** @param {unknown} v */
const txtCli = v => v == null || v === '' ? {} : { value: String(v) };

const COLUMNAS_CLI = ['Campaña', 'Desde', 'Hasta', 'Creadores', 'Publicaron', 'Piezas', 'Impresiones', 'EMV'];

/**
 * Las filas del Excel de un cliente (lo que recibe write-excel-file): la cabecera en negrita y una fila por
 * campaña del período, con las mismas cifras que la tabla.
 * @param {ResumenCliente} r
 * @returns {object[][]}
 */
export const filasExcelCliente = r => [
  COLUMNAS_CLI.map(value => ({ value, fontWeight: 'bold' })),
  ...r.filas.map(({ c, k }) => [txtCli(c.nombre), txtCli(c.desde), txtCli(c.hasta), numCli(k.invitados), numCli(k.publicaron),
    numCli(k.piezas, '#,##0'), numCli(k.alcance, '#,##0'), numCli(k.emv, '$#,##0')]),
];

/** El ancho de cada columna del Excel. */
export const COLUMNAS_EXCEL_CLIENTE = COLUMNAS_CLI.map((_, i) => ({ width: i === 0 ? 32 : 13 }));

/**
 * @param {string} nombre el cliente
 * @param {string} hoy AAAA-MM-DD
 */
export const nombreExcelCliente = (nombre, hoy) =>
  `Cliente ${limpioCli(String(nombre).replace(/[\\/:*?"<>|]+/g, ' ')) || SIN_CLIENTE} ${hoy}.xlsx`;
