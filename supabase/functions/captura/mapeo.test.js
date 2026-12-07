// S99: lo que trae cada actor de Apify → lo que se escribe en `piezas` (docs/captura-automatica.md §2.1 y §9). Con los
// fixtures sintéticos de fixtures/ (ningún dato real).
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { diaChile, claveDeLink, capturable, mapearPostInstagram, mapearVideoTiktok, cambiosDePieza, DIVULGACION_DEF, emvDesde }
  from './mapeo.js';
import { reconocerLink } from '../../../src/calculo/links.js';

const fixture = nombre => JSON.parse(readFileSync(new URL(`./fixtures/${nombre}`, import.meta.url), 'utf8'));
const IG = fixture('instagram-posts.json');
const TT = fixture('tiktok-videos.json');

describe('diaChile', () => {
  test('la fecha es el día en Chile, no el de UTC', () => {
    expect(diaChile('2026-11-02T02:30:00.000Z')).toBe('2026-11-01');   // 23:30 del 1 en Santiago (verano, UTC−3)
    expect(diaChile('2026-07-02T03:30:00.000Z')).toBe('2026-07-01');   // invierno, UTC−4
    expect(diaChile('2026-11-03T15:00:00.000Z')).toBe('2026-11-03');
  });
  test('sin fecha o con basura, null sin error', () => {
    expect(diaChile(undefined)).toBe(null);
    expect(diaChile('no es fecha')).toBe(null);
    expect(diaChile(1730000000)).toBe(null);
  });
});

describe('qué links se capturan', () => {
  test('la clave de una publicación: el shortcode de Instagram o el id del video de TikTok', () => {
    expect(claveDeLink('https://www.instagram.com/p/SINT02foto/')).toBe('ig:SINT02foto');
    expect(claveDeLink('https://www.instagram.com/reel/SINT01reel/?igsh=abc')).toBe('ig:SINT01reel');
    expect(claveDeLink('https://instagram.com/sintetica_01/reel/SINT01reel')).toBe('ig:SINT01reel');
    expect(claveDeLink('https://www.instagram.com/tv/SINT09tv/')).toBe('ig:SINT09tv');
    expect(claveDeLink('https://www.tiktok.com/@sintetica_03/video/7300000000000000001?lang=es')).toBe('tt:7300000000000000001');
    expect(claveDeLink('https://vm.tiktok.com/ZMsint01/')).toBe(null);   // corto: se resuelve antes
    expect(claveDeLink('https://www.youtube.com/watch?v=abc')).toBe(null);
  });
  const LINKS = [
    'https://www.instagram.com/p/SINT02foto/', 'https://www.instagram.com/reel/SINT01reel/',
    'https://www.instagram.com/reels/SINT01reel/', 'https://www.instagram.com/tv/SINT09tv/',
    'https://www.instagram.com/sintetica_01/p/SINT02foto/', 'https://www.instagram.com/stories/sintetica_01/123/',
    'https://www.instagram.com/sintetica_01/', 'https://www.tiktok.com/@sintetica_03/video/7300000000000000001',
    'https://www.tiktok.com/@sintetica_03/photo/7300000000000000009', 'https://www.tiktok.com/@sintetica_03',
    'https://vm.tiktok.com/ZMsint01/', 'https://vt.tiktok.com/ZSsint02/', 'https://www.tiktok.com/t/ZTsint03/',
    'https://www.youtube.com/shorts/abcDEF', 'https://x.com/sintetica_01/status/1', 'https://example.com/nota',
    'no es un link', '',
  ];
  test('coincide con reconocerLink del Radar: posts, reels e IGTV de Instagram y videos de TikTok', () => {
    for (const link of LINKS) {
      const r = reconocerLink(link);
      const esperado = r && ((r.red === 'INSTA' && ['post', 'reel', 'igtv'].includes(r.tipo))
        || (r.red === 'TIK_TOK' && r.tipo === 'video')) ? r.red : null;
      expect(capturable(link)?.red ?? null, link).toBe(esperado);
    }
  });
  test('los links cortos de TikTok se marcan para resolverlos antes', () => {
    expect(capturable('https://vm.tiktok.com/ZMsint01/')).toEqual({ red: 'TIK_TOK', corto: true });
    expect(capturable('https://www.tiktok.com/t/ZTsint03/')).toEqual({ red: 'TIK_TOK', corto: true });
    expect(capturable('https://www.tiktok.com/@sintetica_03/video/7300000000000000001')).toEqual({ red: 'TIK_TOK', corto: false });
  });
});

