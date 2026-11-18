// @ts-check
// Pegar una lista de handles en Crear campaña (S37, versión B): lo que el equipo pega (líneas,
// comas o espacios, con o sin @, o links de Instagram, TikTok, YouTube y X) → qué persona de la
// base es cada uno. Lógica pura: recibe el texto y las personas; la vista (vistas/campanas.js)
// agrega los encontrados, pregunta por los ambiguos y ofrece el alta manual para los que no están.
import { normU0 } from './personas.js';

/** @typedef {import('./personas.js').Persona} Persona */
/** @typedef {{crudo: string, handle: string, red: string | null, corto?: true, sinPerfil?: true}} HandlePegado */
/**
 * @typedef {{estado: 'encontrado', persona: Persona}
 *   | {estado: 'ambiguo', candidatos: Persona[]}
 *   | {estado: 'no', parecidos: number}} Resultado
 */

/** El dominio de cada red (los ids de `cuentas.red`). */
const DOMINIOS = /** @type {const} */ ([
  [/(^|\.)instagram\.com$/, 'INSTA'],
  [/(^|\.)tiktok\.com$/, 'TIK_TOK'],
  [/(^|\.)youtube\.com$|^youtu\.be$/, 'YOUTUBE'],
  [/(^|\.)(x|twitter)\.com$/, 'TWEET'],
]);
// En Instagram, lo que va antes del usuario cuando el link no es el perfil (una historia) o no
// trae usuario (una publicación, un reel: ahí no hay a quién invitar).
const IG_CON_USUARIO = new Set(['stories']);
const IG_SIN_USUARIO = new Set(['p', 'reel', 'reels', 'explore', 'accounts', 'direct']);
const YT_CON_USUARIO = new Set(['c', 'user', 'channel']);
const X_SIN_USUARIO = new Set(['i', 'home', 'search', 'explore', 'hashtag', 'intent']);

// Un handle válido en cualquiera de las cuatro redes: letras, números, punto, guion bajo y guion. Puede empezar con
// "_" (revisión 2026-11-16, #5: "_ana" es un usuario válido en Instagram, TikTok y X); con punto o guion, no.
const HANDLE = /^[a-z0-9_][a-z0-9._-]{0,59}$/;

// Lo que se pegó parece un link (con http(s)://, con www. o un dominio seguido de una ruta): si handleDeUrl no saca un
// perfil de ahí, no es un handle (#5). "ana.perez/" no lo es: después de la barra no hay nada.
const PARECE_LINK = /^(https?:\/\/|www\.)|^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\/\S/i;

// S67: los links cortos de TikTok (vm.tiktok.com/ZM…, vt.tiktok.com/…, tiktok.com/t/…) redirigen a un video y no
// traen el usuario: leídos como perfil daban el handle "zmabc" o "t", y "A quién invitamos" ofrecía crear un
// creador falso con ese nombre.
const CORTO = /^(https?:\/\/)?((vm|vt)\.tiktok\.com\/|((www|m)\.)?tiktok\.com\/t\/)/i;
/**
 * Si lo pegado es un link corto de TikTok, que no trae el usuario.
 * @param {unknown} texto
 * @returns {boolean}
 */
export const esLinkCorto = texto => CORTO.test(String(texto ?? '').trim());

/**
 * El usuario y la red que hay en un link de Instagram, TikTok, YouTube o X; null si no es un link
 * de esas redes, no apunta a un perfil (una publicación, por ejemplo) o es un link corto de TikTok.
 * @param {string} texto
 * @returns {{handle: string, red: string} | null}
 */
