// Engagement: la regla de "confiable", la lectura del porcentaje que escribe el equipo, el
// percentil contra la base y las barras del histograma. Valores inventados.
import { describe, test, expect } from 'vitest';
import { erOkDe, erDesdePct, percentilEmp, erBin } from './engagement.js';

describe('erOkDe', () => {
  const cfg = { er_tope: 0.25 };
  test('es confiable el engagement medido hasta el tope, incluido', () => {
    expect(erOkDe({ er: 0.04 }, cfg)).toBe(true);
    expect(erOkDe({ er: 0.25 }, cfg)).toBe(true);
    expect(erOkDe({ er: 0 }, cfg)).toBe(true);
  });
  test('no lo es sobre el tope, sin medir, ni si la persona quedó a revisar', () => {
    expect(erOkDe({ er: 0.2501 }, cfg)).toBe(false);
    expect(erOkDe({ er: null }, cfg)).toBe(false);
    expect(erOkDe({}, cfg)).toBe(false);
    expect(erOkDe({ er: 0.04, er_dudoso: 1 }, cfg)).toBe(false);
  });
  test('usa el tope que recibe, no uno fijo', () => {
    expect(erOkDe({ er: 0.3 }, { er_tope: 0.5 })).toBe(true);
    expect(erOkDe({ er: 0.03 }, { er_tope: 0.02 })).toBe(false);
  });
});

describe('erDesdePct', () => {
  test('lo escrito es siempre un porcentaje, con coma o con punto', () => {
    expect(erDesdePct('4,5')).toBe(0.045);
    expect(erDesdePct('0.8')).toBe(0.008);
    expect(erDesdePct('0,8')).toBe(0.008);
    expect(erDesdePct('12')).toBe(0.12);
    expect(erDesdePct('.5')).toBe(0.005);
  });
  test("'0.045' es 0,045 %, no 4,5 %", () => {
    expect(erDesdePct('0.045')).toBe(0.00045);
  });
  test('un punto no es separador de miles: 3.456 es 3,456 %', () => {
    expect(erDesdePct('3.456')).toBe(0.03456);
  });
  test('acepta espacios y el signo %', () => {
    expect(erDesdePct(' 4,5 % ')).toBe(0.045);
  });
  test("un negativo como '-3' no es un engagement", () => {
    expect(erDesdePct('-3')).toBeNull();
  });
  test('lo vacío o lo que no es número da null', () => {
    expect([erDesdePct(''), erDesdePct(null), erDesdePct(undefined), erDesdePct('abc'),
      erDesdePct('5.'), erDesdePct('1,2,3')]).toEqual([null, null, null, null, null, null]);
  });
});

describe('percentilEmp', () => {
  test('los empates cuentan por la mitad (rango medio)', () => {
    expect(percentilEmp(2, [1, 2, 2, 3])).toBe(50);   // 1 abajo + la mitad de 2 empates, de 4
    expect(percentilEmp(5, [5])).toBe(50);
    expect(percentilEmp(7, [7, 7, 7, 7])).toBe(50);
  });
  test('la observación más alta no llega a 100 y la más baja no es 0', () => {
    expect(percentilEmp(3, [1, 2, 3])).toBe(83);       // (2·2 + 1)·50 / 3 = 83,3
    expect(percentilEmp(1, [1, 2, 3])).toBe(16);
  });
  test('fuera de la base: sobre todos es 100, bajo todos es 0', () => {
    expect(percentilEmp(4, [1, 2, 3])).toBe(100);
    expect(percentilEmp(0, [1, 2, 3])).toBe(0);
  });
  test('trunca con aritmética entera: 29 de 50 por debajo es 58, no 57', () => {
    const datos = [...Array(29).fill(1), ...Array(21).fill(3)];
    expect(percentilEmp(2, datos)).toBe(58);
  });
  test('sin valor o con la base vacía no hay percentil', () => {
    expect(percentilEmp(null, [1, 2])).toBeNull();
    expect(percentilEmp(undefined, [1, 2])).toBeNull();
    expect(percentilEmp(0.05, [])).toBeNull();
  });
  test('no reordena la base que recibe', () => {
    const datos = [3, 1, 2];
    percentilEmp(2, datos);
    expect(datos).toEqual([3, 1, 2]);
  });
});

describe('erBin', () => {
  test('cada barra incluye su piso y excluye su techo', () => {
    expect([0, 0.0099, 0.01, 0.0599, 0.06, 0.07, 0.08, 0.1, 0.149, 0.15].map(erBin))
      .toEqual([0, 0, 1, 5, 6, 6, 7, 8, 8, 9]);
  });
  test('la última barra es abierta: desde 25 % para arriba', () => {
    expect([0.2499, 0.25, 0.9, 5].map(erBin)).toEqual([9, 10, 10, 10]);
  });
  test('sin valor, o negativo, no cae en ninguna barra', () => {
    expect([null, undefined, -0.01].map(erBin)).toEqual([-1, -1, -1]);
  });
});
