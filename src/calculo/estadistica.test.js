// Estadística: la normal, la mediana, el ajuste log-normal y la recta de tamaño contra
// engagement. Los números esperados están sacados a mano; las cuentas son inventadas.
import { describe, test, expect } from 'vitest';
import { erf, Phi, mediana, logStats, ajusteLineal, fitER, porSeguidor, calceDelModelo, tarifaSugerida,
  concentracion } from './estadistica.js';

describe('erf y Phi', () => {
  test('erf es impar y da los valores de tabla', () => {
    expect(erf(0)).toBeCloseTo(0, 6);
    expect(erf(1)).toBeCloseTo(0.8427008, 6);
    expect(erf(-1)).toBeCloseTo(-0.8427008, 6);
    expect(erf(3)).toBeCloseTo(0.9999779, 6);
  });
  test('Phi es la normal estándar acumulada', () => {
    expect(Phi(0)).toBeCloseTo(0.5, 6);
    expect(Phi(1)).toBeCloseTo(0.8413447, 6);
    expect(Phi(1.959964)).toBeCloseTo(0.975, 6);
    expect(Phi(-1.959964)).toBeCloseTo(0.025, 6);
  });
});

describe('mediana', () => {
  test('con n impar es el del medio, en cualquier orden', () => {
    expect(mediana([3, 1, 2])).toBe(2);
  });
  test('con n par promedia los dos del medio', () => {
    expect(mediana([4, 1, 3, 2])).toBe(2.5);
    expect(mediana([10, 0])).toBe(5);
  });
  test('ordena por número, no por texto', () => {
    expect(mediana([10, 9, 100])).toBe(10);
  });
  test('sin datos no hay mediana', () => {
    expect(mediana([])).toBeNull();
  });
  test('no reordena el arreglo de quien llama', () => {
    const a = [3, 1, 2];
    mediana(a);
    expect(a).toEqual([3, 1, 2]);
  });
});

describe('logStats', () => {
  test('con menos de 3 valores positivos no ajusta: devuelve cuántos hay', () => {
    expect(logStats([5, 0, -2, null, 7])).toEqual({ n: 2, corto: true, datos: [5, 7] });
    expect(logStats([])).toEqual({ n: 0, corto: true, datos: [] });
  });

  test('σ se divide por n−1, en logaritmos y en crudo', () => {
    const s = logStats([1, Math.E, Math.E ** 2]);   // logaritmos 0, 1, 2
    expect(s.n).toBe(3);
    expect(s.mu).toBeCloseTo(1, 12);
    expect(s.sg).toBeCloseTo(1, 12);                // √(2/2); con n daría √(2/3)
    expect(s.gm).toBeCloseTo(Math.E, 12);
    expect(s.gsd).toBeCloseTo(Math.E, 12);
    expect(logStats([1, 2, 3, 4, 5]).sd).toBeCloseTo(Math.sqrt(10 / 4), 12);
  });

  test('la asimetría usa σ poblacional', () => {
    // logaritmos 0, 0, 3: desvíos −1, −1, 2 y σ poblacional √2 → (−2 + 8) / (3 · 2√2) = 1/√2
    const s = logStats([1, 1, Math.exp(3)]);
    expect(s.asim).toBeCloseTo(Math.SQRT1_2, 9);
  });

  test('media, asimetría en crudo y datos ordenados', () => {
    const s = logStats([4, 1, 1]);
    expect(s.media).toBe(2);
    expect(s.datos).toEqual([1, 1, 4]);
    // desvíos −1, −1, 2 y σ poblacional √2, igual que arriba
    expect(s.asimCru).toBeCloseTo(Math.SQRT1_2, 9);
  });

  // Revisión de código 2026-11-16, #21: una pieza de una cuenta con 0 seguidores daba Infinity, que pasaba el filtro
  // de positivos y dejaba la media, la geométrica y las bandas en Infinity.
  test('Infinity (y NaN) no entran al ajuste: la media queda finita', () => {
    const s = logStats([0.5, 1.2, 2, 0.8, Infinity, NaN, -Infinity]);
    expect(s.n).toBe(4);
    expect(Number.isFinite(s.mu)).toBe(true);
    expect(Number.isFinite(s.gm)).toBe(true);
    expect(s.datos).toEqual([0.5, 0.8, 1.2, 2]);
    expect(logStats([1, 2, Infinity])).toEqual({ n: 2, corto: true, datos: [1, 2] });
  });

  test('con todos los valores iguales no da NaN', () => {
    const s = logStats([2, 2, 2]);
    expect(s.sg).toBe(1e-6);
    expect(s.asim).toBe(0);
    expect(s.asimCru).toBe(0);
    expect(s.sd).toBe(0);
  });
});

