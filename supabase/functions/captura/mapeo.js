// @ts-check
// S99 · Captura automática: lo que trae cada actor de Apify → lo que se escribe en `piezas` (docs/captura-automatica.md
// §2.1, §5.4 y §9). Puro: sin red, sin Deno, sin DOM. Lo usan manejador.js y actores.js; lo prueba mapeo.test.js con los
// fixtures sintéticos.
//
// Reglas:
//   * Una cifra que el actor no trae (o trae rara: texto, NaN, negativa) queda fuera: no pisa la que había.
//   * Instagram: `impresiones` = vistas solo en reels y videos (videoPlayCount antes que videoViewCount); likes −1 =
//     ocultos (no se tocan y se anota `likes_ocultos`). Alcance y compartidos no son públicos: nunca se tocan.
//   * La fecha es el día en Chile (America/Santiago) y se escribe solo si la pieza no tenía.
//   * extra.texto = {hashtags (≤ 30), menciones (≤ 20), divulga}: el mismo formato que deja el importador (S94). El
//     caption o el texto del video NO se guardan: solo se miran para saber si declara publicidad.
import { derivadas } from '../_compartido/derivadas.js';
import { evaluar, FORMULAS } from '../_compartido/formulas.js';

/** Los hashtags que declaran publicidad si Ajustes no dice otros (cfg.divulgacion, S94). */
export const DIVULGACION_DEF = Object.freeze(['ad', 'publicidad', 'publi', 'colaboracion', 'colab', 'patrocinado', 'sponsored']);
/** Las frases que, en el texto, declaran publicidad. Sin tildes. */
const FRASES = ['publicidad', 'colaboracion pagada'];
const MAX_HASHTAGS = 30;
const MAX_MENCIONES = 20;

/**
 * @typedef {{impresiones?: number, likes?: number, comentarios?: number, compartidos?: number}} Cifras
 * @typedef {{hashtags: string[], menciones: string[], divulga: boolean | null}} Texto
 * @typedef {{clave: string, cifras: Cifras, fecha: string | null, captura: Record<string, unknown>,
 *   texto: Texto | null}} Resultado
 */

const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * Un instante ISO → el día en Chile ('YYYY-MM-DD'), o null si no es una fecha.
 * @param {unknown} iso
 * @returns {string | null}
 */
