// S99: los actores de Apify y lo que se les manda (docs/captura-automatica.md §2). Nunca con la sesión ni las cookies de
// una cuenta (§3): el diseño no tiene dónde cargarlas y este test lo revisa en cada actor, también en los que sumen
// S100 y S101.
import { describe, test, expect } from 'vitest';
import { ACTORES, actorDePosts, actorDeHistorias, actorDePerfiles, enLotes, LOTE_POSTS, LOTE_PERFILES } from './actores.js';

const PROHIBIDO = /cookie|session|sessionid|login|password|contrase|token/i;
/** Todas las llaves y textos de un objeto, a cualquier profundidad. */
const todo = (x, out = []) => {
  if (Array.isArray(x)) x.forEach(v => todo(v, out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { out.push(k); todo(v, out); }
  else if (typeof x === 'string') out.push(x);
  return out;
};
const MUESTRA = ['https://www.instagram.com/p/SINT02foto/', 'https://www.tiktok.com/@sintetica_03/video/7300000000000000001', 'sintetica_01'];

describe('ACTORES', () => {
  test('ningún input lleva sessionCookies, cookies, sessionid ni nada de una sesión', () => {
    expect(Object.keys(ACTORES).length).toBeGreaterThan(0);
    for (const [nombre, a] of Object.entries(ACTORES)) {
      const input = a.armarInput(MUESTRA);
      for (const k of todo(input)) {
        if (MUESTRA.includes(k)) continue;
        expect(k, `${nombre}: ${k}`).not.toMatch(PROHIBIDO);
      }
      expect(input).not.toHaveProperty('sessionCookies');
      expect(input).not.toHaveProperty('cookies');
      expect(input).not.toHaveProperty('sessionid');
    }
  });
  test('cada actor tiene id "usuario/actor", tipo, precio de referencia, mínimo, tiempo y mapeo', () => {
    for (const a of Object.values(ACTORES)) {
      expect(a.id).toMatch(/^[a-z0-9_-]+\/[a-z0-9_-]+$/);
      expect(['posts', 'historias', 'perfiles']).toContain(a.tipo);
      expect(a.precioPorMilUsd).toBeGreaterThan(0);
      expect(a.minimoUsd).toBeGreaterThanOrEqual(0.1);
      expect(a.timeout).toBeGreaterThan(0);
      expect(typeof a.mapear).toBe('function');
    }
  });
  test('posts de Instagram: apify/instagram-scraper por URL directa, un resultado por URL', () => {
    const a = ACTORES.posts_instagram;
    expect(a.id).toBe('apify/instagram-scraper');
    expect(a.armarInput(['https://www.instagram.com/reel/SINT01reel/'])).toEqual({
      directUrls: ['https://www.instagram.com/reel/SINT01reel/'], resultsType: 'posts', resultsLimit: 1, addParentData: false,
    });
    expect(a.timeout).toBe(600);
  });
  test('videos de TikTok: clockworks/tiktok-video-scraper sin relacionados ni descargas', () => {
    const a = ACTORES.posts_tiktok;
    expect(a.id).toBe('clockworks/tiktok-video-scraper');
    const input = a.armarInput(['https://www.tiktok.com/@sintetica_03/video/7300000000000000001']);
    expect(input.scrapeRelatedVideos).toBe(false);
    expect(input.shouldDownloadVideos).toBe(false);
    expect(input.shouldDownloadCovers).toBe(false);
    expect(input.postURLs).toEqual(['https://www.tiktok.com/@sintetica_03/video/7300000000000000001']);
  });
  test('actorDePosts elige por red', () => {
    expect(actorDePosts('INSTA')).toBe(ACTORES.posts_instagram);
    expect(actorDePosts('TIK_TOK')).toBe(ACTORES.posts_tiktok);
    expect(actorDePosts('YOUTUBE')).toBe(null);
  });
});

describe('perfiles (S101)', () => {
  test('Instagram: apify/instagram-profile-scraper con los usuarios, sin includeAboutSection (es pagado)', () => {
    const a = ACTORES.perfiles_instagram;
    expect(a).toMatchObject({ id: 'apify/instagram-profile-scraper', tipo: 'perfiles', red: 'INSTA', precioPorMilUsd: 2.6, timeout: 900 });
    expect(a.armarInput(['sintetica_01', 'sintetica_02'])).toEqual({ usernames: ['sintetica_01', 'sintetica_02'] });
  });
  test('TikTok: clockworks/tiktok-profile-scraper, un video por perfil y sin descargas; presupuestado a US$5 por 1.000', () => {
    const a = ACTORES.perfiles_tiktok;
    expect(a).toMatchObject({ id: 'clockworks/tiktok-profile-scraper', tipo: 'perfiles', red: 'TIK_TOK', precioPorMilUsd: 5, timeout: 900 });
    expect(a.armarInput(['sintetica_03'])).toEqual({ profiles: ['sintetica_03'], resultsPerPage: 1,
      profileScrapeSections: ['videos'], shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadAvatars: false });
  });
  test('actorDePerfiles elige por red; hasta 500 usuarios por corrida', () => {
    expect(actorDePerfiles('INSTA')).toBe(ACTORES.perfiles_instagram);
    expect(actorDePerfiles('TIK_TOK')).toBe(ACTORES.perfiles_tiktok);
    expect(actorDePerfiles('YOUTUBE')).toBe(null);
    expect(LOTE_PERFILES).toBe(500);
  });
});

describe('enLotes', () => {
  test('de a 100 URLs por corrida', () => {
    expect(LOTE_POSTS).toBe(100);
    const l = Array.from({ length: 250 }, (_, i) => i);
    expect(enLotes(l).map(x => x.length)).toEqual([100, 100, 50]);
    expect(enLotes([])).toEqual([]);
    expect(enLotes([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  });
});

describe('historias (S100)', () => {
  test('principal: datavoyantlab, solo los usuarios; respaldo: dami_studio, solo historias y sin cookies', () => {
    expect(ACTORES.historias.id).toBe('datavoyantlab/advanced-instagram-stories-scraper');
    expect(ACTORES.historias.armarInput(['sintetica_01'])).toEqual({ usernames: ['sintetica_01'] });
    expect(ACTORES.historias_respaldo.id).toBe('dami_studio/instagram-stories-scraper');
    expect(ACTORES.historias_respaldo.armarInput(['sintetica_01'])).toEqual({ profiles: ['sintetica_01'], mode: 'storiesOnly',
      includeHighlights: false, maxStoriesPerProfile: 25 });
    for (const a of [ACTORES.historias, ACTORES.historias_respaldo]) {
      expect(a.tipo).toBe('historias');
      expect(a.timeout).toBe(900);
    }
  });
  test('actorDeHistorias elige por captura_config.actor_historias (principal si no se sabe)', () => {
    expect(actorDeHistorias('principal')).toBe(ACTORES.historias);
    expect(actorDeHistorias('respaldo')).toBe(ACTORES.historias_respaldo);
    expect(actorDeHistorias(undefined)).toBe(ACTORES.historias);
  });
  test('cada uno mapea a la misma forma', () => {
    const p = ACTORES.historias.mapear({ pk: '1', user: { username: 'sintetica_01' }, media_type: 1 });
    const r = ACTORES.historias_respaldo.mapear({ storyId: '1', username: 'sintetica_01', mediaType: 'image' });
    expect(p).toEqual(r);
  });
});
