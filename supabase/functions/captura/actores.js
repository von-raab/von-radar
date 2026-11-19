// @ts-check
// S99 · Captura automática: los actores de Apify, en UN solo lugar (docs/captura-automatica.md §2). Cambiar de actor es
// cambiar una entrada y su fixture, no la función. S100 (historias) y S101 (perfiles) suman las suyas acá.
//
// **Ningún input lleva cookies ni la sesión de una cuenta** (§3): no hay dónde cargarlas y actores.test.js lo revisa en
// cada entrada. Los precios son de referencia (plan Free, verificados el 2026-11-17: el runbook los vuelve a mirar el
// día de activar); el gasto real lo pone Apify en cada corrida y lo limita `maxTotalChargeUsd` (topes.js).
import { mapearPostInstagram, mapearVideoTiktok, mapearPerfilInstagram, mapearPerfilTiktok } from './mapeo.js';
import { mapearHistoriaPrincipal, mapearHistoriaRespaldo } from './historias.js';

/** Posts de a 100 URLs por corrida (§5.4). */
export const LOTE_POSTS = 100;
/** Historias: una corrida con todos los usuarios, de a 500 como mucho (§5.4). */
export const LOTE_HISTORIAS = 500;
/** Historias por usuario que se aceptan de una corrida (el tope del respaldo; `maxItems` = usuarios × esto). */
export const HISTORIAS_POR_USUARIO = 25;
/** Perfiles: hasta 500 usuarios por corrida y por red a la semana (§5.4; S101). */
export const LOTE_PERFILES = 500;

/**
 * @typedef {{id: string, tipo: 'posts' | 'historias' | 'perfiles', red: 'INSTA' | 'TIK_TOK', precioPorMilUsd: number,
 *   minimoUsd: number, timeout: number, armarInput: (lista: string[]) => Record<string, unknown>,
 *   mapear: (item: unknown, o?: {divulgacion?: readonly string[]}) => any}} Actor
 *   (`mapear` da un Resultado de mapeo.js en los de posts, una Historia de historias.js en los de historias y un Perfil
 *   de mapeo.js en los de perfiles)
 */

/** @type {Readonly<Record<string, Actor>>} */
export const ACTORES = Object.freeze({
  // Posts y reels de Instagram por URL (con shortcode: /p/<código>/ o /reel/<código>/). Free US$2,70 por 1.000.
  posts_instagram: Object.freeze({
    id: 'apify/instagram-scraper', tipo: 'posts', red: 'INSTA', precioPorMilUsd: 2.7, minimoUsd: 0.1, timeout: 600,
    armarInput: urls => ({ directUrls: urls, resultsType: 'posts', resultsLimit: 1, addParentData: false }),
    mapear: mapearPostInstagram,
  }),
  // Videos de TikTok por URL larga (los cortos se resuelven antes). Free US$3,00 por 1.000 "incluye relacionados": por
  // eso scrapeRelatedVideos va en false.
  posts_tiktok: Object.freeze({
    id: 'clockworks/tiktok-video-scraper', tipo: 'posts', red: 'TIK_TOK', precioPorMilUsd: 3, minimoUsd: 0.1, timeout: 600,
    armarInput: urls => ({ postURLs: urls, scrapeRelatedVideos: false, shouldDownloadVideos: false, shouldDownloadCovers: false }),
    mapear: mapearVideoTiktok,
  }),
  // S100 · Historias (principal): sin login ni cookies; US$0,099 por corrida + US$2,80 por 1.000 usuarios revisados. En
  // el plan Free de Apify hay que pedirle acceso al autor por correo (runbook §11, paso 2). El mínimo cubre el cargo
  // fijo de la corrida.
  historias: Object.freeze({
    id: 'datavoyantlab/advanced-instagram-stories-scraper', tipo: 'historias', red: 'INSTA', precioPorMilUsd: 2.8,
    minimoUsd: 0.15, timeout: 900,
    armarInput: usuarios => ({ usernames: usuarios }),
    mapear: mapearHistoriaPrincipal,
  }),
  // S100 · Historias (respaldo, elegible en Ajustes): US$2,50 por 1.000 filas. En Free lee solo el primer perfil: pide
  // un plan pago. Sin `sessionCookies` (§3): solo historias, sin destacadas.
  historias_respaldo: Object.freeze({
    id: 'dami_studio/instagram-stories-scraper', tipo: 'historias', red: 'INSTA', precioPorMilUsd: 2.5, minimoUsd: 0.1,
    timeout: 900,
    armarInput: usuarios => ({ profiles: usuarios, mode: 'storiesOnly', includeHighlights: false,
      maxStoriesPerProfile: HISTORIAS_POR_USUARIO }),
    mapear: mapearHistoriaRespaldo,
  }),
  // S101 · Perfiles de Instagram por usuario. Free US$2,60 por 1.000. Sin includeAboutSection (pagado y no hace falta).
  perfiles_instagram: Object.freeze({
    id: 'apify/instagram-profile-scraper', tipo: 'perfiles', red: 'INSTA', precioPorMilUsd: 2.6, minimoUsd: 0.1, timeout: 900,
    armarInput: usuarios => ({ usernames: usuarios }),
    mapear: mapearPerfilInstagram,
  }),
  // S101 · Perfiles de TikTok: los conteos vienen en authorMeta del último video (un resultado por perfil). La Store
  // dice "desde US$1,00" y su FAQ "US$5 por 1.000": se presupuesta el peor.
  perfiles_tiktok: Object.freeze({
    id: 'clockworks/tiktok-profile-scraper', tipo: 'perfiles', red: 'TIK_TOK', precioPorMilUsd: 5, minimoUsd: 0.1, timeout: 900,
    armarInput: usuarios => ({ profiles: usuarios, resultsPerPage: 1, profileScrapeSections: ['videos'],
      shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadAvatars: false }),
    mapear: mapearPerfilTiktok,
  }),
});

/** El actor de posts de una red, o null. @param {string} red @returns {Actor | null} */
export const actorDePosts = red => (red === 'INSTA' ? ACTORES.posts_instagram : red === 'TIK_TOK' ? ACTORES.posts_tiktok : null);

/** El actor de historias que eligió Ajustes (captura_config.actor_historias); el principal si no se sabe. @param {unknown} cual */
export const actorDeHistorias = cual => (cual === 'respaldo' ? ACTORES.historias_respaldo : ACTORES.historias);

/** El actor de perfiles de una red, o null. @param {string} red @returns {Actor | null} */
export const actorDePerfiles = red => (red === 'INSTA' ? ACTORES.perfiles_instagram : red === 'TIK_TOK' ? ACTORES.perfiles_tiktok : null);

/** Por id ("usuario/actor"), o null. @param {string | null | undefined} id @returns {Actor | null} */
export const actorPorId = id => Object.values(ACTORES).find(a => a.id === id) || null;

/**
 * Una lista en lotes de `n`.
 * @template T @param {readonly T[]} lista @param {number} [n] @returns {T[][]}
 */
export const enLotes = (lista, n = LOTE_POSTS) => {
  /** @type {T[][]} */
  const out = [];
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n));
  return out;
};