export const diaChile = iso => {
  if (typeof iso !== 'string' || !iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return DIA.format(d);
};

/** Un conteo que sirve: número finito, entero y no negativo. @param {unknown} v @returns {number | null} */
const conteo = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

/** Sin tildes y en minúsculas. @param {unknown} s */
const plano = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** @param {unknown} v @returns {URL | null} */
const aUrl = v => {
  if (typeof v !== 'string' || !v.trim()) return null;
  let t = v.trim();
  if (!/^https?:\/\//i.test(t)) t = 'https://' + t;
  try { return new URL(t); } catch { return null; }
};

const ID = /^[A-Za-z0-9_-]+$/;
const IG_SEG = new Set(['p', 'reel', 'reels', 'tv']);

/**
 * Lo que la captura sabe de un link: red y si es un link corto de TikTok (vm./vt./tiktok.com/t/, que se resuelve con
 * la redirección antes de pedirlo). null si no es un post, reel o IGTV de Instagram ni un video de TikTok. La misma
 * regla que reconocerLink de src/calculo/links.js (mapeo.test.js revisa que coincidan).
 * @param {unknown} link
 * @returns {{red: 'INSTA' | 'TIK_TOK', corto: boolean} | null}
 */
export const capturable = link => {
  const u = aUrl(link);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  const [a = '', b = '', c = ''] = u.pathname.split('/').filter(Boolean);
  if (host === 'instagram.com') {
    if (IG_SEG.has(a) && ID.test(b)) return { red: 'INSTA', corto: false };
    if (IG_SEG.has(b) && ID.test(c) && /^[a-z0-9_][a-z0-9._-]{0,59}$/i.test(a)) return { red: 'INSTA', corto: false };
    return null;
  }
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') return ID.test(a) ? { red: 'TIK_TOK', corto: true } : null;
  if (host === 'tiktok.com') {
    if (a === 't' && ID.test(b)) return { red: 'TIK_TOK', corto: true };
    if (a.startsWith('@') && b === 'video' && /^\d+$/.test(c)) return { red: 'TIK_TOK', corto: false };
  }
  return null;
};

/**
 * La clave con que se cruza un resultado del actor con su pieza: 'ig:<shortcode>' o 'tt:<id del video>'. null si el
 * link no es capturable o es un link corto sin resolver.
 * @param {unknown} link
 * @returns {string | null}
 */
export const claveDeLink = link => {
  const k = capturable(link);
  if (!k || k.corto) return null;
  const u = /** @type {URL} */ (aUrl(link));
  const partes = u.pathname.split('/').filter(Boolean);
  if (k.red === 'INSTA') {
    const i = partes.findIndex(x => IG_SEG.has(x));
    return `ig:${partes[i + 1]}`;
  }
  return `tt:${partes[2]}`;
};

/** Hashtags de una lista (strings u objetos {name}) o, sin lista, los del texto. @param {unknown} lista @param {unknown} texto */
const hashtagsDe = (lista, texto) => {
  const crudos = Array.isArray(lista)
    ? lista.map(h => (h && typeof h === 'object' ? /** @type {any} */ (h).name : h))
    : [...String(texto ?? '').matchAll(/#([\p{L}\p{N}_]+)/gu)].map(m => m[1]);
  const vistos = new Set(crudos.map(h => plano(h).replace(/^#+/, '').trim()).filter(Boolean));
  return [...vistos].slice(0, MAX_HASHTAGS);
};

/** Menciones (normU0: minúsculas, sin @). @param {unknown} lista */
const mencionesDe = lista => {
  if (!Array.isArray(lista)) return [];
  const vistas = new Set(lista.map(m => String(m ?? '').trim().toLowerCase().replace(/^@+/, '').replace(/\/+$/, '')).filter(Boolean));
  return [...vistas].slice(0, MAX_MENCIONES);
};

/**
 * extra.texto de un ítem, o null si el ítem no trae nada de texto (así no se pisa el que había). El texto se mira y se
 * descarta.
 * @param {{hashtags: unknown, menciones: unknown, texto: unknown, pagada: unknown}} x
 * @param {readonly string[]} divulgacion
 * @returns {Texto | null}
 */
const textoDe = ({ hashtags, menciones, texto, pagada }, divulgacion) => {
  const hayTexto = typeof texto === 'string' && texto.trim() !== '';
  if (!hayTexto && !Array.isArray(hashtags) && !Array.isArray(menciones) && typeof pagada !== 'boolean') return null;
  const hs = hashtagsDe(hashtags, texto);
  const lista = new Set(divulgacion.map(h => plano(h).replace(/^#+/, '').trim()).filter(Boolean));
  const todos = new Set([...hs, ...hashtagsDe(null, texto)]);
  const t = plano(texto);
  const divulga = pagada === true || [...todos].some(h => lista.has(h)) || FRASES.some(f => t.includes(f));
  return { hashtags: hs, menciones: mencionesDe(menciones), divulga };
};

/** @param {unknown} item @returns {item is Record<string, any>} */
const esItem = item => !!item && typeof item === 'object' && !(/** @type {any} */ (item).error) && !(/** @type {any} */ (item).errorCode);

/**
 * Un post o reel de `apify/instagram-scraper` → lo que va a su pieza. null si el ítem trae un error o no se sabe de
 * qué post es.
 * @param {unknown} item
 * @param {{divulgacion?: readonly string[]}} [o]
 * @returns {Resultado | null}
 */
export const mapearPostInstagram = (item, { divulgacion = DIVULGACION_DEF } = {}) => {
  if (!esItem(item)) return null;
  const codigo = typeof item.shortCode === 'string' && ID.test(item.shortCode) ? item.shortCode : null;
  const clave = codigo ? `ig:${codigo}` : claveDeLink(item.url);
  if (!clave) return null;
  /** @type {Cifras} */
  const cifras = {};
  const vistas = conteo(item.videoPlayCount) ?? conteo(item.videoViewCount);
  if (vistas != null) cifras.impresiones = vistas;
  /** @type {Record<string, unknown>} */
  const captura = {};
  if (item.likesCount === -1) captura.likes_ocultos = true;
  else if (conteo(item.likesCount) != null) cifras.likes = /** @type {number} */ (conteo(item.likesCount));
  if (conteo(item.commentsCount) != null) cifras.comentarios = /** @type {number} */ (conteo(item.commentsCount));
  const pagada = typeof item.isSponsored === 'boolean' ? item.isSponsored
    : typeof item.paidPartnership === 'boolean' ? item.paidPartnership : undefined;
  return {
    clave, cifras, fecha: diaChile(item.timestamp), captura,
    texto: textoDe({ hashtags: item.hashtags, menciones: item.mentions, texto: item.caption, pagada }, divulgacion),
  };
};

/**
 * Un video de `clockworks/tiktok-video-scraper` → lo que va a su pieza. null si trae un error (privado, borrado).
 * @param {unknown} item
 * @param {{divulgacion?: readonly string[]}} [o]
 * @returns {Resultado | null}
 */
export const mapearVideoTiktok = (item, { divulgacion = DIVULGACION_DEF } = {}) => {
  if (!esItem(item)) return null;
  const clave = claveDeLink(item.webVideoUrl) ?? (typeof item.id === 'string' && /^\d+$/.test(item.id) ? `tt:${item.id}` : null);
  if (!clave) return null;
  /** @type {Cifras} */
  const cifras = {};
  /** @type {[keyof Cifras, string][]} */
  const pares = [['impresiones', 'playCount'], ['likes', 'diggCount'], ['comentarios', 'commentCount'], ['compartidos', 'shareCount']];
  for (const [campo, k] of pares) { const n = conteo(item[k]); if (n != null) cifras[campo] = n; }
  /** @type {Record<string, unknown>} */
  const captura = {};
  if (conteo(item.collectCount) != null) captura.guardados = conteo(item.collectCount);
  return {
    clave, cifras, fecha: diaChile(item.createTimeISO), captura,
    texto: textoDe({ hashtags: item.hashtags, menciones: item.mentions, texto: item.text,
      pagada: typeof item.isAd === 'boolean' ? item.isAd : undefined }, divulgacion),
  };
};

/**
 * Los cambios para una pieza con lo que trajo el actor: las cifras que vinieron, la fecha si no tenía, ER y EMV
 * recalculados sobre el resultado (con `derivadas`, la regla del Radar) y extra.captura / extra.texto (lo demás del
 * extra se conserva).
 * @param {{fecha?: string | null, impresiones?: number | null, alcance?: number | null, likes?: number | null,
 *   comentarios?: number | null, compartidos?: number | null, extra?: Record<string, unknown> | null}} pieza
 * @param {Resultado} r
 * @param {{capturaId: number, actor: string, hoy: string, seguidores: number | null | undefined,
 *   emvDe: (impresiones: number) => number}} o
 * @returns {Record<string, unknown>}
 */
export const cambiosDePieza = (pieza, r, { capturaId, actor, hoy, seguidores, emvDe }) => {
  const num = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : v == null ? null : Number(v));
  const actual = {
    impresiones: num(pieza.impresiones), alcance: num(pieza.alcance), likes: num(pieza.likes),
    comentarios: num(pieza.comentarios), compartidos: num(pieza.compartidos),
  };
  const sig = { ...actual, ...r.cifras };
  /** @type {Record<string, unknown>} */
  const cambios = { ...r.cifras };
  if (!pieza.fecha && r.fecha) cambios.fecha = r.fecha;
  Object.assign(cambios, derivadas(sig, seguidores, emvDe));
  const extra = { ...(pieza.extra && typeof pieza.extra === 'object' ? pieza.extra : {}) };
  extra.captura = { fecha: hoy, captura_id: capturaId, actor, ...r.captura };
  if (r.texto) extra.texto = r.texto;
  cambios.extra = extra;
  return cambios;
};

/** El rango de emv_imp que acepta el Radar (CFG_RANGO de src/estado.js): fuera de él vale el medido. */
const EMV_IMP_RANGO = [0.5, 5000];

/**
 * El EMV de unas impresiones con lo del equipo (config_equipo): la fórmula `emv` guardada (o la de siempre si no hay
 * o no se entiende, como formCalc del Radar) y `emv_imp` (el guardado si está en rango; si no, el medido del bench).
 * @param {{formulas?: Record<string, unknown> | null, cfg?: Record<string, unknown> | null,
 *   bench?: Record<string, unknown> | null} | null | undefined} conf
 * @returns {(impresiones: number) => number}
 */
export const emvDesde = conf => {
  const guardado = Number(conf?.cfg?.emv_imp);
  const medido = Number(conf?.bench?.emv_imp);
  const emvImp = Number.isFinite(guardado) && guardado >= EMV_IMP_RANGO[0] && guardado <= EMV_IMP_RANGO[1] ? guardado
    : Number.isFinite(medido) ? medido : 0;
  const f = conf?.formulas?.emv;
  const formula = typeof f === 'string' && f.trim() ? f : FORMULAS.emv;
  return impresiones => {
    const vals = { impresiones, emv_imp: emvImp };
    try { return evaluar(formula, vals); } catch { return evaluar(FORMULAS.emv, vals); }
  };
};

// =====================================================================================
// S101 · Perfiles: seguidores, siguiendo, publicaciones, verificada y privada (§9). Nunca biografía, foto, enlaces,
// nombre ni posts: el mapeo arma un objeto nuevo solo con los conteos.
// =====================================================================================

/**
 * @typedef {{clave: string, red: 'INSTA' | 'TIK_TOK', usuario: string, seguidores: number | null,
 *   siguiendo: number | null, publicaciones: number | null, verificada: boolean | null, privada: boolean | null}} Perfil
 */

/** El usuario como lo guarda `cuentas.usuario_norm` (normU0): minúsculas, sin @ ni / al final. @param {unknown} u */
const usuarioNorm = u => String(u ?? '').trim().toLowerCase().replace(/^@+/, '').replace(/\/+$/, '');
/** @param {unknown} v @returns {boolean | null} */
const siNo = v => (typeof v === 'boolean' ? v : null);

/**
 * La clave con que se cruza un perfil con su cuenta: 'INSTA:usuario' / 'TIK_TOK:usuario'.
 * @param {{red: string, usuario_norm: string}} cuenta
 */
export const clavePerfil = cuenta => `${cuenta.red}:${usuarioNorm(cuenta.usuario_norm)}`;

/**
 * @param {'INSTA' | 'TIK_TOK'} red @param {unknown} usuario
 * @param {{seguidores: unknown, siguiendo: unknown, publicaciones: unknown, verificada: unknown, privada: unknown}} x
 * @returns {Perfil | null}
 */
const perfil = (red, usuario, x) => {
  const u = usuarioNorm(usuario);
  if (!u) return null;
  return { clave: `${red}:${u}`, red, usuario: u, seguidores: conteo(x.seguidores), siguiendo: conteo(x.siguiendo),
    publicaciones: conteo(x.publicaciones), verificada: siNo(x.verificada), privada: siNo(x.privada) };
};

/**
 * Un perfil de `apify/instagram-profile-scraper`. null si trae un error (no existe) o no se sabe de quién es. Una
 * cuenta privada igual trae sus conteos.
 * @param {unknown} item
 * @returns {Perfil | null}
 */
export const mapearPerfilInstagram = item => {
  if (!esItem(item)) return null;
  return perfil('INSTA', item.username, { seguidores: item.followersCount, siguiendo: item.followsCount,
    publicaciones: item.postsCount, verificada: item.verified, privada: item.private });
};

/**
 * Un perfil de `clockworks/tiktok-profile-scraper`: los conteos vienen en `authorMeta` del último video. null si trae
 * un error (PROFILE_PRIVATE, NOT_FOUND) o no trae `authorMeta` (un perfil sin videos): queda "sin dato".
 * @param {unknown} item
 * @returns {Perfil | null}
 */
export const mapearPerfilTiktok = item => {
  if (!esItem(item)) return null;
  const a = item.authorMeta;
  if (!a || typeof a !== 'object') return null;
  return perfil('TIK_TOK', a.name, { seguidores: a.fans, siguiendo: a.following, publicaciones: a.video,
    verificada: a.verified, privada: a.privateAccount });
};

/**
 * Una fila de `perfiles_metricas` (una por cuenta y día).
 * @param {number} cuentaId @param {Perfil} p @param {{fecha: string, capturaId: number}} o
 */
export const filaPerfil = (cuentaId, p, { fecha, capturaId }) => ({
  cuenta_id: cuentaId, fecha, seguidores: p.seguidores, siguiendo: p.siguiendo, publicaciones: p.publicaciones,
  verificada: p.verificada, privada: p.privada, fuente: 'apify', captura_id: capturaId,
});

/**
 * Lo que cambia en la cuenta con una lectura del día `fecha`: `seg` y `extra.seg_fuente` / `seg_fecha` (lo demás del
 * extra se conserva). null si no hay seguidores o si lo que tiene es más nuevo: un export con fecha igual o posterior
 * (el importador anota `seg_fuente: 'export'`) o una lectura de Apify posterior. Sin fecha (lo que dejó el export antes
 * de S101), la lectura gana.
 * @param {{seg?: unknown, extra?: Record<string, any> | null}} cuenta
 * @param {Perfil} p
 * @param {string} fecha 'YYYY-MM-DD' (Chile)
 * @returns {{seg: number, extra: Record<string, unknown>} | null}
 */
export const cambiosDeCuenta = (cuenta, p, fecha) => {
  if (p.seguidores == null) return null;
  const extra = cuenta.extra && typeof cuenta.extra === 'object' ? cuenta.extra : {};
  const antes = typeof extra.seg_fecha === 'string' ? extra.seg_fecha : null;
  if (antes && (extra.seg_fuente === 'apify' ? antes > fecha : antes >= fecha)) return null;
  return { seg: p.seguidores, extra: { ...extra, seg_fuente: 'apify', seg_fecha: fecha } };
};
