// @ts-check
// Los links de publicaciones (S56, versión B): lo que el equipo pega en "Publicaciones" de una campaña →
// red, tipo, usuario (solo si el link lo trae: historias de Instagram, TikTok largo y X), el id de la
// publicación y el link normalizado, sin parámetros de seguimiento (utm_*, igsh, si…), que es lo que se
// guarda en piezas.link (único por creador). Lógica pura: sin red ni DOM.

/** @typedef {'INSTA' | 'TIK_TOK' | 'YOUTUBE' | 'TWEET' | 'OTRA'} RedLink */
/**
 * @typedef {{red: RedLink, tipo: string, usuario: string | null, id: string | null, linkNormalizado: string}} LinkPieza
 */

/** Los parámetros de seguimiento que se sacan de cualquier link. */
const TRACKING = new Set(['fbclid', 'gclid', 'dclid', 'msclkid', 'igsh', 'igshid', 'si', 'mibextid', '_hsenc', '_hsmi',
  'mc_cid', 'mc_eid', 'is_from_webapp', 'sender_device', 'share_app_id', 'share_link_id']);

const ID = /^[A-Za-z0-9_-]+$/;
// Un usuario puede empezar con "_" en Instagram, TikTok y X (revisión 2026-11-16, #5); con punto o guion, no.
const USUARIO = /^[a-z0-9_][a-z0-9._-]{0,59}$/;
const IG_TIPO = /** @type {Record<string, string>} */ ({ p: 'post', reel: 'reel', reels: 'reel', tv: 'igtv' });
const IG_SEG = /** @type {Record<string, string>} */ ({ p: 'p', reel: 'reel', reels: 'reel', tv: 'tv' });

/** Un texto con o sin https:// → URL (solo http y https); null si no lo es. @param {unknown} texto */
const aUrl = texto => {
  if (typeof texto !== 'string') return null;
  let t = texto.trim();
  if (!t) return null;
  if (!/^https?:\/\//i.test(t)) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(t)) return null;
    t = 'https://' + t;
  }
  try {
    const u = new URL(t);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u : null;
  } catch { return null; }
};

/** @param {string} u */
const usuarioDe = u => {
  const x = u.replace(/^@/, '').toLowerCase();
  return USUARIO.test(x) ? x : null;
};

/**
 * El link sin parámetros de seguimiento ni `#`; null si no es un link http(s).
 * @param {unknown} texto
 * @returns {string | null}
 */
export const limpiarLink = texto => {
  const u = aUrl(texto);
  if (!u) return null;
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k) || TRACKING.has(k.toLowerCase())) u.searchParams.delete(k);
  return u.toString();
};

/**
 * @param {string} host sin www. ni m.
 * @param {string[]} partes
 * @param {URL} url
 * @returns {LinkPieza | null | undefined} undefined: no es de las redes conocidas
 */
const deRed = (host, partes, url) => {
  const [a = '', b = '', c = ''] = partes;
  if (host === 'instagram.com') {
    if (IG_TIPO[a] && ID.test(b)) return { red: 'INSTA', tipo: IG_TIPO[a], usuario: null, id: b,
      linkNormalizado: `https://www.instagram.com/${IG_SEG[a]}/${b}/` };
    if (a === 'stories' && usuarioDe(b) && /^\d+$/.test(c)) return { red: 'INSTA', tipo: 'story', usuario: usuarioDe(b), id: c,
      linkNormalizado: `https://www.instagram.com/stories/${usuarioDe(b)}/${c}/` };
    if (IG_TIPO[b] && ID.test(c) && usuarioDe(a)) return { red: 'INSTA', tipo: IG_TIPO[b], usuario: usuarioDe(a), id: c,
      linkNormalizado: `https://www.instagram.com/${IG_SEG[b]}/${c}/` };
    return null;
  }
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') return ID.test(a)
    ? { red: 'TIK_TOK', tipo: 'video', usuario: null, id: a, linkNormalizado: `https://${host}/${a}/` } : null;
  if (host === 'tiktok.com') {
    if (a === 't' && ID.test(b)) return { red: 'TIK_TOK', tipo: 'video', usuario: null, id: b,
      linkNormalizado: `https://www.tiktok.com/t/${b}/` };
    const u = a.startsWith('@') ? usuarioDe(a) : null;
    if (u && (b === 'video' || b === 'photo') && /^\d+$/.test(c)) return { red: 'TIK_TOK', tipo: b === 'video' ? 'video' : 'foto',
      usuario: u, id: c, linkNormalizado: `https://www.tiktok.com/@${u}/${b}/${c}` };
    return null;
  }
  if (host === 'youtube.com' || host === 'youtu.be') {
    const v = url.searchParams.get('v') || '';
    /** @param {string} id @param {string} tipo */
    const yt = (id, tipo) => ID.test(id) ? { red: /** @type {RedLink} */ ('YOUTUBE'), tipo, usuario: null, id,
      linkNormalizado: tipo === 'short' ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}` } : null;
    if (host === 'youtu.be') return yt(a, 'video');
    if (a === 'watch') return yt(v, 'video');
    if (a === 'shorts') return yt(b, 'short');
    if (a === 'live' || a === 'embed') return yt(b, 'video');
    return null;
  }
  if (host === 'x.com' || host === 'twitter.com') {
    const u = usuarioDe(a);
    return u && b === 'status' && /^\d+$/.test(c)
      ? { red: 'TWEET', tipo: 'post', usuario: u, id: c, linkNormalizado: `https://x.com/${u}/status/${c}` } : null;
  }
  return undefined;
};

/**
 * Lo que se sabe de un link de publicación. null si no es un link o si es de Instagram, TikTok, YouTube o X pero
 * no apunta a una publicación (un perfil, un canal). Cualquier otra página es red 'OTRA', tipo 'link'.
 * @param {unknown} texto
 * @returns {LinkPieza | null}
 */
export const reconocerLink = texto => {
  const url = aUrl(texto);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  let partes;
  try { partes = url.pathname.split('/').map((/** @type {string} */ x) => decodeURIComponent(x).trim()).filter(Boolean); } catch { return null; }
  const r = deRed(host, partes, url);
  if (r !== undefined) return r;
  const limpio = limpiarLink(url.toString());
  return limpio ? { red: 'OTRA', tipo: 'link', usuario: null, id: null, linkNormalizado: limpio } : null;
};

/**
 * Lo pegado (uno o varios links, entre texto, líneas, espacios o comas) → los links de publicaciones, en el orden en
 * que venían y sin repetir (por link normalizado), cuántos venían repetidos y los links que no son publicaciones
 * (para decirlos, no perderlos en silencio). Las palabras sueltas que no son links se ignoran.
 * @param {unknown} texto
 * @returns {{links: LinkPieza[], ignorados: string[], repetidos: number}}
 */
export const partirLinks = texto => {
  /** @type {LinkPieza[]} */
  const links = [];
  /** @type {string[]} */
  const ignorados = [];
  const vistos = new Set();
  let repetidos = 0;
  for (const t0 of String(texto ?? '').split(/\s+/)) {
    const t = t0.replace(/^[("'“‘<[]+/, '').replace(/[)"'”’>\],;.!?]+$/, '');
    if (!aUrl(t)) continue;
    const l = reconocerLink(t);
    if (!l) { ignorados.push(t); continue; }
    if (vistos.has(l.linkNormalizado)) { repetidos++; continue; }
    vistos.add(l.linkNormalizado);
    links.push(l);
  }
  return { links, ignorados, repetidos };
};
