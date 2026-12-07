// S101: lo que traen los actores de perfiles → perfiles_metricas y cuentas.seg (docs/captura-automatica.md §2.1 y §9).
// Con los fixtures sintéticos (ningún dato real). Solo conteos: nunca biografía, foto, enlaces ni posts.
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { mapearPerfilInstagram, mapearPerfilTiktok, clavePerfil, filaPerfil, cambiosDeCuenta } from './mapeo.js';

const fixture = nombre => JSON.parse(readFileSync(new URL(`./fixtures/${nombre}`, import.meta.url), 'utf8'));
const IG = fixture('instagram-perfiles.json');
const TT = fixture('tiktok-perfiles.json');
const CAMPOS = ['clave', 'red', 'usuario', 'seguidores', 'siguiendo', 'publicaciones', 'verificada', 'privada'];

describe('perfiles de Instagram (apify/instagram-profile-scraper)', () => {
  test('seguidores, siguiendo, publicaciones, verificada y privada; nada más', () => {
    const r = mapearPerfilInstagram(IG[0]);
    expect(r).toEqual({ clave: 'INSTA:sintetica_01', red: 'INSTA', usuario: 'sintetica_01', seguidores: 12340,
      siguiendo: 512, publicaciones: 210, verificada: false, privada: false });
    expect(Object.keys(r).sort()).toEqual([...CAMPOS].sort());
    const texto = JSON.stringify(IG.map(x => mapearPerfilInstagram(x)));
    for (const prohibido of ['Biografía', 'example.com', 'SINT01reel', 'Sintética', 'fotos/']) expect(texto).not.toContain(prohibido);
  });
  test('una cuenta privada igual trae sus conteos; el usuario va en minúsculas', () => {
    expect(mapearPerfilInstagram(IG[1])).toMatchObject({ clave: 'INSTA:sintetica_02', seguidores: 3100, privada: true });
  });
  test('un conteo raro queda null, sin error', () => {
    expect(mapearPerfilInstagram(IG[2])).toMatchObject({ seguidores: 1250000, publicaciones: null, verificada: true });
  });
  test('NOT_FOUND o un ítem sin usuario → null', () => {
    expect(mapearPerfilInstagram(IG[3])).toBe(null);
    expect(mapearPerfilInstagram({ followersCount: 10 })).toBe(null);
    expect(mapearPerfilInstagram(null)).toBe(null);
  });
});

describe('perfiles de TikTok (clockworks/tiktok-profile-scraper)', () => {
  test('los conteos vienen en authorMeta del último video', () => {
    const r = mapearPerfilTiktok(TT[0]);
    expect(r).toEqual({ clave: 'TIK_TOK:sintetica_03', red: 'TIK_TOK', usuario: 'sintetica_03', seguidores: 20000,
      siguiendo: 150, publicaciones: 80, verificada: false, privada: false });
    const texto = JSON.stringify(TT.map(x => mapearPerfilTiktok(x)));
    for (const prohibido of ['Biografía', 'example.com', 'no se guarda', 'Sintética', '7300000000000000101']) expect(texto).not.toContain(prohibido);
  });
  test('sin videos (sin authorMeta), privada (PROFILE_PRIVATE) o NOT_FOUND → null: queda "sin dato"', () => {
    expect(mapearPerfilTiktok(TT[1])).toBe(null);
    expect(mapearPerfilTiktok(TT[2])).toBe(null);
    expect(mapearPerfilTiktok(TT[3])).toBe(null);
  });
});

describe('clavePerfil: con qué se cruza un resultado con su cuenta', () => {
  test('la red y el usuario normalizado', () => {
    expect(clavePerfil({ red: 'INSTA', usuario_norm: 'sintetica_01' })).toBe('INSTA:sintetica_01');
    expect(clavePerfil({ red: 'TIK_TOK', usuario_norm: '@Sintetica_03/' })).toBe('TIK_TOK:sintetica_03');
  });
});

describe('filaPerfil: una fila de perfiles_metricas', () => {
  test('con la cuenta, el día de la lectura y la corrida', () => {
    expect(filaPerfil(7, mapearPerfilInstagram(IG[1]), { fecha: '2026-11-16', capturaId: 41 })).toEqual({
      cuenta_id: 7, fecha: '2026-11-16', seguidores: 3100, siguiendo: 800, publicaciones: 45, verificada: false,
      privada: true, fuente: 'apify', captura_id: 41 });
  });
});

describe('cambiosDeCuenta: cuentas.seg solo si la lectura es más nueva', () => {
  const r = mapearPerfilInstagram(IG[0]);
  test('sin fecha anterior (lo que dejó el export), la lectura gana y anota de dónde y cuándo', () => {
    expect(cambiosDeCuenta({ seg: 11000, extra: { otra: 1 } }, r, '2026-11-16')).toEqual({
      seg: 12340, extra: { otra: 1, seg_fuente: 'apify', seg_fecha: '2026-11-16' } });
    expect(cambiosDeCuenta({ seg: 11000, extra: null }, r, '2026-11-16')).toEqual({
      seg: 12340, extra: { seg_fuente: 'apify', seg_fecha: '2026-11-16' } });
  });
  test('una lectura de Apify más vieja o del mismo día la reemplaza; un export más nuevo o del mismo día, no', () => {
    expect(cambiosDeCuenta({ seg: 1, extra: { seg_fuente: 'apify', seg_fecha: '2026-11-09' } }, r, '2026-11-16')?.seg).toBe(12340);
    expect(cambiosDeCuenta({ seg: 1, extra: { seg_fuente: 'apify', seg_fecha: '2026-11-16' } }, r, '2026-11-16')?.seg).toBe(12340);
    expect(cambiosDeCuenta({ seg: 1, extra: { seg_fuente: 'apify', seg_fecha: '2026-11-20' } }, r, '2026-11-16')).toBe(null);
    expect(cambiosDeCuenta({ seg: 1, extra: { seg_fuente: 'export', seg_fecha: '2026-11-16' } }, r, '2026-11-16')).toBe(null);
    expect(cambiosDeCuenta({ seg: 1, extra: { seg_fuente: 'export', seg_fecha: '2026-11-15' } }, r, '2026-11-16')?.seg).toBe(12340);
  });
  test('sin seguidores en la lectura, no se toca', () => {
    expect(cambiosDeCuenta({ seg: 1, extra: {} }, { ...r, seguidores: null }, '2026-11-16')).toBe(null);
  });
});
