// S101: de dónde y de cuándo son los seguidores de un creador, y cómo cambiaron (la ficha en B).
import { describe, test, expect } from 'vitest';
import { origenSeguidores, tendenciaSeguidores, trazoLinea, MAX_LECTURAS, fechaApify } from './seguidores.js';

const NOMBRES = { INSTA: 'Instagram', TIK_TOK: 'TikTok' };
const HOY = '2026-11-19';

describe('origenSeguidores', () => {
  test('una cuenta leída por Apify: "al 17 nov (Apify)"', () => {
    expect(origenSeguidores([{ red: 'INSTA', seg_fuente: 'apify', seg_fecha: '2026-11-17' }], { hoy: HOY, nombres: NOMBRES }))
      .toBe('al 17 nov (Apify)');
  });
  test('hoy y ayer se dicen así', () => {
    expect(origenSeguidores([{ red: 'INSTA', seg_fuente: 'apify', seg_fecha: HOY }], { hoy: HOY, nombres: NOMBRES })).toBe('hoy (Apify)');
    expect(origenSeguidores([{ red: 'INSTA', seg_fuente: 'apify', seg_fecha: '2026-11-18' }], { hoy: HOY, nombres: NOMBRES })).toBe('ayer (Apify)');
  });
  test('lo del export: con su fecha si la tiene; si no, solo "(export)"', () => {
    expect(origenSeguidores([{ red: 'INSTA', seg_fuente: 'export', seg_fecha: '2026-10-01' }], { hoy: HOY, nombres: NOMBRES }))
      .toBe('al 1 oct (export)');
    expect(origenSeguidores([{ red: 'INSTA' }], { hoy: HOY, nombres: NOMBRES })).toBe('(export)');
    expect(origenSeguidores([{ red: 'INSTA', seg_fuente: 'apify', seg_fecha: '2025-12-24' }], { hoy: HOY, nombres: NOMBRES }))
      .toBe('al 24 dic 2025 (Apify)');
  });
  test('varias cuentas iguales: una sola vez; distintas: por red', () => {
    const a = { red: 'INSTA', seg_fuente: 'apify', seg_fecha: '2026-11-17' };
    expect(origenSeguidores([a, { ...a, red: 'TIK_TOK' }], { hoy: HOY, nombres: NOMBRES })).toBe('al 17 nov (Apify)');
    expect(origenSeguidores([a, { red: 'TIK_TOK' }], { hoy: HOY, nombres: NOMBRES }))
      .toBe('Instagram al 17 nov (Apify) · TikTok (export)');
  });
  test('sin cuentas, null', () => {
    expect(origenSeguidores([], { hoy: HOY, nombres: NOMBRES })).toBe(null);
  });
  test('soloSiDifieren: null si todas dicen lo mismo (eso ya lo dice la línea de frescura de S94)', () => {
    const a = { red: 'INSTA', seg_fuente: 'apify', seg_fecha: '2026-11-17' };
    const o = { hoy: HOY, nombres: NOMBRES, soloSiDifieren: true };
    expect(origenSeguidores([a], o)).toBe(null);
    expect(origenSeguidores([a, { ...a, red: 'TIK_TOK' }], o)).toBe(null);
    expect(origenSeguidores([a, { red: 'TIK_TOK' }], o)).toBe('Instagram al 17 nov (Apify) · TikTok (export)');
  });
});

describe('fechaApify: la lectura de Apify más nueva de las cuentas de un creador', () => {
  test('la más nueva de las que dicen apify; las del export no cuentan', () => {
    expect(fechaApify([{ red: 'INSTA', seg_fuente: 'apify', seg_fecha: '2026-11-10' },
      { red: 'TIK_TOK', seg_fuente: 'apify', seg_fecha: '2026-11-17' },
      { red: 'YOUTUBE', seg_fuente: 'export', seg_fecha: '2026-11-18' }])).toBe('2026-11-17');
    expect(fechaApify([{ red: 'INSTA' }, { red: 'TIK_TOK', seg_fuente: 'apify', seg_fecha: 'no' }])).toBe(null);
    expect(fechaApify([])).toBe(null);
  });
});

describe('tendenciaSeguidores', () => {
  const l = (fecha, seguidores) => ({ fecha, seguidores });
  test('con una lectura o ninguna, null', () => {
    expect(tendenciaSeguidores([])).toBe(null);
    expect(tendenciaSeguidores([l('2026-11-16', 100)])).toBe(null);
    expect(tendenciaSeguidores([l('2026-11-16', 100), l('2026-11-09', null)])).toBe(null);
  });
  test('las últimas 8, de la más vieja a la más nueva, sin repetir días', () => {
    const lecturas = Array.from({ length: 12 }, (_, i) => l(`2026-${String(8 + Math.floor(i / 4)).padStart(2, '0')}-${String(1 + (i % 4) * 7).padStart(2, '0')}`, 1000 + i));
    const t = tendenciaSeguidores([...lecturas].reverse());
    expect(MAX_LECTURAS).toBe(8);
    expect(t.puntos).toHaveLength(8);
    expect(t.puntos[0]).toEqual(lecturas[4]);
    expect(t.puntos[7]).toEqual(lecturas[11]);
    expect(tendenciaSeguidores([l('2026-11-16', 100), l('2026-11-16', 120), l('2026-11-09', 90)]).puntos)
      .toEqual([l('2026-11-09', 90), l('2026-11-16', 100)]);
  });
  test('el texto: "subió 3 % en 2 meses", "bajó 1,5 % en 3 semanas", "se mantuvo en 10 días"', () => {
    expect(tendenciaSeguidores([l('2026-09-14', 10000), l('2026-11-16', 10300)]).texto).toBe('subió 3 % en 2 meses');
    expect(tendenciaSeguidores([l('2026-10-26', 20000), l('2026-11-16', 19700)]).texto).toBe('bajó 1,5 % en 3 semanas');
    expect(tendenciaSeguidores([l('2026-11-06', 20000), l('2026-11-16', 20020)]).texto).toBe('se mantuvo en 10 días');
    expect(tendenciaSeguidores([l('2026-11-09', 1000), l('2026-11-16', 1200)]).texto).toBe('subió 20 % en 1 semana');
    expect(tendenciaSeguidores([l('2026-10-17', 1000), l('2026-11-16', 990)]).texto).toBe('bajó 1 % en 1 mes');
  });
  test('desde 0 no hay porcentaje', () => {
    expect(tendenciaSeguidores([l('2026-11-09', 0), l('2026-11-16', 50)]).texto).toBe('subió en 1 semana');
  });
});

describe('trazoLinea: los puntos de la línea chica', () => {
  test('de izquierda a derecha, el más alto arriba, con un margen para el trazo', () => {
    expect(trazoLinea([10, 20, 15], { ancho: 100, alto: 20 })).toBe('1,19 50,1 99,10');
  });
  test('todo igual: una línea al medio', () => {
    expect(trazoLinea([5, 5], { ancho: 40, alto: 10 })).toBe('1,5 39,5');
  });
});
