// S99: `derivadas` (ER y EMV de una pieza) y `evaluar` (las fórmulas del equipo) viven acá para que la función
// `captura` calcule con la misma regla que el Radar; src/calculo/ los reexporta (los tests de siempre siguen allá).
import { describe, test, expect } from 'vitest';
import { derivadas } from './derivadas.js';
import { evaluar, FORMULAS } from './formulas.js';
import * as piezas from '../../../src/calculo/piezas.js';
import * as formulas from '../../../src/calculo/formulas.js';

describe('_compartido', () => {
  test('src/calculo reexporta exactamente las mismas funciones', () => {
    expect(piezas.derivadas).toBe(derivadas);
    expect(formulas.evaluar).toBe(evaluar);
    expect(formulas.FORMULAS).toBe(FORMULAS);
  });
  test('derivadas y evaluar calculan en Deno igual que en el Radar (sin DOM ni red)', () => {
    const emvDe = (/** @type {number} */ imp) => evaluar(FORMULAS.emv, { impresiones: imp, emv_imp: 2 });
    expect(derivadas({ likes: 90, comentarios: 10, impresiones: 5000 }, 1000, emvDe)).toEqual({ er: 0.1, emv: 10000 });
  });
});
