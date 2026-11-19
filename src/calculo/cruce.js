// El cruce con el export (S94, solo en B): lo que hoy se revisa a mano al importar. Lógica pura: la usan el importador
// (textoDe, al mapear cada post) y el Radar (chequeoDe, resumenCruce y los textos, para pintar sin ir a la base).
//
//   * `piezas.extra.texto = {hashtags, menciones, divulga}`: lo que el importador guarda de cada post (sin el caption):
//     los hashtags (≤ 30, sin #, en minúsculas), las menciones (≤ 20, como las cuentas: normU0) y si el caption declara
//     la publicidad con palabras ("publicidad", "colaboración pagada"); sin caption, `divulga` es null.
//   * `piezas.extra.chequeo = {divulga, hashtag, mencion, revisado}`: lo que pone la base (cruzar_publicaciones) en
//     cada pieza de una campaña. chequeoDe hace la misma cuenta acá. Nunca es falso por falta de datos: sin texto, sin
//     keywords de la campaña o sin cuentas de la marca, ese dato queda en null.
//   * El hashtag de la campaña es una de sus keywords (sin espacios: "skin care" calza con #skincare); la mención, una
//     de sus "Cuentas de la marca" (`campanas.extra.cuentas_marca`). Lo que declara la publicidad es un hashtag de
//     Ajustes ("Cómo se declara la publicidad", `cfg.divulgacion`) o las palabras del caption.
import { normU0 } from './personas.js';

/** Las palabras que declaran la publicidad, por defecto (Ajustes las cambia: `cfg.divulgacion`). */
export const DIVULGACION_DEF = Object.freeze(['ad', 'publicidad', 'publi', 'colaboracion', 'colab', 'patrocinado', 'sponsored']);
/** Los días de gracia para publicar, por defecto (`cfg.dias_gracia_post`). */
export const DIAS_GRACIA_DEF = 1;
/** El rango que acepta Ajustes para los días de gracia (enteros). */
export const DIAS_GRACIA_RANGO = Object.freeze([0, 90]);
/** Cuántos hashtags y menciones se guardan por post, y cuántas cuentas de la marca tiene una campaña. */
export const MAX_HASHTAGS = 30;
export const MAX_MENCIONES = 20;
export const MAX_CUENTAS_MARCA = 5;
/** Cuántas palabras de la publicidad acepta Ajustes. */
export const MAX_DIVULGACION = 20;

// Frases del caption que declaran la publicidad (sin tildes y en minúsculas: se comparan así).
const FRASES_DIVULGA = [/\bpublicidad\b/, /\bcolaboracion pagada\b/, /\bpaid partnership\b/, /\bpatrocinado\b/];

