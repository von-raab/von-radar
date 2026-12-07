// El brief de Crear campaña v2 (S36): fechas obligatorias, keywords normalizadas y lo que va a
// campanas.extra. Todo inventado.
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { PLATAFORMAS, FORMATOS, fechaISOValida, validarFechas, normKeyword, agregarKeyword,
  keywordsUsadas, extraBrief, QUE_MAX, QUE_LARGO, listaQue, textoQue, validarQue, PORQUE_MAX, limpiarPorque,
  juntarPorque, VARIANTES_MAX, OPCIONES_MAX, OPCION_LARGO, validarVariantes, textoVariantes, limpiarVariantes,
  variantesTexto, slugCamp } from './brief.js';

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

// E2E reportes-campanas "en una zona horaria por delante de UTC": con el aparato en UTC+12 o más, el mediodía local
// del día ya es el día anterior en UTC, y toda fecha salía inválida ("Falta la fecha de inicio"): Crear campaña no creaba.
describe('fechaISOValida con el aparato por delante de UTC', () => {
  let antes;
  beforeAll(() => { antes = process.env.TZ; process.env.TZ = 'Pacific/Kiritimati'; });   // UTC+14
  afterAll(() => { if (antes === undefined) delete process.env.TZ; else process.env.TZ = antes; });
  test('una fecha real es válida y la que no existe sigue sin pasar', () => {
    expect(fechaISOValida('2026-12-01')).toBe(true);
    expect(validarFechas('2026-12-01', '2026-12-31')).toEqual({ ok: true, desde: '2026-12-01', hasta: '2026-12-31' });
    expect(fechaISOValida('2026-02-31')).toBe(false);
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
      .toEqual({ plataformas: ['INSTA', 'TIK_TOK'], formatos: ['Reel', 'Story'], keywords: ['sol', 'playa'],
        aprobacion: false, variantes: [] });
  });
  test('sin nada, las claves igual están, vacías (y sin pedir aprobación)', () => {
    expect(extraBrief({})).toEqual({ plataformas: [], formatos: [], keywords: [], aprobacion: false, variantes: [] });
  });
  test('S95: la aprobación es un sí o no, y las variantes van limpias', () => {
    const e = extraBrief({ aprobacion: true, variantes: [{ nombre: ' Talla ', opciones: ['S', 'M', 'M', ' L '] }] });
    expect(e.aprobacion).toBe(true);
    expect(e.variantes).toEqual([{ nombre: 'Talla', opciones: ['S', 'M', 'L'] }]);
    expect(extraBrief({ aprobacion: 'si' }).aprobacion).toBe(false);
  });
  test('las listas del brief son las del PRD', () => {
    expect(PLATAFORMAS).toEqual(['INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET']);
    expect(FORMATOS).toEqual(['Reel', 'Post', 'Carrusel', 'Story', 'Video TikTok', 'Live', 'Short']);
  });
});

// S68 (U5): "Qué sí / Qué no" del brief (campanas.extra.dos / donts, que lee el formulario público) y el porqué de
// cada creador en Scouting (propuestas.brief.porque, que lee la lista pública).
describe('listaQue y textoQue', () => {
  test('una línea por ítem, sin espacios de más ni líneas vacías (también con viñetas pegadas)', () => {
    expect(listaQue('  Mostrar el producto en uso \n\n- Etiquetar a la marca\r\n•  Hablar   en primera persona ')).toEqual(
      ['Mostrar el producto en uso', 'Etiquetar a la marca', 'Hablar en primera persona']);
  });
  test('vacío o sin texto: lista vacía', () => {
    expect(listaQue('')).toEqual([]);
    expect(listaQue(undefined)).toEqual([]);
    expect(listaQue(' \n  \n')).toEqual([]);
  });
  test('textoQue vuelve a una línea por ítem (para llenar el campo al editar); solo textos', () => {
    expect(textoQue(['Uno', 'Dos'])).toBe('Uno\nDos');
    expect(textoQue(undefined)).toBe('');
    expect(textoQue(/** @type {any} */ (['Uno', 3, null, '']))).toBe('Uno');
  });
});

