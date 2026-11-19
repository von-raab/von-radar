// @ts-check
// S99 · Captura automática: los actores de Apify, en UN solo lugar (docs/captura-automatica.md §2). Cambiar de actor es
// cambiar una entrada y su fixture, no la función. S100 (historias) y S101 (perfiles) suman las suyas acá.
//
// **Ningún input lleva cookies ni la sesión de una cuenta** (§3): no hay dónde cargarlas y actores.test.js lo revisa en
// cada entrada. Los precios son de referencia (plan Free, verificados el 2026-11-17: el runbook los vuelve a mirar el
// día de activar); el gasto real lo pone Apify en cada corrida y lo limita `maxTotalChargeUsd` (topes.js).
import { mapearPostInstagram, mapearVideoTiktok } from './mapeo.js';

/** Posts de a 100 URLs por corrida (§5.4). */
export const LOTE_POSTS = 100;

/**
 * @typedef {{id: string, tipo: 'posts' | 'historias' | 'perfiles', red: 'INSTA' | 'TIK_TOK', precioPorMilUsd: number,
 *   minimoUsd: number, timeout: number, armarInput: (lista: string[]) => Record<string, unknown>,
 *   mapear: (item: unknown, o?: {divulgacion?: readonly string[]}) => import('./mapeo.js').Resultado | null}} Actor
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
});

/** El actor de posts de una red, o null. @param {string} red @returns {Actor | null} */
export const actorDePosts = red => (red === 'INSTA' ? ACTORES.posts_instagram : red === 'TIK_TOK' ? ACTORES.posts_tiktok : null);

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
