// @ts-check
// Las publicaciones (piezas) de una campaña (S56, versión B): a qué creador de la campaña va cada link pegado,
// las cifras escritas a mano o importadas de un CSV, el ER y el EMV de cada pieza y los totales que se suman a
// las cifras de la campaña. Lógica pura: los creadores, la fórmula del EMV y "hoy" llegan por parámetro.
import { reconocerLink, limpiarLink } from './links.js';

/** @typedef {import('./links.js').LinkPieza} LinkPieza */
/** @typedef {{id: string, u?: unknown, cuentas?: {red?: string, u?: unknown, seg?: unknown}[]}} CreadorPieza */
/**
 * @typedef {{id?: number, persona_id?: string, link?: string | null, impresiones?: number | null,
 *   alcance?: number | null, likes?: number | null, comentarios?: number | null, compartidos?: number | null,
 *   emv?: number | null}} PiezaFila
 */

/** Las cifras que el equipo escribe (a mano o por CSV), en el orden de la tabla. */
export const CAMPOS_CIFRA = /** @type {const} */ (['impresiones', 'alcance', 'likes', 'comentarios', 'compartidos']);
/** @typedef {typeof CAMPOS_CIFRA[number]} CampoCifra */

/** @param {unknown} v */
const norm = v => String(v ?? '').trim().replace(/^@/, '').toLowerCase();
/** @param {unknown} v @returns {v is number} */
const esNum = v => typeof v === 'number' && Number.isFinite(v);

/**
 * A qué creador de la campaña va un link: si el link trae usuario y un creador tiene esa cuenta en esa red (o se
 * llama así), ese; si no, los candidatos son los que tienen cuenta en esa red (o todos, si nadie la tiene) y, si
 * hay uno solo, queda preseleccionado.
 * @param {LinkPieza} link
 * @param {readonly CreadorPieza[]} creadores
 * @returns {{elegido: string | null, candidatos: string[], porUsuario: boolean}}
 */
export const candidatosPieza = (link, creadores) => {
  if (link.usuario) {
    const u = link.usuario;
    const conCuenta = creadores.filter(p => (p.cuentas || []).some(k => k.red === link.red && norm(k.u) === u));
    const quien = conCuenta.length ? conCuenta : creadores.filter(p => norm(p.u) === u);
    if (quien.length === 1) return { elegido: quien[0].id, candidatos: [quien[0].id], porUsuario: true };
  }
  const enRed = creadores.filter(p => (p.cuentas || []).some(k => k.red === link.red));
  const candidatos = (enRed.length ? enRed : creadores).map(p => p.id);
  return { elegido: candidatos.length === 1 ? candidatos[0] : null, candidatos, porUsuario: false };
};

/**
 * Una cifra escrita como se escribe en Chile o en una planilla ("1.234", "1,5", "1.234,5", "12k", "2M", "3 400")
 * → número no negativo; null si está vacía o no se entiende.
 * @param {unknown} v
 * @returns {number | null}
 */
export const numeroCifra = v => {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v !== 'string') return null;
  let t = v.replace(/\s+/g, '');
  if (!t) return null;
  let mult = 1;
  const suf = /[kKmM]$/.exec(t);
  if (suf) { mult = /k/i.test(suf[0]) ? 1e3 : 1e6; t = t.slice(0, -1); }
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const punto = t.lastIndexOf('.'), coma = t.lastIndexOf(',');
  if (punto >= 0 && coma >= 0) {
    t = punto > coma ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.');
  } else if (punto >= 0) {
    if (/^\d{1,3}(\.\d{3})+$/.test(t) && !suf) t = t.replace(/\./g, '');
  } else if (coma >= 0) {
    t = /^\d{1,3}(,\d{3})+$/.test(t) && !suf ? t.replace(/,/g, '') : t.replace(',', '.');
  }
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Math.round(Number(t) * mult * 1e6) / 1e6;
};

