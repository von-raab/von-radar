// El brief de Crear campaña v2 (S36): fechas obligatorias, keywords normalizadas y lo que va a
// campanas.extra. Todo inventado.
import { describe, test, expect } from 'vitest';
import { PLATAFORMAS, FORMATOS, fechaISOValida, validarFechas, normKeyword, agregarKeyword,
  keywordsUsadas, extraBrief } from './brief.js';

describe('validarFechas', () => {
  test('las dos fechas bien y el término después del inicio', () => {
    expect(validarFechas('2026-11-02', '2026-11-30')).toEqual({ ok: true, desde: '2026-11-02', hasta: '2026-11-30' });
  });
  test('el mismo día vale (una campaña de un día)', () => {
    expect(validarFechas('2026-11-02', '2026-11-02').ok).toBe(true);
  });
  test('sin inicio, falla por el inicio; sin término, por el término', () => {
    expect(validarFechas('', '2026-11-30')).toMatchObject({ ok: false, campo: 'desde' });
    expect(validarFechas(undefined, '2026-11-30')).toMatchObject({ ok: false, campo: 'desde' });
    expect(validarFechas('2026-11-02', '')).toMatchObject({ ok: false, campo: 'hasta' });
    expect(validarFechas('2026-11-02', null)).toMatchObject({ ok: false, campo: 'hasta' });
  });
  test('el término antes del inicio falla por el término, con un mensaje que lo dice', () => {
    const r = validarFechas('2026-11-30', '2026-11-02');
    expect(r).toMatchObject({ ok: false, campo: 'hasta' });
    expect(r.ok === false && r.error).toMatch(/término/);
  });
  test('una fecha que no existe o con otro formato no pasa', () => {
    expect(fechaISOValida('2026-02-31')).toBe(false);
    expect(fechaISOValida('02-11-2026')).toBe(false);
    expect(fechaISOValida('2026-11-2')).toBe(false);
    expect(fechaISOValida('2026-11-02')).toBe(true);
    expect(validarFechas('2026-02-31', '2026-03-01')).toMatchObject({ ok: false, campo: 'desde' });
  });
});

describe('keywords', () => {
  test('normKeyword recorta, junta espacios, saca el # y pasa a minúsculas', () => {
    expect(normKeyword('  #Skin   Care ')).toBe('skin care');
    expect(normKeyword('VERANO')).toBe('verano');
    expect(normKeyword('#')).toBe('');
    expect(normKeyword(null)).toBe('');
  });
  test('agregarKeyword no repite (ni con otra mayúscula) ni agrega vacías', () => {
    expect(agregarKeyword([], 'Verano')).toEqual(['verano']);
    expect(agregarKeyword(['verano'], 'VERANO ')).toEqual(['verano']);
    expect(agregarKeyword(['verano'], '   ')).toEqual(['verano']);
    expect(agregarKeyword(['verano'], 'playa')).toEqual(['verano', 'playa']);
  });
  test('keywordsUsadas junta las de todas las campañas, de la más repetida a la menos', () => {
    const camps = [
      { keywords: ['verano', 'Playa'] },
      { keywords: ['playa', 'sol', 'playa'] },     // repetida dentro de la misma campaña cuenta una vez
      { keywords: 'no es una lista' },
      {},
      { keywords: ['agua', 'sol'] },
    ];
    expect(keywordsUsadas(camps)).toEqual(['playa', 'sol', 'agua', 'verano']);
  });
});

describe('extraBrief', () => {
  test('deja solo plataformas y formatos conocidos, en el orden de las listas y sin repetir', () => {
    expect(extraBrief({ plataformas: ['TIK_TOK', 'INSTA', 'TIK_TOK', 'FACEBOOK'], formatos: ['Story', 'Reel', 'Meme'],
      keywords: ['Sol', 'sol', '#playa'] }))
      .toEqual({ plataformas: ['INSTA', 'TIK_TOK'], formatos: ['Reel', 'Story'], keywords: ['sol', 'playa'] });
  });
  test('sin nada, las tres claves igual están, vacías', () => {
    expect(extraBrief({})).toEqual({ plataformas: [], formatos: [], keywords: [] });
  });
  test('las listas del brief son las del PRD', () => {
    expect(PLATAFORMAS).toEqual(['INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET']);
    expect(FORMATOS).toEqual(['Reel', 'Post', 'Carrusel', 'Story', 'Video TikTok', 'Live', 'Short']);
  });
});