export const handleDeUrl = texto => {
  let t = String(texto ?? '').trim();
  if (!t || esLinkCorto(t)) return null;
  if (!/^https?:\/\//i.test(t)) {
    if (!/^(www\.|m\.|vm\.)?(instagram|tiktok|youtube|x|twitter)\.com\/|^youtu\.be\//i.test(t)) return null;
    t = 'https://' + t;
  }
  let url;
  try { url = new URL(t); } catch { return null; }
  const red = DOMINIOS.find(([re]) => re.test(url.hostname.toLowerCase()))?.[1];
  if (!red) return null;
  let partes;
  // un escape mal formado (instagram.com/%E0) no es un perfil: null, sin romper el resto de lo pegado
  try { partes = url.pathname.split('/').map(x => decodeURIComponent(x).trim()).filter(Boolean); } catch { return null; }
  if (!partes.length) return null;
  let u = partes[0];
  if (red === 'INSTA') {
    if (IG_SIN_USUARIO.has(u.toLowerCase())) return null;
    if (IG_CON_USUARIO.has(u.toLowerCase())) u = partes[1] || '';
  } else if (red === 'YOUTUBE') {
    if (YT_CON_USUARIO.has(u.toLowerCase())) u = partes[1] || '';
    else if (!u.startsWith('@')) return null;      // /watch, /shorts/…: no es un canal
  } else if (red === 'TWEET' && X_SIN_USUARIO.has(u.toLowerCase())) return null;
  const handle = normU0(u);
  return HANDLE.test(handle) ? { handle, red } : null;
};

/**
 * Lo pegado → una lista de handles, en el orden en que venían y sin repetir: separados por líneas,
 * comas, puntos y comas o espacios; con o sin `@`; o links de las cuatro redes (de ahí sale también la
 * red). Lo que no se entiende como handle (texto con tildes, espacios o símbolos) queda igual en la
 * lista, para que la vista lo muestre como "no está en la base" y no desaparezca en silencio. Un link
 * corto de TikTok va con `corto: true` y sin handle (S67): no hay usuario que buscar. Un link que no
 * apunta a un perfil (una publicación, otra página) va con `sinPerfil: true` y sin handle (#5): nunca
 * se busca ni se ofrece crear un creador con la URL como usuario.
 * @param {unknown} texto
 * @returns {HandlePegado[]}
 */
export const parsearHandles = texto => {
  /** @type {HandlePegado[]} */
  const lista = [];
  const vistos = new Set();
  for (const crudo0 of String(texto ?? '').split(/[\s,;]+/)) {
    // lo que envuelve al handle al copiarlo de un chat o una planilla: paréntesis, comillas, dos puntos
    const crudo = crudo0.replace(/^[("'“‘<[]+/, '').replace(/[)"'”’>\]:!?]+$/, '');
    if (!crudo) continue;
    if (esLinkCorto(crudo)) {
      if (!vistos.has(crudo)) { vistos.add(crudo); lista.push({ crudo, handle: '', red: 'TIK_TOK', corto: true }); }
      continue;
    }
    const url = handleDeUrl(crudo);
    if (!url && PARECE_LINK.test(crudo)) {
      if (!vistos.has(crudo)) { vistos.add(crudo); lista.push({ crudo, handle: '', red: null, sinPerfil: true }); }
      continue;
    }
    const handle = url ? url.handle : normU0(crudo);
    if (!handle || vistos.has(handle)) continue;     // "@ana" y el link de ana son el mismo handle
    vistos.add(handle);
    lista.push({ crudo, handle, red: url ? url.red : null });
  }
  return lista;
};

/** Sin puntos, guiones ni guiones bajos: "ana.perez" y "ana_perez" se parecen. @param {string} h */
const compacto = h => h.replace(/[._-]/g, '');

/**
 * El índice de la base por usuario, para buscar muchos handles sin recorrer las personas cada vez.
 * @param {readonly Persona[]} personas
 */
export const indexarHandles = personas => {
  /** @type {Map<string, Persona[]>} */
  const exacto = new Map();
  /** @type {{u: string, c: string, p: Persona}[]} */
  const usuarios = [];
  for (const p of personas) {
    const propios = new Set([normU0(p.u), ...(p.cuentas || []).map(c => normU0(c.u))].filter(Boolean));
    for (const u of propios) {
      const l = exacto.get(u) || [];
      if (!l.includes(p)) { l.push(p); exacto.set(u, l); }
      usuarios.push({ u, c: compacto(u), p });
    }
  }
  return { exacto, usuarios };
};

/** Cuántas personas distintas hay en una lista (que puede repetir). @param {Persona[]} l */
const distintas = l => [...new Map(l.map(p => [p.id, p])).values()];
// Primero quienes tienen cuenta en la red del link, después de más a menos seguidores.
const ordenar = (/** @type {Persona[]} */ l, /** @type {string | null} */ red) => l.sort((a, b) =>
  ((b.redes || []).includes(red || '') ? 1 : 0) - ((a.redes || []).includes(red || '') ? 1 : 0)
  || (b.seg || 0) - (a.seg || 0));

/**
 * Qué persona es un handle. Exacto y una sola → encontrado (si viene con la red de un link, solo si
 * esa persona tiene ese usuario en esa red; si no, ambiguo). Exacto y varias personas distintas, o
 * sin exacto pero parecido (mismo usuario sin puntos ni guiones, o un usuario que empieza igual) →
 * ambiguo, con las candidatas para preguntar. Nada parecido, o parecido a demasiadas (un handle
 * muy corto) → no está.
 * @param {string} handle ya normalizado (normU0)
 * @param {ReturnType<typeof indexarHandles>} indice
 * @param {{red?: string | null, max?: number}} [o] max: desde cuántas candidatas es "demasiadas"
 * @returns {Resultado}
 */
export const buscarHandle = (handle, indice, { red = null, max = 8 } = {}) => {
  const h = normU0(handle);
  if (!h) return { estado: 'no', parecidos: 0 };
  const exactas = distintas(indice.exacto.get(h) || []);
  if (exactas.length === 1) {
    // con la red del link, la persona tiene que tener ese usuario en esa red; si no, se pregunta
    const p = exactas[0];
    if (red && !(p.cuentas || []).some(k => k.red === red && normU0(k.u) === h)) return { estado: 'ambiguo', candidatos: [p] };
    return { estado: 'encontrado', persona: p };
  }
  if (exactas.length > 1) return { estado: 'ambiguo', candidatos: ordenar(exactas, red) };
  const c = compacto(h);
  const parecidas = distintas(indice.usuarios
    .filter(x => (c && x.c === c) || (h.length >= 4 && x.u.startsWith(h))).map(x => x.p));
  if (!parecidas.length || parecidas.length > max) return { estado: 'no', parecidos: parecidas.length };
  return { estado: 'ambiguo', candidatos: ordenar(parecidas, red) };
};

/**
 * @typedef {{encontrados: {handle: string, red: string | null, persona: Persona}[],
 *   ambiguos: {handle: string, red: string | null, candidatos: Persona[]}[],
 *   no: {handle: string, crudo: string, red: string | null}[], cortos: {crudo: string}[], sinPerfil: {crudo: string}[],
 *   total: number}} Resueltos
 */

/**
 * Lo pegado, resuelto contra la base: los encontrados (una persona por handle, sin repetir
 * personas), los ambiguos con sus candidatas, los que no están, los links cortos de TikTok, que no traen
 * el usuario (S67: no se buscan ni se ofrecen para el alta), y los links que no son de un perfil (#5: tampoco).
 * Es lo que la vista pinta.
 * @param {unknown} texto
 * @param {readonly Persona[]} personas
 * @returns {Resueltos}
 */
export const resolverHandles = (texto, personas) => {
  const lista = parsearHandles(texto);
  const indice = indexarHandles(personas);
  /** @type {Resueltos} */
  const salida = { encontrados: [], ambiguos: [], no: [], cortos: [], sinPerfil: [], total: lista.length };
  const yaEncontradas = new Set();
  for (const { crudo, handle, red, corto, sinPerfil } of lista) {
    if (corto) { salida.cortos.push({ crudo }); continue; }
    if (sinPerfil) { salida.sinPerfil.push({ crudo }); continue; }
    const r = buscarHandle(handle, indice, { red });
    if (r.estado === 'encontrado') {
      if (yaEncontradas.has(r.persona.id)) continue;   // su usuario de Instagram y el de TikTok: una persona
      yaEncontradas.add(r.persona.id);
      salida.encontrados.push({ handle, red, persona: r.persona });
    } else if (r.estado === 'ambiguo') salida.ambiguos.push({ handle, red, candidatos: r.candidatos });
    else salida.no.push({ handle, crudo, red });
  }
  return salida;
};