describe('ajusteLineal', () => {
  test('una recta exacta da r² 1 y residuo 0', () => {
    const f = ajusteLineal([{ lx: 0, ly: 1 }, { lx: 1, ly: 3 }, { lx: 2, ly: 5 }]);
    expect(f.a).toBeCloseTo(1, 12);
    expect(f.b).toBeCloseTo(2, 12);
    expect(f.sr).toBeCloseTo(0, 12);
    expect(f.r2).toBeCloseTo(1, 12);
    expect(f.n).toBe(3);
  });
  test('con ruido: pendiente, residuo y r² de tabla', () => {
    const f = ajusteLineal([{ lx: 0, ly: 0 }, { lx: 1, ly: 1 }, { lx: 2, ly: 0 }, { lx: 3, ly: 1 }]);
    expect(f.b).toBeCloseTo(0.2, 12);
    expect(f.a).toBeCloseTo(0.2, 12);
    expect(f.sr).toBeCloseTo(Math.sqrt(0.2), 12);
    expect(f.r2).toBeCloseTo(0.2, 12);
  });
  test('si todos tienen el mismo tamaño, la recta es plana en el promedio', () => {
    const f = ajusteLineal([{ lx: 1, ly: 2 }, { lx: 1, ly: 4 }]);
    expect(f.b).toBe(0);
    expect(f.a).toBe(3);
  });
});

describe('fitER', () => {
  // engagement = seguidores^(−1/2): en logaritmos, una recta con a = 0 y b = −0,5
  const cuenta = seg => ({ red: 'INSTA', seg, er: seg ** -0.5 });
  const medida = (...segs) => ({ id: 'm' + segs[0], sc: 0, cuentas: segs.map(cuenta) });
  const base = () => [medida(100, 400), medida(2500, 10000), medida(40000, 250000, 1e6)];

  test('ajusta log(engagement) contra log(seguidores) en las cuentas medidas', () => {
    const f = fitER(base(), { er_tope: 0.25 });
    expect(f.a).toBeCloseTo(0, 9);
    expect(f.b).toBeCloseTo(-0.5, 9);
    expect(f.r2).toBeCloseTo(1, 9);
    expect(f.n).toBe(7);
  });

  test('deja afuera las fichas de scouting, lo que pasa el tope y lo que no tiene dato', () => {
    const ps = [...base(),
      { id: 'sc', sc: 1, cuentas: [{ red: 'INSTA', seg: 50, er: 0.9 }] },
      { id: 'x', sc: 0, cuentas: [{ red: 'INSTA', seg: 30, er: 0.5 }, { red: 'INSTA', seg: 0, er: 0.1 },
        { red: 'TIK_TOK', seg: 500, er: 0 }, { red: 'TIK_TOK', seg: 500, er: null }] }];
    const f = fitER(ps, { er_tope: 0.25 });
    expect(f.n).toBe(7);
    expect(f.b).toBeCloseTo(-0.5, 9);
  });

  test('un engagement de 100 % o más no entra aunque el tope de Ajustes sea más alto (er-imposible-a-revisar)', () => {
    const ps = [...base(), { id: 'raro', sc: 0, cuentas: [{ red: 'INSTA', seg: 2000, er: 30.75 },
      { red: 'TIK_TOK', seg: 900, er: 1 }] }];
    const f = fitER(ps, { er_tope: 5 });
    expect(f.n).toBe(7);
    expect(f.b).toBeCloseTo(-0.5, 9);
  });

  test('el tope sale de la configuración que recibe', () => {
    // con tope 5 % queda fuera la cuenta de 100 seguidores (10 %); la de 400 (5 % justo) entra
    expect(fitER(base(), { er_tope: 0.05 }).n).toBe(6);
  });

  test('con menos de 6 puntos no hay ajuste', () => {
    expect(fitER([medida(100, 400), medida(2500, 10000, 40000)], { er_tope: 0.25 })).toBeNull();
    expect(fitER([], { er_tope: 0.25 })).toBeNull();
  });
});