describe('validarQue', () => {
  test('dentro de los límites: las dos listas limpias', () => {
    expect(validarQue('Sí uno\nSí dos', 'No uno')).toEqual({ ok: true, dos: ['Sí uno', 'Sí dos'], donts: ['No uno'] });
    expect(validarQue('', '')).toEqual({ ok: true, dos: [], donts: [] });
  });
  test('hasta 10 ítems por lista: el 11 falla en esa lista, con cuántos hay', () => {
    const diez = Array.from({ length: QUE_MAX }, (_, i) => `Cosa ${i + 1}`).join('\n');
    expect(validarQue(diez, diez).ok).toBe(true);
    const r = validarQue('ok', diez + '\nUna más');
    expect(r).toMatchObject({ ok: false, campo: 'donts' });
    expect(r.ok === false && r.error).toMatch(/10/);
    expect(r.ok === false && r.error).toMatch(/11/);
  });
  test('cada ítem hasta 120 caracteres: el más largo falla diciendo qué línea', () => {
    const largo = 'x'.repeat(QUE_LARGO);
    expect(validarQue(largo, '').ok).toBe(true);
    const r = validarQue('corto\n' + largo + 'y', '');
    expect(r).toMatchObject({ ok: false, campo: 'dos' });
    expect(r.ok === false && r.error).toMatch(/línea 2/);
    expect(r.ok === false && r.error).toMatch(/120/);
  });
  test('los límites son los del PRD', () => {
    expect([QUE_MAX, QUE_LARGO, PORQUE_MAX]).toEqual([10, 120, 300]);
  });
});

describe('limpiarPorque y juntarPorque', () => {
  test('el porqué sin espacios de más y hasta 300 caracteres', () => {
    expect(limpiarPorque('  Su audiencia   es  de Valparaíso \n')).toBe('Su audiencia es de Valparaíso');
    expect(limpiarPorque('x'.repeat(PORQUE_MAX + 20))).toHaveLength(PORQUE_MAX);
    expect(limpiarPorque(null)).toBe('');
  });
  test('lo escrito ahora pisa lo guardado; lo borrado sale; solo textos', () => {
    const base = { a: 'Viejo de a', b: 'De b', c: 7 };
    expect(juntarPorque(base, { a: ' Nuevo de a ', b: '   ', d: 'De d' })).toEqual({ a: 'Nuevo de a', d: 'De d' });
  });
  test('sin nada: un objeto vacío; no cambia lo que recibe', () => {
    const base = { a: 'x' };
    expect(juntarPorque(undefined, undefined)).toEqual({});
    juntarPorque(base, { a: '' });
    expect(base).toEqual({ a: 'x' });
  });
});