/** Sin tildes, en minúsculas y sin espacios de más. @param {unknown} v */
const plano = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** Un hashtag o una keyword como se comparan: sin #, sin tildes, sin espacios. @param {unknown} v */
const etiqueta = v => plano(v).replace(/^#+/, '').replace(/\s+/g, '');

/**
 * Los hashtags o las menciones de un post, venga como texto ("#a #b", "a, b") o como lista: normalizados, sin repetir y
 * hasta `max`. Con coma, cada parte es una (sin sus espacios); sin coma, cada palabra.
 * @param {unknown} v
 * @param {{menciones?: boolean, max?: number}} [opciones] `menciones`: como cuentas (normU0)
 * @returns {string[]}
 */
export const etiquetas = (v, { menciones = false, max = Infinity } = {}) => {
  /** @type {unknown[]} */
  const partes = Array.isArray(v) ? v
    : typeof v === 'string' ? (v.includes(',') ? v.split(',') : v.split(/\s+/)) : [];
  /** @type {string[]} */
  const out = [];
  for (const x of partes) {
    const s = menciones ? normU0(String(x ?? '').replace(/\s+/g, '')) : etiqueta(x);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out;
};

/**
 * @typedef {{hashtags: string[], menciones: string[], divulga: boolean | null}} TextoPost
 * @typedef {{divulga: boolean | null, hashtag: boolean | null, mencion: boolean | null}} Chequeo
 */

/**
 * Lo que se guarda del texto de un post del export (`extra.texto`), sin el caption. Sin hashtags, menciones ni caption,
 * null (no hay texto para saber nada).
 * @param {{hashtags?: unknown, menciones?: unknown, caption?: unknown}} post
 * @returns {TextoPost | null}
 */
export const textoDe = post => {
  const caption = typeof post?.caption === 'string' && post.caption.trim() ? post.caption : null;
  const hay = v => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim() !== '');
  if (!caption && !hay(post?.hashtags) && !hay(post?.menciones)) return null;
  const c = caption ? plano(caption) : null;
  return {
    hashtags: etiquetas(post?.hashtags, { max: MAX_HASHTAGS }),
    menciones: etiquetas(post?.menciones, { menciones: true, max: MAX_MENCIONES }),
    divulga: c === null ? null : FRASES_DIVULGA.some(r => r.test(c)),
  };
};

/**
 * Las palabras que declaran la publicidad según Ajustes; sin una lista válida, las de por defecto.
 * @param {{divulgacion?: unknown} | null | undefined} cfg
 * @returns {string[]}
 */
export const divulgacionDe = cfg => {
  const l = Array.isArray(cfg?.divulgacion) ? etiquetas(cfg.divulgacion, { max: MAX_DIVULGACION }) : [];
  return l.length ? l : [...DIVULGACION_DEF];
};

/**
 * Los días de gracia según Ajustes (un entero en rango) o el de por defecto.
 * @param {{dias_gracia_post?: unknown} | null | undefined} cfg
 */
export const diasGraciaDe = cfg => {
  const v = cfg?.dias_gracia_post;
  return Number.isInteger(v) && /** @type {number} */ (v) >= DIAS_GRACIA_RANGO[0] && /** @type {number} */ (v) <= DIAS_GRACIA_RANGO[1]
    ? /** @type {number} */ (v) : DIAS_GRACIA_DEF;
};

/**
 * Las "Cuentas de la marca" del brief: hasta 5 usuarios (con o sin `@`), normalizados y sin repetir.
 * @param {unknown} v texto (separado por comas o espacios) o lista
 * @returns {string[]}
 */
export const cuentasMarca = v => etiquetas(Array.isArray(v) ? v : String(v ?? '').split(/[\s,]+/),
  { menciones: true, max: MAX_CUENTAS_MARCA });

/**
 * El campo "Cuentas de la marca" del brief: hasta 5 usuarios (con o sin `@`), separados por coma o espacio.
 * @param {unknown} texto
 * @returns {{ok: true, cuentas: string[]} | {ok: false, error: string}}
 */
export const validarCuentasMarca = texto => {
  const partes = String(texto ?? '').split(/[\s,]+/).map(x => x.trim()).filter(Boolean);
  if (partes.some(x => !/^@?[\p{L}\p{N}._]{1,60}\/?$/u.test(x))) {
    return { ok: false, error: 'Escribe solo el usuario de cada cuenta, como @marca (sin links).' };
  }
  const cuentas = etiquetas(partes, { menciones: true });
  if (cuentas.length > MAX_CUENTAS_MARCA) {
    return { ok: false, error: `Hasta ${MAX_CUENTAS_MARCA} cuentas de la marca: quita ${cuentas.length - MAX_CUENTAS_MARCA}.` };
  }
  return { ok: true, cuentas };
};

/** Las cuentas de la marca de vuelta en el campo: "@a, @b". @param {unknown} cuentas */
export const textoCuentasMarca = cuentas => cuentasMarca(cuentas).map(c => '@' + c).join(', ');

/**
 * El campo de Ajustes "Cómo se declara la publicidad": palabras separadas por coma (con o sin #).
 * @param {unknown} texto
 * @returns {{ok: true, palabras: string[]} | {ok: false, error: string}}
 */
export const validarDivulgacion = texto => {
  const palabras = etiquetas(String(texto ?? '').split(','), { max: MAX_DIVULGACION });
  return palabras.length ? { ok: true, palabras } : { ok: false, error: 'Escribe al menos una palabra, como ad.' };
};

/** El texto de una pieza, venga de la memoria (`top_posts`: extra ya abierto) o de una fila de la base. */
const textoDePieza = pieza => {
  const t = pieza?.texto ?? pieza?.extra?.texto;
  return t && typeof t === 'object' ? t : null;
};

/**
 * La revisión de una pieza de la campaña: ¿declara la publicidad, usa un hashtag de la campaña, menciona la marca?
 * La misma cuenta que hace la base (cruzar_publicaciones).
 * @param {any} pieza una pieza en memoria (`top_posts`) o una fila de `piezas`
 * @param {{keywords?: unknown, cuentas_marca?: unknown} | null | undefined} campana
 * @param {{divulgacion?: unknown} | null | undefined} cfg
 * @returns {Chequeo}
 */
export const chequeoDe = (pieza, campana, cfg) => {
  const t = textoDePieza(pieza);
  if (!t) return { divulga: null, hashtag: null, mencion: null };
  const hashtags = Array.isArray(t.hashtags) ? t.hashtags.map(etiqueta) : null;
  const menciones = Array.isArray(t.menciones) ? t.menciones.map(m => normU0(m)) : null;
  const palabras = divulgacionDe(cfg);
  const keywords = etiquetas(Array.isArray(campana?.keywords) ? campana.keywords : []);
  const marca = cuentasMarca(campana?.cuentas_marca);
  const divulga = hashtags?.some(h => palabras.includes(h)) || t.divulga === true ? true
    : t.divulga === false ? false : null;
  return {
    divulga,
    hashtag: hashtags && keywords.length ? hashtags.some(h => keywords.includes(h)) : null,
    mencion: menciones && marca.length ? menciones.some(m => marca.includes(m)) : null,
  };
};

/**
 * Lo que le falta a una pieza para pintarla: con texto, chequeoDe con el brief y los Ajustes de ahora; sin texto, lo
 * que guardó la base (`extra.chequeo`), o nada.
 * @param {any} pieza @param {any} campana @param {any} cfg
 * @returns {Partial<Chequeo> | null}
 */
export const revisionDe = (pieza, campana, cfg) => (textoDePieza(pieza) ? chequeoDe(pieza, campana, cfg)
  : (pieza?.chequeo ?? pieza?.extra?.chequeo ?? null));

/**
 * Los chips de lo que le falta a una pieza, en texto (no solo color).
 * @param {Partial<Chequeo> | null | undefined} chequeo
 * @returns {string[]}
 */
export const chipsChequeo = chequeo => [
  chequeo?.divulga === false ? 'Sin #ad' : '',
  chequeo?.hashtag === false ? 'Sin hashtag' : '',
  chequeo?.mencion === false ? 'Sin mención' : '',
].filter(Boolean);

/** AAAA-MM-DD menos `n` días (en UTC, como diasEntre). @param {string} iso @param {number} n */
const menosDias = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/**
 * @typedef {'publicadas' | 'vencidas' | 'sinDivulgacion' | 'sinHashtag' | 'sinMencion'} GrupoCruce
 * @typedef {Record<GrupoCruce, number> & {ids: Record<GrupoCruce, number[]>}} ResumenCruce
 */

/**
 * Lo que el cruce dejó en una campaña, con lo que hay en memoria: las piezas comprometidas que quedaron publicadas con
 * una publicación del export (no registrada a mano en el Radar), las que vencieron sin post (pendientes con fecha
 * anterior a hoy − días de gracia) y las piezas a las que les falta algo (su `extra.chequeo`). Con los ids de cada
 * grupo (publicadas: el id de la publicación; vencidas: el de la pieza comprometida; el resto: el de la publicación).
 * Lo que le falta a cada pieza sale de su texto con el brief y los Ajustes de ahora (chequeoDe); sin texto, de la
 * revisión que guardó la base (`extra.chequeo`).
 * @param {{campanaId: string, piezas: readonly any[], plan: readonly any[], cfg?: any, hoy: string, campana?: any}} entrada
 *   `piezas`: filas de `piezas` (con `id`, `campana_id` y `extra`); `campana`: la campaña (keywords, cuentas_marca)
 * @returns {ResumenCruce}
 */
export const resumenCruce = ({ campanaId, piezas, plan, cfg = null, hoy, campana = null }) => {
  const suyas = piezas.filter(x => x?.campana_id === campanaId);
  const porId = new Map(suyas.map(x => [x.id, x]));
  const limite = menosDias(hoy, diasGraciaDe(cfg));
  /** @type {Record<GrupoCruce, number[]>} */
  const ids = { publicadas: [], vencidas: [], sinDivulgacion: [], sinHashtag: [], sinMencion: [] };
  for (const f of plan) {
    if (f?.campana_id !== campanaId) continue;
    if (f.pieza_id != null) {
      const x = porId.get(f.pieza_id);
      if (x && x.extra?.origen !== 'radar') ids.publicadas.push(x.id);
    } else if (f.estado !== 'publicada' && f.fecha && f.fecha < limite) ids.vencidas.push(f.id);
  }
  for (const x of suyas) {
    const q = revisionDe(x, campana, cfg);
    if (q?.divulga === false) ids.sinDivulgacion.push(x.id);
    if (q?.hashtag === false) ids.sinHashtag.push(x.id);
    if (q?.mencion === false) ids.sinMencion.push(x.id);
  }
  return {
    publicadas: ids.publicadas.length, vencidas: ids.vencidas.length, sinDivulgacion: ids.sinDivulgacion.length,
    sinHashtag: ids.sinHashtag.length, sinMencion: ids.sinMencion.length, ids,
  };
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
/** "12 nov" de AAAA-MM-DD. @param {string} iso */
export const diaCorto = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  return m ? `${Number(m[3])} ${MESES[Number(m[2]) - 1]}` : '';
};

/**
 * El resumen del cruce en partes, cada una con su grupo (la vista enlaza cada parte a su grupo): "El export del 12 nov
 * marcó 6 piezas como publicadas; 3 vencieron sin post; 2 sin #ad". Sin nada que decir, una lista vacía.
 * @param {ResumenCruce} r
 * @param {string} fecha la fecha del export (AAAA-MM-DD)
 * @returns {{grupo: GrupoCruce, texto: string}[]}
 */
export const textoResumenCruce = (r, fecha) => {
  /** @type {{grupo: GrupoCruce, texto: string}[]} */
  const partes = [];
  const n = v => v.toLocaleString('es-CL');
  if (r.publicadas) partes.push({ grupo: 'publicadas', texto: `marcó ${n(r.publicadas)} ${r.publicadas === 1 ? 'pieza como publicada' : 'piezas como publicadas'}` });
  if (r.vencidas) partes.push({ grupo: 'vencidas', texto: `${n(r.vencidas)} ${r.vencidas === 1 ? 'venció' : 'vencieron'} sin post` });
  if (r.sinDivulgacion) partes.push({ grupo: 'sinDivulgacion', texto: `${n(r.sinDivulgacion)} sin #ad` });
  if (r.sinHashtag) partes.push({ grupo: 'sinHashtag', texto: `${n(r.sinHashtag)} sin hashtag` });
  if (r.sinMencion) partes.push({ grupo: 'sinMencion', texto: `${n(r.sinMencion)} sin mención` });
  if (!partes.length) return partes;
  const del = fecha ? `del ${diaCorto(fecha)}` : '';
  partes[0].texto = r.publicadas ? `El export ${del} ${partes[0].texto}`.replace(/\s+/g, ' ')
    : `Según el export ${del}, ${partes[0].texto}`.replace(/\s+/g, ' ').replace(' ,', ',');
  return partes;
};

/**
 * Lo que dice el aviso de "Revisar publicaciones" con lo que devolvió la base para la campaña.
 * @param {{asignadas?: number, publicadas?: number, dudosas?: number} | null | undefined} r
 */
export const textoRevision = r => {
  const a = Number(r?.asignadas) || 0, p = Number(r?.publicadas) || 0, d = Number(r?.dudosas) || 0;
  if (!a && !d) return 'Revisadas: no hay publicaciones nuevas de esta campaña.';
  const partes = [];
  if (a) partes.push(`${a} ${a === 1 ? 'publicación asignada' : 'publicaciones asignadas'} a la campaña`);
  if (p) partes.push(`${p} ${p === 1 ? 'pieza quedó publicada' : 'piezas quedaron publicadas'}`);
  if (d) partes.push(`${d} calza${d === 1 ? '' : 'n'} con otra campaña también: asígna${d === 1 ? 'la' : 'las'} a mano`);
  return partes.join('; ') + '.';
};