// Revisión de código 2026-11-16, #21: "Alcance por pieza, sobre sus seguidores" y "EMV por seguidor" dividen por los
// seguidores de la cuenta que publicó. Desde S56 cualquiera registra piezas: una de una cuenta con 0 seguidores (o sin el
// dato) no tiene razón que medir y queda fuera, en vez de entrar como Infinity.
describe('porSeguidor', () => {
  const pz = (impresiones, emv_clp, followers, red = 'INSTA') => ({ impresiones, emv_clp, followers, red });
  test('la cifra de cada pieza sobre los seguidores de su cuenta, con su red', () => {
    expect(porSeguidor([pz(500, 2000, 1000), pz(300, 900, 3000, 'TIK_TOK')], 'impresiones'))
      .toEqual([{ v: 0.5, red: 'INSTA', seg: 1000 }, { v: 0.1, red: 'TIK_TOK', seg: 3000 }]);
    expect(porSeguidor([pz(500, 2000, 1000)], 'emv_clp')).toEqual([{ v: 2, red: 'INSTA', seg: 1000 }]);
  });
  test('una cuenta con 0 seguidores, sin el dato o con seguidores raros queda fuera', () => {
    const r = porSeguidor([pz(500, 2000, 0), pz(500, 2000, null), pz(500, 2000, -10), pz(500, 2000, NaN),
      pz(800, 1000, 2000)], 'impresiones');
    expect(r).toEqual([{ v: 0.4, red: 'INSTA', seg: 2000 }]);
    expect(r.every(x => Number.isFinite(x.v))).toBe(true);
  });
  test('sin piezas, nada', () => {
    expect(porSeguidor([], 'impresiones')).toEqual([]);
    expect(porSeguidor(/** @type {any} */ (null), 'impresiones')).toEqual([]);
  });
});

// Lo que Estadística muestra bajo la campana, el tarifario y la concentración (vistas/estadistica/pantalla.js).
describe('calceDelModelo', () => {
  test('cuenta los que caen a ±1σ y ±2σ del centro, en logaritmos, y da la mediana real', () => {
    const datos = [1, 2, 4, 8, 16, 32, 64];
    const S = logStats(datos);
    if (S.corto) throw new Error('no ajustó');
    const c = calceDelModelo(S);
    expect(c.N).toBe(7);
    expect(c.med).toBe(8);
    const dentro = k => datos.filter(v => Math.abs(Math.log(v) - S.mu) <= k * S.sg).length;
    expect(c.n1).toBe(dentro(1));
    expect(c.n2).toBe(dentro(2));
    expect(c.p1).toBeCloseTo(dentro(1) / 7);
    expect(c.p2).toBeCloseTo(dentro(2) / 7);
    expect(c.n1).toBeLessThan(c.n2);
  });
});

describe('tarifaSugerida', () => {
  test('el alcance del percentil (1 − confianza) y lo máximo a pagar por cada 1.000 seguidores', () => {
    const vals = [0.05, 0.08, 0.1, 0.12, 0.2];
    const S = logStats(vals);
    if (S.corto) throw new Error('no ajustó');
    const t = tarifaSugerida(vals, 0.6745, 2);
    expect(t).not.toBeNull();
    expect(t.n).toBe(5);
    expect(t.centro).toBeCloseTo(S.gm);
    expect(t.alcance).toBeCloseTo(Math.exp(S.mu - 0.6745 * S.sg));
    expect(t.porMil).toBeCloseTo(1000 * t.alcance * 2);
  });
  test('con menos de 3 piezas medidas no hay tarifa', () => {
    expect(tarifaSugerida([0.1, 0.2], 0.6745, 2)).toBeNull();
  });
});

describe('concentracion', () => {
  test('ordena de mayor a menor y dice qué parte del total hacen los primeros k', () => {
    const c = concentracion([10, 50, 40]);
    expect(c.orden).toEqual([50, 40, 10]);
    expect(c.acum(1)).toBeCloseTo(0.5);
    expect(c.acum(2)).toBeCloseTo(0.9);
    expect(c.acum(3)).toBeCloseTo(1);
  });
  test('sin valores, el total cuenta como 1 y no divide por cero', () => {
    const c = concentracion([]);
    expect(c.orden).toEqual([]);
    expect(c.acum(3)).toBe(0);
  });
});
