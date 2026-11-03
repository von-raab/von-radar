// Las medidas de la plantilla en B (S34): Eng/100, Eng/1000 y el promedio de las últimas 5 piezas.
// Valores inventados.
import { describe, test, expect } from 'vitest';
import { engPor, engPor100, engPor1000, ultimasPiezas, promedioUltimas } from './plantilla.js';

describe('engPor100 y engPor1000', () => {
  const p = { seg: 50000, likes: 1500, coms: 100 };
  test('son las interacciones promedio por cada 100 y por cada 1.000 seguidores', () => {
    expect(engPor100(p)).toBeCloseTo(3.2, 6);
    expect(engPor1000(p)).toBeCloseTo(32, 6);
    expect(engPor1000(p)).toBeCloseTo(engPor100(p) * 10, 6);
  });
  test('por 100 coincide con el ER en puntos porcentuales', () => {
    expect(engPor100({ seg: 1000, likes: 40, coms: 10 })).toBeCloseTo(5, 6);
  });
  test('con solo likes o solo comentarios usa lo que hay', () => {
    expect(engPor100({ seg: 1000, likes: 50, coms: null })).toBeCloseTo(5, 6);
    expect(engPor100({ seg: 1000, likes: null, coms: 5 })).toBeCloseTo(0.5, 6);
  });
  test('sin likes ni comentarios medidos (ficha de scouting) sale del engagement declarado', () => {
    expect(engPor100({ seg: 1000, likes: null, coms: null, er: 0.143 })).toBeCloseTo(14.3, 6);
    expect(engPor1000({ seg: 0, er: 0.02 })).toBeCloseTo(20, 6);
  });
  test('sin seguidores, o sin interacciones ni engagement, no hay número', () => {
    expect(engPor100({ seg: 0, likes: 10, coms: 1 })).toBeNull();
    expect(engPor100({ seg: null, likes: 10, coms: 1 })).toBeNull();
    expect(engPor100({ seg: 1000, likes: null, coms: null })).toBeNull();
    expect(engPor100({ seg: 1000 })).toBeNull();
    expect(engPor100(null)).toBeNull();
    expect(engPor(undefined, 100)).toBeNull();
  });
});

// Con varias redes, likes y comentarios son promedios ponderados por cuenta, pero `seg` suma todas las
// cuentas (también las de scouting): el ER ponderado es la razón correcta.
describe('engPor con el engagement de la persona', () => {
  test('una cuenta: Eng/100 es el ER en % y Eng/1000 el ER × 10', () => {
    const p = { seg: 100000, likes: 2800, coms: 200, er: 0.03 };
    expect(engPor100(p)).toBeCloseTo(3, 6);
    expect(engPor1000(p)).toBeCloseTo(30, 6);
  });
  test('dos cuentas iguales de 100.000 con ER 3 % dan 3 y 30, no la mitad', () => {
    const p = { seg: 200000, likes: 2800, coms: 200, er: 0.03, fundida: 2 };
    expect(engPor100(p)).toBeCloseTo(3, 6);
    expect(engPor1000(p)).toBeCloseTo(30, 6);
  });
  test('cuentas medidas más una de scouting: sin ER, divide por los seguidores de las medidas', () => {
    // 100.000 medidos (likes y comentarios de esa cuenta) + 50.000 de una ficha de scouting
    const p = { seg: 150000, seg_med: 100000, likes: 2800, coms: 200, er: null, fundida: 2 };
    expect(engPor100(p)).toBeCloseTo(3, 6);
    expect(engPor1000(p)).toBeCloseTo(30, 6);
  });
  test('sin datos no hay número', () => {
    expect(engPor100({ seg: 150000, seg_med: 0, likes: 10, coms: 1 })).toBeNull();
    expect(engPor1000({ seg: 150000, likes: null, coms: null, er: null })).toBeNull();
  });
});

const pieza = (fecha, likes, comentarios) => ({ fecha, likes, comentarios });
const tres = [pieza('2026-03-01', 100, 10), pieza('2026-05-01', 300, 30), pieza('2026-04-01', 200, 20)];
const ocho = [
  pieza('2026-01-01', 1000, 100), pieza('2026-02-01', 1000, 100), pieza('2026-03-01', 1000, 100),
  pieza('2026-04-01', 10, 1), pieza('2026-05-01', 20, 2), pieza('2026-06-01', 30, 3),
  pieza('2026-07-01', 40, 4), pieza('2026-08-01', 50, 5),
];

describe('ultimasPiezas', () => {
  test('ordena por fecha de la más nueva a la más vieja y corta en n', () => {
    expect(ultimasPiezas(tres).map(t => t.fecha)).toEqual(['2026-05-01', '2026-04-01', '2026-03-01']);
    expect(ultimasPiezas(ocho).map(t => t.fecha)).toEqual(['2026-08-01', '2026-07-01', '2026-06-01', '2026-05-01', '2026-04-01']);
    expect(ultimasPiezas(ocho, 2)).toHaveLength(2);
  });
  test('las piezas sin fecha van al final y la lista original no cambia', () => {
    const lista = [pieza(null, 1, 1), pieza('2026-01-01', 2, 2)];
    expect(ultimasPiezas(lista).map(t => t.likes)).toEqual([2, 1]);
    expect(lista[0].likes).toBe(1);
    expect(ultimasPiezas(null)).toEqual([]);
  });
});

describe('promedioUltimas', () => {
  test('con 0 piezas no hay promedio', () => {
    expect(promedioUltimas([])).toEqual({ likes: null, coms: null, n: 0 });
    expect(promedioUltimas(undefined)).toEqual({ likes: null, coms: null, n: 0 });
  });
  test('con 3 piezas promedia las 3', () => {
    expect(promedioUltimas(tres)).toEqual({ likes: 200, coms: 20, n: 3 });
  });
  test('con 8 piezas promedia solo las 5 más nuevas', () => {
    expect(promedioUltimas(ocho)).toEqual({ likes: 30, coms: 3, n: 5 });
  });
  test('una pieza sin likes no entra en el promedio de likes, pero sí en el de comentarios', () => {
    const lista = [pieza('2026-01-01', null, 10), pieza('2026-02-01', 100, 20)];
    expect(promedioUltimas(lista)).toEqual({ likes: 100, coms: 15, n: 2 });
    expect(promedioUltimas([pieza('2026-01-01', null, null)])).toEqual({ likes: null, coms: null, n: 1 });
  });
});