describe('Instagram (apify/instagram-scraper)', () => {
  const [reel, foto, carrusel, ocultos, error] = IG;
  test('un reel trae vistas (videoPlayCount antes que videoViewCount), likes y comentarios', () => {
    const r = mapearPostInstagram(reel);
    expect(r.clave).toBe('ig:SINT01reel');
    expect(r.cifras).toEqual({ impresiones: 52000, likes: 1200, comentarios: 45 });
    expect(r.fecha).toBe('2026-11-01');
    expect(r.captura).toEqual({});
  });
  test('una foto no trae vistas: no se toca `impresiones` (ni alcance ni compartidos, que no son públicos)', () => {
    const r = mapearPostInstagram(foto);
    expect(r.cifras).toEqual({ likes: 800, comentarios: 20 });
    expect('impresiones' in r.cifras).toBe(false);
  });
  test('likes ocultos (−1): no se tocan los likes y se anota likes_ocultos', () => {
    const r = mapearPostInstagram(ocultos);
    expect(r.cifras).toEqual({ comentarios: 7 });
    expect(r.captura).toEqual({ likes_ocultos: true });
  });
  test('un ítem con error no se mapea', () => {
    expect(mapearPostInstagram(error)).toBe(null);
    expect(mapearPostInstagram(null)).toBe(null);
    expect(mapearPostInstagram({})).toBe(null);
  });
  test('campos que faltan quedan fuera (null), sin error', () => {
    const r = mapearPostInstagram({ shortCode: 'SINT07solo' });
    expect(r).toEqual({ clave: 'ig:SINT07solo', cifras: {}, fecha: null, captura: {}, texto: null });
    const raro = mapearPostInstagram({ url: 'https://www.instagram.com/p/SINT08raro/', likesCount: 'muchos', commentsCount: null,
      videoPlayCount: Number.NaN, hashtags: 'no-es-lista', timestamp: 'ayer' });
    expect(raro.cifras).toEqual({});
    expect(raro.fecha).toBe(null);
  });
  test('extra.texto: hashtags y menciones en minúsculas y sin #/@, nunca el caption', () => {
    const r = mapearPostInstagram(reel);
    expect(r.texto).toEqual({ hashtags: ['marcaficticia', 'verano'], menciones: ['marca_ficticia'], divulga: false });
    expect(JSON.stringify(r)).not.toContain('rutina');
    expect(JSON.stringify(mapearPostInstagram(foto))).not.toContain('parque');
  });
  test('divulga: la marca de colaboración pagada, un hashtag de divulgación o "colaboración pagada" en el texto', () => {
    expect(mapearPostInstagram(carrusel).texto.divulga).toBe(true);                    // isSponsored
    expect(mapearPostInstagram({ ...carrusel, isSponsored: undefined }).texto.divulga).toBe(true);   // #publi
    expect(mapearPostInstagram(foto).texto.divulga).toBe(true);                        // "colaboración pagada"
    expect(mapearPostInstagram({ shortCode: 'X1', caption: 'Hola #Publicidad' }).texto.divulga).toBe(true);
    expect(mapearPostInstagram({ shortCode: 'X2', caption: 'sin nada' }).texto.divulga).toBe(false);
    expect(mapearPostInstagram({ shortCode: 'X3', paidPartnership: true }).texto.divulga).toBe(true);
    // los hashtags de Ajustes (cfg.divulgacion de S94) mandan sobre los de por defecto
    expect(mapearPostInstagram({ shortCode: 'X4', hashtags: ['canje'] }, { divulgacion: ['canje'] }).texto.divulga).toBe(true);
    expect(DIVULGACION_DEF).toContain('publicidad');
  });
  test('hashtags hasta 30 y menciones hasta 20', () => {
    const r = mapearPostInstagram({ shortCode: 'X5', hashtags: Array.from({ length: 40 }, (_, i) => `h${i}`),
      mentions: Array.from({ length: 25 }, (_, i) => `m${i}`) });
    expect(r.texto.hashtags).toHaveLength(30);
    expect(r.texto.menciones).toHaveLength(20);
  });
});

