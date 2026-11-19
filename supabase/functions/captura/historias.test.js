// S100: las historias de Instagram (docs/captura-automatica.md §2.1, §5.4 y §10). Lo puro: los dos actores dan la misma
// forma interna, qué historia coincide con qué campaña, qué imagen se baja y a quién se le piden. Con los fixtures
// sintéticos de fixtures/ (ningún dato real).
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { mapearHistoriaPrincipal, mapearHistoriaRespaldo, coincideCampana, elegirCampana, elegirImagen,
  pedidoHistorias, rutaImagen, linkHistoria } from './historias.js';

const fixture = nombre => JSON.parse(readFileSync(new URL(`./fixtures/${nombre}`, import.meta.url), 'utf8'));
const PRINCIPAL = fixture('historias-principal.json');
const RESPALDO = fixture('historias-respaldo.json');

const CAMPANA = { id: 'c1', cliente: 'Marca Ficticia', extra: { keywords: ['Verano Ficticio'], cuentas_marca: ['@Marca_Ficticia'] } };

describe('mapear: los dos actores dan la misma forma', () => {
  const p = PRINCIPAL.map(x => mapearHistoriaPrincipal(x));
  const r = RESPALDO.map(x => mapearHistoriaRespaldo(x));
  test('un ítem con error no es una historia', () => {
    expect(p.at(-1)).toBe(null);
    expect(r.at(-1)).toBe(null);
    expect(mapearHistoriaPrincipal(null)).toBe(null);
    expect(mapearHistoriaRespaldo('x')).toBe(null);
  });
  test('id, usuario, fechas y tipo', () => {
    expect(p[0]).toMatchObject({ storyId: '3500000000000000001', usuario: 'sintetica_01', publicadaEn: '2026-11-17T20:06:40.000Z',
      venceEn: '2026-11-18T20:06:40.000Z', tipo: 'imagen' });
    expect(p[5].tipo).toBe('video');
    expect(r[5].tipo).toBe('video');
    expect(p[6].publicadaEn).toBe(null);   // sin taken_at: se guarda igual
    expect(r[6].publicadaEn).toBe(null);
  });
  test('menciones, hashtags y dominios de los enlaces, iguales en los dos', () => {
    const sinImagen = h => ({ ...h, imagenUrl: undefined });
    for (let i = 0; i < 7; i++) expect(sinImagen(r[i]), `historia ${i + 1}`).toEqual(sinImagen(p[i]));
    expect(p[0].menciones).toEqual(['marca_ficticia', 'otra_cuenta_sintetica']);
    expect(p[1].hashtags).toEqual(['veranoficticio']);
    expect(p[2].dominios).toEqual(['tienda.marcaficticia.example.com']);   // solo el dominio, nunca la URL entera
    expect(p[3].pagada).toBe(true);
  });
  test('la imagen: la más chica de al menos 480 px; el respaldo trae una sola', () => {
    expect(p[0].imagenUrl).toBe('https://example.com/historias/sint01-480.jpg');
    expect(p[1].imagenUrl).toBe('https://example.com/historias/sint02-640.jpg');
    expect(p[5].imagenUrl).toBe('https://example.com/historias/sint06-portada.jpg');   // de un video, la portada (no el video)
    expect(r[0].imagenUrl).toBe('https://example.com/historias/sint01-720.jpg');
  });
  test('un ítem sin id o sin usuario no sirve', () => {
    expect(mapearHistoriaPrincipal({ user: { username: 'sintetica_01' } })).toBe(null);
    expect(mapearHistoriaRespaldo({ storyId: '1' })).toBe(null);
    expect(mapearHistoriaRespaldo({ storyId: '../1', username: 'sintetica_01' })).toBe(null);
  });
});

describe('elegirImagen', () => {
  test('la más chica de al menos 480 px; si ninguna llega, la más grande; solo https', () => {
    expect(elegirImagen([{ width: 1080, url: 'https://example.com/a' }, { width: 500, url: 'https://example.com/b' },
      { width: 300, url: 'https://example.com/c' }])).toBe('https://example.com/b');
    expect(elegirImagen([{ width: 300, url: 'https://example.com/c' }, { width: 400, url: 'https://example.com/d' }])).toBe('https://example.com/d');
    expect(elegirImagen([{ width: 600, url: 'http://example.com/e' }])).toBe(null);
    expect(elegirImagen(undefined)).toBe(null);
  });
});

describe('coincideCampana', () => {
  const h = PRINCIPAL.map(x => mapearHistoriaPrincipal(x));
  test('menciona una cuenta de la marca (extra.cuentas_marca de S94)', () => {
    expect(coincideCampana(h[0], CAMPANA)).toEqual({ menciona_marca: true, hashtag_campana: false, enlace_campana: false, pagada: false });
  });
  test('usa un hashtag de la campaña (las keywords, sin espacios ni tildes)', () => {
    expect(coincideCampana(h[1], CAMPANA)).toMatchObject({ hashtag_campana: true });
    expect(coincideCampana(h[6], CAMPANA)).toMatchObject({ hashtag_campana: true });
  });
  test('tiene un enlace al dominio de la marca', () => {
    expect(coincideCampana(h[2], CAMPANA)).toMatchObject({ enlace_campana: true });
    expect(coincideCampana(h[2], { id: 'c9', cliente: null, extra: { dominios: ['marcaficticia.example.com'] } }))
      .toMatchObject({ enlace_campana: true });
  });
  test('viene marcada como colaboración pagada', () => {
    expect(coincideCampana(h[3], CAMPANA)).toEqual({ menciona_marca: false, hashtag_campana: false, enlace_campana: false, pagada: true });
  });
  test('sin S94 (sin cuentas_marca), la marca sale del nombre del cliente', () => {
    expect(coincideCampana(h[0], { id: 'c1', cliente: 'Marca Ficticia', extra: {} })).toMatchObject({ menciona_marca: true });
  });
  test('una que no coincide → null', () => {
    expect(coincideCampana(h[4], CAMPANA)).toBe(null);
    expect(coincideCampana(h[0], { id: 'c2', cliente: 'Otra', extra: { keywords: [] } })).toBe(null);
  });
  test('un nombre corto no hace calzar cualquier dominio', () => {
    expect(coincideCampana({ ...h[4], dominios: ['www.ab.example.org'] }, { id: 'c3', cliente: 'AB', extra: {} })).toBe(null);
  });
});