// S95: "Requiere aprobación antes de publicar" (campanas.extra.aprobacion) y "Variantes del producto"
// (campanas.extra.variantes): el creador elige una opción de cada una en su formulario.
describe('variantes del producto', () => {
  test('una por línea: el nombre, dos puntos y las opciones separadas por coma', () => {
    expect(validarVariantes('Talla: S, M, L\n\n  Color :  Negro ,Blanco,  ')).toEqual({ ok: true, variantes: [
      { nombre: 'Talla', opciones: ['S', 'M', 'L'] }, { nombre: 'Color', opciones: ['Negro', 'Blanco'] }] });
  });
  test('vacío: ninguna', () => {
    expect(validarVariantes('  \n ')).toEqual({ ok: true, variantes: [] });
    expect(validarVariantes(undefined)).toEqual({ ok: true, variantes: [] });
  });
  test('opciones repetidas cuentan una vez (sin distinguir mayúsculas)', () => {
    expect(validarVariantes('Talla: S, s, M')).toEqual({ ok: true, variantes: [{ nombre: 'Talla', opciones: ['S', 'M'] }] });
  });
  test('los límites del PRD', () => {
    expect([VARIANTES_MAX, OPCIONES_MAX, OPCION_LARGO]).toEqual([3, 20, 40]);
  });
  test('más de 3 líneas: dice cuántas tiene', () => {
    const r = validarVariantes('A: 1\nB: 2\nC: 3\nD: 4');
    expect(r).toMatchObject({ ok: false });
    expect(r.ok === false && r.error).toMatch(/hasta 3.*tiene 4/);
  });
  test('una línea sin dos puntos o sin opciones dice cómo escribirla', () => {
    for (const t of ['Talla S M L', 'Talla:', ': S, M']) {
      const r = validarVariantes(t);
      expect(r.ok, t).toBe(false);
      expect(r.ok === false && r.error, t).toMatch(/línea 1.*Talla: S, M, L/);
    }
  });
  test('más de 20 opciones o una opción o nombre de más de 40 caracteres: no pasa', () => {
    const veinteYUna = Array.from({ length: 21 }, (_, i) => `T${i}`).join(', ');
    expect(validarVariantes(`Talla: ${veinteYUna}`)).toMatchObject({ ok: false });
    expect(validarVariantes(`Talla: ${'x'.repeat(41)}`)).toMatchObject({ ok: false });
    expect(validarVariantes(`${'n'.repeat(41)}: S`)).toMatchObject({ ok: false });
    expect(validarVariantes(`Talla: ${'x'.repeat(40)}`)).toMatchObject({ ok: true });
  });
  test('el mismo nombre dos veces: no pasa', () => {
    const r = validarVariantes('Talla: S\ntalla: M');
    expect(r.ok === false && r.error).toMatch(/Talla/);
  });
  test('textoVariantes vuelve a escribir lo guardado, para editar', () => {
    expect(textoVariantes([{ nombre: 'Talla', opciones: ['S', 'M'] }, { nombre: 'Color', opciones: ['Rojo'] }]))
      .toBe('Talla: S, M\nColor: Rojo');
    expect(textoVariantes(null)).toBe('');
    expect(textoVariantes([{ nombre: 3 }, 'x'])).toBe('');
  });
  test('limpiarVariantes: solo lo que tiene forma, con los topes', () => {
    expect(limpiarVariantes([{ nombre: 'Talla', opciones: ['S', 7, '', 'M'] }, { nombre: '', opciones: ['x'] },
      { nombre: 'Color', opciones: [] }, null])).toEqual([{ nombre: 'Talla', opciones: ['S', 'M'] }]);
    expect(limpiarVariantes('Talla')).toEqual([]);
    expect(limpiarVariantes([1, 2, 3, 4].map(i => ({ nombre: `V${i}`, opciones: ['a'] })))).toHaveLength(3);
  });
  test('variantesTexto: cómo se lee en la campaña', () => {
    expect(variantesTexto([{ nombre: 'Talla', opciones: ['S', 'M', 'L'] }, { nombre: 'Color', opciones: ['Rojo'] }]))
      .toEqual(['Talla (S, M, L)', 'Color (Rojo)']);
  });
});

// El código de una campaña nueva es slugCamp(cliente) + '-' + slugCamp(nombre) (vistas/campanas/crear.js).
describe('slugCamp', () => {
  test('sin acentos, en minúsculas y con guiones', () => {
    expect(slugCamp('Campaña de Verano')).toBe('campana-de-verano');
    expect(slugCamp('  ¡Ñandú & Cía!  ')).toBe('nandu-cia');
  });
  test('vacío, es "campana"; largo, se corta en 34', () => {
    expect(slugCamp('')).toBe('campana');
    expect(slugCamp(null)).toBe('campana');
    expect(slugCamp('a'.repeat(50))).toHaveLength(34);
  });
});