/**
 * Un CSV → filas de celdas (texto). Lo mismo que lee el importador (importador/fuentes/lefty.js, que corre en Node y
 * no se puede importar en el navegador). Separador coma, punto y coma o tabulador (el que más aparece en la primera línea),
 * comillas dobles con "" adentro, saltos \n o \r\n; sin BOM y sin líneas vacías.
 * @param {string} texto
 * @returns {string[][]}
 */
export const leerCsv = texto => {
  const t = String(texto ?? '').replace(/^\uFEFF/, '');
  const primera = t.split(/\r?\n/, 1)[0] || '';
  const sep = [',', ';', '\t'].map(c => /** @type {const} */ ([c, primera.split(c).length])).sort((a, b) => b[1] - a[1])[0][0];
  /** @type {string[][]} */
  const filas = [];
  /** @type {string[]} */
  let fila = [];
  let celda = '', comillas = false;
  const cerrarFila = () => { fila.push(celda); if (fila.some(c => c.trim())) filas.push(fila); fila = []; celda = ''; };
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (comillas) {
      if (ch === '"' && t[i + 1] === '"') { celda += '"'; i++; }
      else if (ch === '"') comillas = false;
      else celda += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(celda); celda = ''; }
    else if (ch === '\n') cerrarFila();
    else if (ch !== '\r') celda += ch;
  }
  if (celda || fila.length) cerrarFila();
  return filas;
};

/** Los nombres de columna que se aceptan (sin tildes, en minúscula). */
const COLUMNAS = /** @type {Record<string, 'link' | CampoCifra>} */ ({
  link: 'link', url: 'link', enlace: 'link', permalink: 'link',
  impresiones: 'impresiones', impressions: 'impresiones', views: 'impresiones', vistas: 'impresiones',
  reproducciones: 'impresiones', visualizaciones: 'impresiones',
  alcance: 'alcance', reach: 'alcance',
  likes: 'likes', 'me gusta': 'likes', megusta: 'likes',
  comentarios: 'comentarios', comments: 'comentarios',
  compartidos: 'compartidos', compartidas: 'compartidos', shares: 'compartidos',
});
/** @param {unknown} v */
const nombreCol = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** El link como se guarda: el normalizado si es una publicación, si no el link sin tracking. @param {unknown} v */
export const linkGuardado = v => reconocerLink(v)?.linkNormalizado ?? limpiarLink(v);

/**
 * Las filas de un CSV o Excel (la primera, los nombres de columna: link, impresiones, alcance, likes, comentarios,
 * compartidos; también en inglés) → por fila, el link normalizado y las cifras que trae (las celdas vacías no
 * cambian nada). Lo que no se entiende queda en `errores`, con su número de fila (la de los nombres es la 1).
 * @param {readonly unknown[][]} filas
 * @returns {{filas: {fila: number, link: string, cambios: Partial<Record<CampoCifra, number>>}[],
 *   errores: {fila: number, motivo: string}[]}}
 */
export const filasImportacion = filas => {
  if (!filas.length) return { filas: [], errores: [{ fila: 1, motivo: 'El archivo está vacío.' }] };
  const cols = filas[0].map(c => COLUMNAS[nombreCol(c)] || null);
  const iLink = cols.indexOf('link');
  if (iLink < 0) return { filas: [], errores: [{ fila: 1, motivo: 'Falta la columna "link".' }] };
  /** @type {ReturnType<typeof filasImportacion>} */
  const r = { filas: [], errores: [] };
  filas.slice(1).forEach((celdas, i) => {
    const fila = i + 2;
    if (!celdas.some(c => String(c ?? '').trim())) return;
    const crudo = String(celdas[iLink] ?? '').trim();
    if (!crudo) { r.errores.push({ fila, motivo: 'Sin link.' }); return; }
    const link = linkGuardado(crudo);
    if (!link) { r.errores.push({ fila, motivo: `El link "${crudo.slice(0, 60)}" no se entiende.` }); return; }
    /** @type {Partial<Record<CampoCifra, number>>} */
    const cambios = {};
    for (let j = 0; j < cols.length; j++) {
      const campo = cols[j];
      if (!campo || campo === 'link') continue;
      const v = celdas[j];
      if (v == null || String(v).trim() === '') continue;
      const n = numeroCifra(typeof v === 'number' ? v : String(v));
      if (n == null) { r.errores.push({ fila, motivo: `La cifra "${String(v).slice(0, 30)}" (${campo}) no es un número.` }); return; }
      cambios[campo] = n;
    }
    r.filas.push({ fila, link, cambios });
  });
  return r;
};

