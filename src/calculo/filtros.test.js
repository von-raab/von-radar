// Los filtros guardados de Creadores (S42): qué se guarda de F, cómo se vuelve a poner y el nombre. Todo inventado.
import { describe, test, expect } from 'vitest';
import { serializarFiltros, leerFiltros, aplicarFiltros, hayFiltros, mismosFiltros, normalizarNombre,
  validarNombre, resumenFiltros, ordenarGuardados, categoriaComoRango } from './filtros.js';

// un F como el de estado.js
const nuevoF = () => ({ q: '', red: new Set(), tramo: new Set(), flag: new Set(), orden: 'seg',
  comunaSel: '', nichoSel: '', segDesde: null, segHasta: null });

describe('serializarFiltros', () => {
  test('sin filtros es un objeto vacío', () => {
    expect(serializarFiltros(nuevoF())).toEqual({});
  });
  test('guarda texto, etiquetas (ordenadas), comuna, contenido, orden y rango', () => {
    const F = Object.assign(nuevoF(), { q: '  maría  ', orden: 'er', comunaSel: 'Providencia', nichoSel: 'Belleza',
      segDesde: 10000, segHasta: 100000 });
    F.red.add('TIK_TOK'); F.red.add('INSTA'); F.tramo.add('Micro');
    expect(serializarFiltros(F)).toEqual({ q: 'maría', red: ['INSTA', 'TIK_TOK'], tramo: ['Micro'],
      comuna: 'Providencia', nicho: 'Belleza', orden: 'er', segDesde: 10000, segHasta: 100000 });
  });
  test('los flags de A no se guardan', () => {
    const F = nuevoF(); F.flag.add('act');
    expect(serializarFiltros(F)).toEqual({});
  });
  test('un rango con un solo tope guarda solo ese tope', () => {
    expect(serializarFiltros(Object.assign(nuevoF(), { segDesde: 1000000 }))).toEqual({ segDesde: 1000000 });
  });
  test('ida y vuelta: lo serializado se puede pasar por JSON', () => {
    const F = Object.assign(nuevoF(), { q: 'x', segHasta: 5 }); F.red.add('YOUTUBE');
    const s = serializarFiltros(F);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe('leerFiltros', () => {
  test('completa lo que falta con lo de siempre', () => {
    expect(leerFiltros({})).toEqual({ q: '', red: [], tramo: [], comuna: '', nicho: '', orden: 'seg',
      segDesde: null, segHasta: null });
  });
  test('lo que no es un objeto se lee como sin filtros', () => {
    expect(leerFiltros(null)).toEqual(leerFiltros({}));
    expect(leerFiltros([1, 2])).toEqual(leerFiltros({}));
    expect(leerFiltros('hola')).toEqual(leerFiltros({}));
  });
  test('sanea tipos raros: orden desconocido, números negativos o de texto, listas con basura', () => {
    expect(leerFiltros({ q: 3, red: ['INSTA', 7, null, 'INSTA'], tramo: 'Micro', orden: 'nada',
      segDesde: -5, segHasta: '100', comuna: {}, nicho: 'Moda' })).toEqual({
      q: '', red: ['INSTA'], tramo: [], comuna: '', nicho: 'Moda', orden: 'seg', segDesde: null, segHasta: null });
  });
  test('redondea el rango a enteros', () => {
    expect(leerFiltros({ segDesde: 10.7, segHasta: 99.2 })).toMatchObject({ segDesde: 10, segHasta: 99 });
  });
  test('con las opciones de hoy, deja fuera las redes, tramos, comunas y contenidos que ya no existen', () => {
    const op = { redes: ['INSTA'], tramos: ['Micro'], comunas: ['Providencia'], nichos: [] };
    expect(leerFiltros({ red: ['INSTA', 'TWEET'], tramo: ['Micro', 'Giga'], comuna: 'Atlantis', nicho: 'Moda' }, op))
      .toMatchObject({ red: ['INSTA'], tramo: ['Micro'], comuna: '', nicho: '' });
    expect(leerFiltros({ comuna: 'Providencia' }, op).comuna).toBe('Providencia');
  });
});

describe('aplicarFiltros', () => {
  test('pone en F lo guardado y limpia lo que había', () => {
    const F = Object.assign(nuevoF(), { q: 'viejo', comunaSel: 'Ñuñoa', segHasta: 3 });
    F.red.add('YOUTUBE'); F.flag.add('act'); F.tramo.add('Nano');
    const r = aplicarFiltros(F, { q: 'maría', red: ['INSTA'], orden: 'emv', segDesde: 10000 });
    expect(r).toBe(F);
    expect(F.q).toBe('maría');
    expect([...F.red]).toEqual(['INSTA']);
    expect(F.tramo.size).toBe(0);
    expect(F.flag.size).toBe(0);
    expect(F.comunaSel).toBe('');
    expect(F.nichoSel).toBe('');
    expect(F.orden).toBe('emv');
    expect([F.segDesde, F.segHasta]).toEqual([10000, null]);
  });
  test('los Set de F siguen siendo los mismos (otros módulos los tienen)', () => {
    const F = nuevoF(); const red = F.red;
    aplicarFiltros(F, { red: ['TIK_TOK'] });
    expect(F.red).toBe(red);
  });
  test('aplicar lo serializado deja F igual que antes', () => {
    const F = Object.assign(nuevoF(), { q: 'a b', orden: 'u', nichoSel: 'Gamer', segDesde: 1, segHasta: 2 });
    F.tramo.add('Macro');
    const s = serializarFiltros(F);
    const G = aplicarFiltros(nuevoF(), s);
    expect(serializarFiltros(G)).toEqual(s);
  });
});

describe('hayFiltros y mismosFiltros', () => {
  test('sin nada no hay qué guardar; el orden solo ya cuenta', () => {
    expect(hayFiltros(nuevoF())).toBe(false);
    expect(hayFiltros(Object.assign(nuevoF(), { orden: 'er' }))).toBe(true);
    expect(hayFiltros(Object.assign(nuevoF(), { segHasta: 0 }))).toBe(true);
  });
  test('mismosFiltros compara lo que importa, sin el orden de las etiquetas', () => {
    const F = nuevoF(); F.red.add('TIK_TOK'); F.red.add('INSTA');
    expect(mismosFiltros(F, { red: ['INSTA', 'TIK_TOK'] })).toBe(true);
    expect(mismosFiltros(F, { red: ['INSTA'] })).toBe(false);
    expect(mismosFiltros(nuevoF(), {})).toBe(true);
    expect(mismosFiltros(nuevoF(), { orden: 'seg' })).toBe(true);
  });
});

// 2026-11-17: en B la categoría es el rango de seguidores (los atajos), ya no las etiquetas de tramo. Un filtro guardado
// con tramos (de cuando B tenía esas etiquetas) se lee como su rango: se aplica igual y se reconoce como el activo.
describe('categoriaComoRango', () => {
  test('los tramos guardados pasan a ser el rango que los cubre', () => {
    expect(categoriaComoRango({ red: ['INSTA'], tramo: ['Micro'] })).toEqual({ q: '', red: ['INSTA'], tramo: [],
      comuna: '', nicho: '', orden: 'seg', segDesde: 10000, segHasta: 99999 });
    expect(categoriaComoRango({ tramo: ['Celebrity', 'Macro'] })).toMatchObject({ tramo: [], segDesde: 100000, segHasta: null });
  });
  test('si ya había un rango, manda el rango (el que se ve) y el tramo se suelta', () => {
    expect(categoriaComoRango({ tramo: ['Nano'], segDesde: 50000 })).toMatchObject({ tramo: [], segDesde: 50000, segHasta: null });
  });
  test('sin tramos queda como lo lee leerFiltros', () => {
    expect(categoriaComoRango({ q: 'ana', segHasta: 10 })).toEqual(leerFiltros({ q: 'ana', segHasta: 10 }));
    expect(categoriaComoRango(null)).toEqual(leerFiltros({}));
  });
  test('un filtro de tramo guardado antes se reconoce como el activo con su rango puesto', () => {
    const F = Object.assign(nuevoF(), { segDesde: 10000, segHasta: 99999 });
    expect(mismosFiltros(F, categoriaComoRango({ tramo: ['Micro'] }))).toBe(true);
  });
});

describe('el nombre', () => {
  const lista = [{ id: 1, nombre: 'Micro TikTok' }, { id: 2, nombre: 'Providencia' }];
  test('normalizarNombre quita espacios de más y corta a 80', () => {
    expect(normalizarNombre('  Micro   de  Providencia ')).toBe('Micro de Providencia');
    expect(normalizarNombre('x'.repeat(100))).toHaveLength(80);
    expect(normalizarNombre(undefined)).toBe('');
  });
  test('vacío no vale', () => {
    expect(validarNombre('   ', lista)).toMatchObject({ ok: false });
  });
  test('repetido no vale, sin importar mayúsculas ni acentos', () => {
    const r = validarNombre('micro tiktok', lista);
    expect(r).toMatchObject({ ok: false });
    expect(r.ok === false && r.error).toMatch(/Ya tienes/);
    expect(validarNombre('Providéncia', lista).ok).toBe(false);
  });
  test('renombrar al mismo nombre (o cambiarle las mayúsculas) vale', () => {
    expect(validarNombre('micro TikTok', lista, 1)).toEqual({ ok: true, nombre: 'micro TikTok' });
  });
  test('uno nuevo vale y vuelve normalizado', () => {
    expect(validarNombre('  Macro   Instagram ', lista)).toEqual({ ok: true, nombre: 'Macro Instagram' });
  });
});

describe('resumenFiltros', () => {
  const et = { red: { INSTA: 'Instagram', TIK_TOK: 'TikTok' }, tramo: { Micro: 'Micro-influencer' } };
  test('dice en una línea qué filtra', () => {
    expect(resumenFiltros({ q: 'maría', red: ['TIK_TOK', 'INSTA'], tramo: ['Micro'], comuna: 'Providencia',
      nicho: 'Belleza', orden: 'er', segDesde: 10000, segHasta: 100000 }, et))
      .toBe('“maría” · Instagram, TikTok · Micro-influencer · Providencia · Belleza · 10.000–100.000 seguidores · por engagement');
  });
  test('los rangos abiertos', () => {
    expect(resumenFiltros({ segDesde: 1000000 }, et)).toBe('desde 1.000.000 seguidores');
    expect(resumenFiltros({ segHasta: 9999 }, et)).toBe('hasta 9.999 seguidores');
  });
  test('sin filtros', () => {
    expect(resumenFiltros({}, et)).toBe('Toda la cartera');
  });
});

describe('ordenarGuardados', () => {
  test('por nombre, como en un diccionario', () => {
    const l = [{ nombre: 'zeta' }, { nombre: 'Ñuñoa' }, { nombre: 'ánimo' }, { nombre: 'Nano' }];
    expect(ordenarGuardados(l).map(x => x.nombre)).toEqual(['ánimo', 'Nano', 'Ñuñoa', 'zeta']);
    expect(l[0].nombre).toBe('zeta');   // no cambia la lista que recibe
  });
});