describe('elegirCampana', () => {
  const h = PRINCIPAL.map(x => mapearHistoriaPrincipal(x));
  const OTRA = { id: 'c2', cliente: 'Otra Marca', extra: { keywords: ['lunes'] } };
  test('la campaña con más señales; con empate, la primera de la lista', () => {
    expect(elegirCampana(h[0], [OTRA, CAMPANA])).toMatchObject({ campana: CAMPANA, coincide: { menciona_marca: true } });
    expect(elegirCampana(h[4], [CAMPANA, OTRA])).toMatchObject({ campana: OTRA });
    expect(elegirCampana(h[3], [OTRA, CAMPANA]).campana).toBe(OTRA);   // solo "pagada": calza con las dos
  });
  test('ninguna → null', () => {
    expect(elegirCampana(h[4], [CAMPANA])).toBe(null);
    expect(elegirCampana(h[0], [])).toBe(null);
  });
});

describe('pedidoHistorias: a quién se le piden', () => {
  const campanas = [{ id: 'c1' }, { id: 'c2' }];
  const creadores = [
    { campana_id: 'c1', persona_id: 'p1', activado: null, estado: 'acepto' },
    { campana_id: 'c1', persona_id: 'p2', activado: null, estado: 'publico' },
    { campana_id: 'c1', persona_id: 'p3', activado: null, estado: 'invitado' },
    { campana_id: 'c1', persona_id: 'p4', activado: true, estado: 'rechazo' },
    { campana_id: 'c2', persona_id: 'p1', activado: null, estado: 'acepto' },     // en dos campañas
    { campana_id: 'c2', persona_id: 'p5', activado: true, estado: null },         // el export dice que publicó
    { campana_id: 'c2', persona_id: 'p6', activado: null, estado: 'acepto' },     // sin Instagram
    { campana_id: 'c9', persona_id: 'p7', activado: null, estado: 'acepto' },     // campaña que no está activa
  ];
  const cuentas = [
    { id: 11, persona_id: 'p1', red: 'INSTA', usuario_norm: 'sintetica_01' },
    { id: 12, persona_id: 'p2', red: 'INSTA', usuario_norm: 'sintetica_02' },
    { id: 13, persona_id: 'p3', red: 'INSTA', usuario_norm: 'sintetica_03' },
    { id: 15, persona_id: 'p5', red: 'INSTA', usuario_norm: 'sintetica_05' },
    { id: 16, persona_id: 'p6', red: 'TIK_TOK', usuario_norm: 'sintetica_06' },
    { id: 17, persona_id: 'p7', red: 'INSTA', usuario_norm: 'sintetica_07' },
  ];
  test('Aceptó o Publicó en campañas activas, con Instagram, sin repetir', () => {
    const r = pedidoHistorias({ campanas, creadores, cuentas });
    expect(r.usuarios).toEqual(['sintetica_01', 'sintetica_02', 'sintetica_05']);
    expect(r.cuentas).toEqual({ 11: ['c1', 'c2'], 12: ['c1'], 15: ['c2'] });
    expect(r.porCampana).toEqual({ c1: 2, c2: 2 });
  });
  test('sin nadie → vacío', () => {
    expect(pedidoHistorias({ campanas, creadores: [], cuentas })).toEqual({ usuarios: [], cuentas: {}, porCampana: {} });
  });
  test('un usuario raro no se pide', () => {
    const r = pedidoHistorias({ campanas, creadores: creadores.slice(0, 1),
      cuentas: [{ id: 11, persona_id: 'p1', red: 'INSTA', usuario_norm: 'no vale/../' }] });
    expect(r.usuarios).toEqual([]);
  });
});

describe('ruta y link', () => {
  test('la imagen va en <campaña>/<persona>/<id>.jpg; con ids raros, ninguna', () => {
    expect(rutaImagen('c1', 'p1', '3500000000000000001')).toBe('c1/p1/3500000000000000001.jpg');
    expect(rutaImagen('c1', 'p/../x', '1')).toBe(null);
    // los ids de personas del Radar llevan `:` y a veces `.` (el origen y el usuario): sirven
    expect(rutaImagen('c1', 'lefty:sintetica.01', '1')).toBe('c1/lefty:sintetica.01/1.jpg');
    expect(rutaImagen('c1', '..', '1')).toBe(null);
    expect(rutaImagen('c1', 'a..b', '1')).toBe(null);
    expect(rutaImagen('c1', '.oculto', '1')).toBe(null);
    expect(rutaImagen('', 'p1', '1')).toBe(null);
  });
  test('el link de la pieza', () => {
    expect(linkHistoria('sintetica_01', '3500000000000000001')).toBe('https://www.instagram.com/stories/sintetica_01/3500000000000000001/');
  });
});