/**
 * Cada fila importada → la pieza de la campaña con ese link (las cifras a guardar); las que no tienen pieza se
 * dicen (no se crean piezas desde el CSV: primero se registra el link, con su creador).
 * @param {ReturnType<typeof filasImportacion>['filas']} filas
 * @param {readonly PiezaFila[]} piezas
 */
export const cruzarImportacion = (filas, piezas) => {
  const porLink = new Map(piezas.map(p => [p.link, p]));
  /** @type {{id: number, cambios: Partial<Record<CampoCifra, number>>}[]} */
  const actualizar = [];
  /** @type {string[]} */
  const sinPieza = [];
  let sinCambios = 0;
  for (const f of filas) {
    const p = porLink.get(f.link);
    if (!p || p.id == null) sinPieza.push(f.link);
    else if (Object.keys(f.cambios).length) actualizar.push({ id: p.id, cambios: f.cambios });
    else sinCambios++;
  }
  return { actualizar, sinCambios, sinPieza };
};

/**
 * El ER (fracción: likes + comentarios + compartidos sobre los seguidores de la cuenta o, sin ellos, sobre el
 * alcance) y el EMV (la fórmula del equipo sobre las impresiones, `emvDe`) de una pieza. null lo que no se puede.
 * @param {Partial<Record<CampoCifra, number | null>>} c
 * @param {number | null | undefined} seguidores
 * @param {(impresiones: number) => number} emvDe
 * @returns {{er: number | null, emv: number | null}}
 */
export const derivadas = (c, seguidores, emvDe) => {
  const inter = [c.likes, c.comentarios, c.compartidos].filter(esNum);
  const base = esNum(seguidores) && seguidores > 0 ? seguidores : esNum(c.alcance) && c.alcance > 0 ? c.alcance : null;
  const er = inter.length && base ? inter.reduce((a, b) => a + b, 0) / base : null;
  let emv = null;
  if (esNum(c.impresiones)) { const e = emvDe(c.impresiones); emv = esNum(e) ? e : null; }
  return { er, emv };
};

/** @param {readonly PiezaFila[]} l @param {(p: PiezaFila) => unknown} f */
const sumaONull = (l, f) => {
  const v = l.map(f).filter(esNum);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};

/**
 * Los totales de las piezas de una campaña: cuántas, de cuántos creadores, impresiones, alcance, interacciones y
 * EMV (null si ninguna pieza trae esa cifra).
 * @param {readonly PiezaFila[]} piezas
 */
export const totalesPiezas = piezas => ({
  piezas: piezas.length,
  creadores: new Set(piezas.map(p => p.persona_id)).size,
  impresiones: sumaONull(piezas, p => p.impresiones),
  alcance: sumaONull(piezas, p => p.alcance),
  interacciones: sumaONull(piezas, p => [p.likes, p.comentarios, p.compartidos].some(esNum)
    ? [p.likes, p.comentarios, p.compartidos].filter(esNum).reduce((a, b) => a + b, 0) : null),
  emv: sumaONull(piezas, p => p.emv),
});

/**
 * Las cifras de la campaña (las de calculo/seguimiento.js: cifrasCampana) con las piezas registradas en el Radar
 * sumadas: piezas publicadas, alcance (impresiones) y EMV. El importador no les pone campaña a las piezas, así que
 * no se cuentan dos veces. S61: tampoco las de un creador cuya fila del export ya trae sus piezas medidas (`medidos`,
 * de calculo/seguimiento.js: medidosDe): sus cifras ya están en `k`.
 * @template {{piezas: number | null, alcance: number | null, emv: number | null}} K
 * @param {K} k
 * @param {readonly PiezaFila[]} todas
 * @param {ReadonlySet<string>} [medidos] ids de los creadores ya medidos por el export
 * @returns {K}
 */