describe('TikTok (clockworks/tiktok-video-scraper)', () => {
  const [anuncio, sinCompartidos, privado] = TT;
  test('vistas, likes, comentarios, compartidos y guardados; isAd → divulga', () => {
    const r = mapearVideoTiktok(anuncio);
    expect(r.clave).toBe('tt:7300000000000000001');
    expect(r.cifras).toEqual({ impresiones: 80000, likes: 4000, comentarios: 120, compartidos: 60 });
    expect(r.captura).toEqual({ guardados: 300 });
    expect(r.fecha).toBe('2026-11-05');
    expect(r.texto).toEqual({ hashtags: ['marcaficticia'], menciones: ['marca_ficticia'], divulga: true });
  });
  test('sin shareCount no se tocan los compartidos; la fecha es la de Chile', () => {
    const r = mapearVideoTiktok(sinCompartidos);
    expect(r.cifras).toEqual({ impresiones: 1500, likes: 90, comentarios: 4 });
    expect(r.fecha).toBe('2026-11-05');
    expect(r.texto.divulga).toBe(true);   // "Colaboración pagada" en el texto
    expect(JSON.stringify(r)).not.toContain('marca ficticia');
  });
  test('un video privado o con error no se mapea', () => {
    expect(mapearVideoTiktok(privado)).toBe(null);
  });
});

describe('cambiosDePieza: lo que se escribe en una pieza', () => {
  const emvDe = imp => imp * 2;
  const base = { id: 7, persona_id: 'p1', red: 'INSTA', fecha: null, impresiones: 9000, alcance: 4000, likes: 300,
    comentarios: null, compartidos: 12, er: null, emv: null, extra: { nota_equipo: 'x', texto: { hashtags: ['viejo'] } } };
  const opciones = { capturaId: 41, actor: 'apify/instagram-scraper', hoy: '2026-11-17', seguidores: 10000, emvDe };
  test('una cifra que el actor no trae no pisa la que había (a mano o del export)', () => {
    const r = mapearPostInstagram(IG[1]);   // foto: likes y comentarios
    const c = cambiosDePieza(base, r, opciones);
    expect(c.likes).toBe(800);
    expect(c.comentarios).toBe(20);
    expect('impresiones' in c).toBe(false);
    expect('alcance' in c).toBe(false);
    expect('compartidos' in c).toBe(false);
    // ER sobre lo que queda: (800 + 20 + 12) / 10000; EMV con las impresiones que ya tenía
    expect(c.er).toBeCloseTo(0.0832);
    expect(c.emv).toBe(18000);
  });
  test('la fecha solo si estaba vacía', () => {
    const r = mapearPostInstagram(IG[0]);
    expect(cambiosDePieza(base, r, opciones).fecha).toBe('2026-11-01');
    expect('fecha' in cambiosDePieza({ ...base, fecha: '2026-10-30' }, r, opciones)).toBe(false);
  });
  test('extra: conserva lo del equipo, anota de dónde y cuándo, y reemplaza el texto', () => {
    const c = cambiosDePieza(base, mapearPostInstagram(IG[3]), opciones);
    expect(c.extra).toEqual({ nota_equipo: 'x', texto: { hashtags: ['viejo'] },
      captura: { fecha: '2026-11-17', captura_id: 41, actor: 'apify/instagram-scraper', likes_ocultos: true } });
    const t = cambiosDePieza(base, mapearVideoTiktok(TT[0]), { ...opciones, actor: 'clockworks/tiktok-video-scraper' });
    expect(t.extra.captura).toEqual({ fecha: '2026-11-17', captura_id: 41, actor: 'clockworks/tiktok-video-scraper', guardados: 300 });
    expect(t.extra.texto.divulga).toBe(true);
  });
  test('sin seguidores, el ER va sobre el alcance (la regla del Radar)', () => {
    const c = cambiosDePieza(base, mapearPostInstagram(IG[1]), { ...opciones, seguidores: null });
    expect(c.er).toBeCloseTo(832 / 4000);
  });
});

describe('emvDesde: el EMV con la fórmula y el valor por impresión del equipo (config_equipo)', () => {
  test('la fórmula guardada y cfg.emv_imp', () => {
    expect(emvDesde({ formulas: { emv: 'impresiones * emv_imp / 2' }, cfg: { emv_imp: 4 }, bench: { emv_imp: 9 } })(1000)).toBe(2000);
  });
  test('sin fórmula guardada, la de siempre; sin emv_imp guardado (o fuera de rango), el medido', () => {
    expect(emvDesde({ formulas: {}, cfg: {}, bench: { emv_imp: 3 } })(100)).toBe(300);
    expect(emvDesde({ formulas: {}, cfg: { emv_imp: 999999 }, bench: { emv_imp: 3 } })(100)).toBe(300);
    expect(emvDesde(null)(100)).toBe(0);
  });
  test('una fórmula que no se entiende vuelve a la de siempre (como formCalc del Radar)', () => {
    expect(emvDesde({ formulas: { emv: 'impresiones * nada' }, cfg: { emv_imp: 2 } })(10)).toBe(20);
  });
});
