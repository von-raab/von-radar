// Engagement: la regla de "confiable", la lectura del porcentaje que escribe el equipo, el
// percentil contra la base y las barras del histograma. Valores inventados.
import { describe, test, expect } from 'vitest';
import { erOkDe, erDesdePct, percentilEmp, erBin, ER_IMPOSIBLE, erImposible, erConfiable, erParaCliente, ER_A_REVISAR,
  porQueErImposible, erFueraDeRango } from './engagement.js';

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
  test('un engagement de 100 % o más nunca es confiable, aunque un admin suba el tope (Ajustes deja hasta 500 %)', () => {
    expect(erOkDe({ er: 1 }, { er_tope: 5 })).toBe(false);
    expect(erOkDe({ er: 30.75 }, { er_tope: 5 })).toBe(false);
    expect(erOkDe({ er: 0.99 }, { er_tope: 5 })).toBe(true);
  });
});

// Mejoras (er-imposible-a-revisar): 72 personas tienen guardado un engagement de 100 % o más (hasta 3.075 %), casi
// siempre un porcentaje que se guardó sin dividir por 100. No se borra: el Radar lo marca "a revisar", el cliente no
// lo ve y no entra en promedios ni proyecciones.
describe('el engagement imposible (100 % o más)', () => {
  test('el corte es 100 %, incluido', () => {
    expect(ER_IMPOSIBLE).toBe(1);
    expect([1, 1.0001, 2.23, 30.75, Infinity].map(erImposible)).toEqual([true, true, true, true, true]);
    expect([0.9999, 0.5, 0.25, 0, -1].map(erImposible)).toEqual([false, false, false, false, false]);
  });
  test('sin dato o algo que no es número no es imposible: es otra cosa', () => {
    expect([null, undefined, NaN, '30.75', {}].map(erImposible)).toEqual([false, false, false, false, false]);
  });

  test('erConfiable: un número desde 0, hasta el tope (incluido) y bajo 100 %', () => {
    expect(erConfiable(0, 0.25)).toBe(true);
    expect(erConfiable(0.25, 0.25)).toBe(true);
    expect(erConfiable(0.2501, 0.25)).toBe(false);
    expect(erConfiable(0.6, 5)).toBe(true);
    expect(erConfiable(1, 5)).toBe(false);
    expect(erConfiable(30.75, 50)).toBe(false);
    expect([null, undefined, NaN, -0.01, '0.05'].map(v => erConfiable(v, 0.25))).toEqual([false, false, false, false, false]);
  });

  test('erParaCliente: lo que ve el cliente es el engagement posible; desde 100 %, null (se escribe «—»)', () => {
    expect(erParaCliente(0.0345)).toBe(0.0345);
    expect(erParaCliente(0)).toBe(0);
    expect(erParaCliente(0.62)).toBe(0.62);          // sobre el tope del Radar, pero posible: el cliente lo ve
    expect(erParaCliente(0.9999)).toBe(0.9999);
    expect(erParaCliente(1)).toBeNull();
    expect(erParaCliente(30.75)).toBeNull();
    expect([null, undefined, NaN, -0.2, '0.05'].map(erParaCliente)).toEqual([null, null, null, null, null]);
  });

  test('la marca del Radar dice "a revisar" y el porqué trae lo guardado, la causa probable y qué pasa mientras', () => {
    expect(ER_A_REVISAR).toBe('a revisar');
    const t = porQueErImposible('3.075,0%');
    expect(t).toMatch(/^Guardado: 3\.075,0%\. /);
    expect(t).toContain('100 % o más no es posible');
    expect(t).toContain('sin dividir por 100');
    expect(t).toContain('no entra en promedios ni rankings');
    expect(t).toContain('el cliente ve «—»');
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

describe('erFueraDeRango: la observación "Engagement … fuera de rango" del Home', () => {
  test('el más alto de los que no son confiables, y si es imposible, cuántos imposibles hay', () => {
    const P = [{ u: 'a', er: 0.04, erOk: true }, { u: 'b', er: 0.3, erOk: false }, { u: 'c', er: 30.75, erOk: false },
      { u: 'd', er: 2.23, erOk: false }, { u: 'e', er: null, erOk: false }];
    const r = erFueraDeRango(P);
    expect(r?.p.u).toBe('c');
    expect(r?.imposible).toBe(true);
    expect(r?.cuantos).toBe(2);
  });
  test('sin imposibles, el más alto sobre el tope, como antes', () => {
    const r = erFueraDeRango([{ u: 'b', er: 0.3, erOk: false }, { u: 'f', er: 0.45, erOk: false }]);
    expect(r).toEqual({ p: { u: 'f', er: 0.45, erOk: false }, imposible: false, cuantos: 0 });
  });
  test('sin ninguno fuera de rango, null', () => {
    expect(erFueraDeRango([{ u: 'a', er: 0.04, erOk: true }, { u: 'e', er: null }])).toBeNull();
  });
});
