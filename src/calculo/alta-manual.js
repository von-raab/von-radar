// El alta a mano de un creador que no está en ninguna planilla (el formulario es de vistas/alta-editor/alta.js): la
// persona que se arma con lo escrito, el enlace de cada red y el engagement como se guarda.
import { tramoDe } from './personas.js';
import { erDesdePct } from './engagement.js';

/** El enlace al perfil de un usuario en cada red. */
const LINK_RED = {TIK_TOK: (/** @type {string} */ u) => `https://www.tiktok.com/@${u}`,
                  INSTA: (/** @type {string} */ u) => `https://www.instagram.com/${u}/`,
                  YOUTUBE: (/** @type {string} */ u) => `https://www.youtube.com/@${u}`,
                  TWEET: (/** @type {string} */ u) => `https://x.com/${u}`};

/**
 * El enlace al perfil de `u` en la red `red`; una red que no se conoce va como TikTok.
 * @param {string} red
 * @param {string} u el usuario, sin el @
 * @returns {string}
 */
export const linkDeRed = (red, u) => (LINK_RED[/** @type {keyof typeof LINK_RED} */ (red)] || LINK_RED.TIK_TOK)(u);

/**
 * El engagement como se guarda, siempre con coma decimal: la migración radar_er_v2 solo convierte valores escritos con
 * punto, así que un engagement nuevo no puede volver a reinterpretarse aunque la migración llegara a correr otra vez.
 * Por eso "4" queda como "4,0". Lo que no es un número queda como venía.
 * @param {unknown} t
 * @returns {string}
 */
export const erGuardable = t => {
  const s = String(t ?? '').replace(/[\s%]/g, '').replace(',', '.');
  if (!/^\d*\.?\d+$/.test(s)) return String(t ?? '');
  const [ent, dec] = s.split('.');
  return (ent || '0') + ',' + (dec || '0');
};

/**
 * La persona de un alta manual, con lo escrito en el formulario (los seguidores y la tarifa ya leídos como número en
 * texto). Una sola cuenta, en la red elegida (TikTok si no hay); id `man:<usuario>`.
 * @param {Record<string, string | undefined>} m
 * @returns {any}
 */
export const manAPersona = m => {
  const seg = Number(m.seg) || 0, tr = tramoDe(seg);
  const er = erDesdePct(m.er);
  const red = m.red || 'TIK_TOK';
  const u = (m.u || '').replace(/^@/, '').trim();
  /** @type {Record<string, unknown>} */
  const contacto = {};
  ['telefono','email','rut','direccion','comuna','nicho'].forEach(k => { if (m[k]) contacto[k] = m[k]; });
  if (m.nom) contacto.nombre_ficha = m.nom;
  if (m.tarifa) contacto.tarifa = +m.tarifa;
  if (m.rut) contacto.rut_ok = null;
  contacto.origen = 'Alta manual';
  return {id: 'man:' + u, u, nom: m.nom || null, manual: 1, sc: 1,
    ini: (u.replace(/[^a-z0-9]/gi,'')[0] || '?').toUpperCase() + (u.replace(/[^a-z0-9]/gi,'')[1] || '').toUpperCase(),
    cuentas: [{red, u, link: linkDeRed(red, u), seg, er, posts: null,
      likes: null, coms: null, score: null, muj: null, tramo: tr, sc: 1,
      edades: [null,null,null,null,null,null], paises: [], ciudades: []}],
    redes: [red], seg, tramo: tr,
    er, er_decl: er != null ? 1 : 0, likes: null, coms: null, score: null, muj: null,
    edades: [null,null,null,null,null,null], edad_top: null, paises: [], ciudades: [],
    comuna: m.comuna || null, posts_tot: null, n_camp: 0, emv_hist: null,
    activado: 0, invitada: 0, tiene_email: m.email ? 1 : 0,
    ficha_envio: (m.rut && m.direccion && m.telefono) ? 1 : 0, tiene_agente: 0,
    labels: null, d_seg: null, d_er: null,
    marcas: [], clientes: [], hist: [], top_posts: [], contacto};
};