export const cifrasConPiezas = (k, todas, medidos) => {
  const piezas = medidos?.size ? todas.filter(p => !medidos.has(String(p.persona_id))) : todas;
  if (!piezas.length) return k;
  const t = totalesPiezas(piezas);
  return {
    ...k,
    piezas: (k.piezas || 0) + t.piezas,
    alcance: t.impresiones != null ? (k.alcance || 0) + t.impresiones : k.alcance,
    emv: t.emv != null ? (k.emv || 0) + t.emv : k.emv,
  };
};

/**
 * (S61) Qué hacer con los links que se pidió registrar y que ya existían en `piezas` (mismo creador y link: el
 * upsert los saltó). Sin campaña (los trajo el importador): se asignan a esta campaña y quedan registrados en el
 * Radar (su extra, con `origen` e `id_red` de la fila pedida encima). En otra campaña: no se mueven, se dice en cuál.
 * En esta: ya estaban (se cuentan en `yaAqui` y sus filas vuelven en `aqui`: la vista agrega las que no conocía).
 * @param {readonly {persona_id: string, link: string, extra?: Record<string, any>}[]} pedidas
 * @param {readonly {id: number, persona_id: string, link: string, campana_id: string | null, extra?: any}[]} existentes
 * @param {string} campanaId
 * @returns {{asignar: {id: number, cambios: {campana_id: string, extra: Record<string, any>}}[],
 *   enOtra: {persona_id: string, link: string, campana_id: string}[], yaAqui: number, aqui: any[]}}
 */
export const repartirExistentes = (pedidas, existentes, campanaId) => {
  const clave = (/** @type {{persona_id: string, link: string}} */ f) => `${f.persona_id}\u001f${f.link}`;
  const porClave = new Map(existentes.map(e => [clave(e), e]));
  /** @type {ReturnType<typeof repartirExistentes>} */
  const r = { asignar: [], enOtra: [], yaAqui: 0, aqui: [] };
  for (const f of pedidas) {
    const e = porClave.get(clave(f));
    if (!e) continue;
    if (e.campana_id == null) {
      const base = e.extra && typeof e.extra === 'object' && !Array.isArray(e.extra) ? e.extra : {};
      r.asignar.push({ id: e.id, cambios: { campana_id: campanaId, extra: { ...base, ...(f.extra || {}) } } });
    } else if (e.campana_id === campanaId) { r.yaAqui += 1; r.aqui.push(e); }
    else r.enOtra.push({ persona_id: f.persona_id, link: f.link, campana_id: e.campana_id });
  }
  return r;
};

/**
 * (S81) Cuántos de los links que el upsert saltó no aparecen entre los existentes que la base dejó leer: ya están
 * registrados (mismo creador y link) en una campaña que esta persona no ve. No se mueven ni se dice en cuál.
 * @param {readonly {persona_id: string, link: string}[]} pedidas
 * @param {readonly {persona_id: string, link: string}[]} existentes
 * @returns {number}
 */
export const sinVer = (pedidas, existentes) => {
  const clave = (/** @type {{persona_id: string, link: string}} */ f) => `${f.persona_id}\u001f${f.link}`;
  const vistos = new Set(existentes.map(clave));
  return pedidas.filter(f => !vistos.has(clave(f))).length;
};

/**
 * La fila de `piezas` que se inserta al registrar un link para un creador de la campaña.
 * @param {LinkPieza} link
 * @param {string} personaId
 * @param {string} campanaId
 * @param {string} hoy AAAA-MM-DD
 */
export const filaNueva = (link, personaId, campanaId, hoy) => ({
  persona_id: personaId, campana_id: campanaId, red: link.red, tipo: link.tipo, fecha: hoy,
  link: link.linkNormalizado, extra: { origen: 'radar', ...(link.id ? { id_red: link.id } : {}) },
});
