// Fórmulas editables: el evaluador propio, que no compila código, contra el de antes. El viejo vive
// en pruebas/formulas-viejo.mjs, fuera de src/, solo para estas comparaciones.
import { describe, test, expect } from 'vitest';
import { FORMULAS, evaluar } from './formulas.js';
import { evaluarViejo } from '../../pruebas/formulas-viejo.mjs';

// Las variables de cada fórmula por defecto, como las lista la pantalla de Configuración.
const VARS = {
  impresiones: ['seguidores', 'alcance', 'piezas'],
  emv: ['impresiones', 'emv_imp'],
  emv_esperado: ['emv', 'activacion'],
  costo_total: ['costo_creador', 'costo_producto', 'creadores'],
  roi: ['emv_esperado', 'costo_total'],
  cpm: ['costo_total', 'impresiones'],
};
const TODAS = [...new Set(Object.values(VARS).flat())];

// Números pseudoaleatorios con semilla fija (mulberry32): los casos son siempre los mismos.
const azar = (semilla) => () => {
  semilla = (semilla + 0x6D2B79F5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// valores de todos los tamaños: cero, enteros, fracciones chicas y montos grandes
const valores = (n, semilla) => {
  const r = azar(semilla);
  return Array.from({ length: n }, (_, i) => Object.fromEntries(TODAS.map(v => {
    const tipo = (i + v.length) % 4;
    const x = tipo === 0 ? Math.floor(r() * 10) : tipo === 1 ? Math.floor(r() * 1e7)
      : tipo === 2 ? r() : r() * 1e9;
    return [v, x];
  })));
};

// Lo que hace cada evaluador con una fórmula: su número, o que la rechaza.
const resultado = (evalua, expr, vals) => {
  try { return { ok: evalua(expr, vals) }; } catch { return { rechaza: true }; }
};
const igualQueElViejo = (expr, vals) =>
  expect(resultado(evaluar, expr, vals), `${expr} con ${JSON.stringify(vals)}`)
    .toEqual(resultado(evaluarViejo, expr, vals));

describe('las fórmulas por defecto dan lo mismo que con el evaluador viejo', () => {
  test('están las seis, con sus variables', () => {
    expect(Object.keys(FORMULAS).sort()).toEqual(Object.keys(VARS).sort());
    for (const [k, expr] of Object.entries(FORMULAS)) {
      expect(evaluar(expr, Object.fromEntries(VARS[k].map(v => [v, 1])))).toBeTypeOf('number');
    }
  });

  test.each(Object.keys(VARS))('%s, con 500 juegos de valores', (k) => {
    for (const vals of valores(500, k.length * 7919)) {
      const propios = Object.fromEntries(VARS[k].map(v => [v, vals[v]]));
      igualQueElViejo(FORMULAS[k], propios);
    }
  });

  test('con los ejemplos de la pantalla de Configuración', () => {
    expect(evaluar(FORMULAS.impresiones, { seguidores: 50000, alcance: 0.23, piezas: 1 })).toBe(50000 * 0.23 * 1);
    expect(evaluar(FORMULAS.emv, { impresiones: 11500, emv_imp: 48.4867 })).toBe(11500 * 48.4867);
    expect(evaluar(FORMULAS.costo_total, { costo_creador: 80000, costo_producto: 15000, creadores: 10 })).toBe(950000);
    expect(evaluar(FORMULAS.cpm, { costo_total: 950000, impresiones: 115000 })).toBe(950000 / 115000 * 1000);
  });
});

// Fórmulas que alguien pudo haber guardado editando las de por defecto.
const GUARDADAS = [
  'seguidores * alcance * piezas * 0.9',
  'round(seguidores * alcance) * piezas',
  'max(seguidores * alcance, 100) * piezas',
  'min(seguidores, 1000000) * alcance * piezas',
  'pow(seguidores, 0.8) * alcance * piezas',
  'sqrt(seguidores) * 10 * piezas',
  'floor(impresiones * emv_imp)',
  'ceil(emv * activacion)',
  'abs(emv - 1000) * activacion',
  'log(impresiones + 1) * emv_imp',
  '(costo_creador + costo_producto) * creadores * 1.19',
  'costo_creador * creadores + costo_producto',
  '(emv_esperado - costo_total) / costo_total',
  'costo_total / (impresiones / 1000)',
  'costo_total / impresiones * 1000 - 5 + 2 - 1',
  '-costo_total / impresiones * -1000',
  '+emv * +activacion',
  'emv - - activacion',
  'emv*activacion',
  '  emv\n*\tactivacion  ',
  '.5 * emv + 5. * activacion',
  '((emv)) * (((activacion)))',
  'max(emv, activacion, 3) - min(emv, activacion)',
  'round(-2.5) + round(2.5) + emv',
  'pow(emv, 2, 99) / emv',
  // también aceptaba resto y potencia, aunque la pantalla no los nombre
  'emv % 7 * activacion',
  '2 ** 3 * emv',
  'emv ** 0.5',
  '2 ** 3 ** 2 + emv',
  '2 ** -1 * emv',
  '(-2) ** 2 * emv',
  '-(emv ** 2)',
];

describe('las fórmulas guardadas dan lo mismo que con el evaluador viejo', () => {
  test.each(GUARDADAS)('%j', (expr) => {
    for (const vals of valores(200, expr.length * 104729)) igualQueElViejo(expr, vals);
  });
});

describe('lo que el viejo rechazaba, el nuevo también', () => {
  const vals = { emv: 1000, activacion: 0.5 };
  test.each([
    '', '   ', 'emv *', '* emv', '(emv', 'emv)', '()', 'emv activacion', 'emv (2)', '2emv',
    'emv(2)', 'max', 'max + 1', 'max()', 'emv / 0', 'log(0) * emv',
    'sqrt(-1)', '1.2.3', 'emv.', 'emv--activacion', 'emv++activacion', '-2 ** 2', '- emv ** 2',
    '1 / (emv - emv)',
  ])('%j', (expr) => {
    expect(resultado(evaluarViejo, expr, vals)).toEqual({ rechaza: true });
    expect(resultado(evaluar, expr, vals)).toEqual({ rechaza: true });
  });

  test('con el mismo aviso cuando hay caracteres o variables que no corresponden', () => {
    for (const expr of ['emv; activacion', 'emv = 1', '"a"', '`a`', 'emv[0]', '{}', 'emv > 1',
      'Math.PI', 'constructor', 'emv.constructor', 'alert(1)', 'emv * otra', '0x10', '1_000',
      'e5', '1e', '1.5e * emv']) {
      expect(() => evaluar(expr, vals), expr).toThrow(new Error(errorDe(evaluarViejo, expr, vals)));
    }
  });

  test('un resultado que no es número se rechaza con el mismo aviso', () => {
    expect(() => evaluar('emv / 0', vals)).toThrow('el resultado no es un número');
    expect(() => evaluar('sqrt(-1)', vals)).toThrow('el resultado no es un número');
  });
});

const errorDe = (evalua, expr, vals) => {
  try { evalua(expr, vals); } catch (e) { return e.message; }
  throw new Error('no la rechazó: ' + expr);
};

describe('lo que cambia', () => {
  test('acepta notación científica, que antes se rechazaba', () => {
    expect(evaluar('1e5 * piezas', { piezas: 2 })).toBe(200000);
    expect(evaluar('2.5E-3 * seguidores', { seguidores: 1000 })).toBe(2.5);
    expect(evaluar('seguidores / 1e+3', { seguidores: 4500 })).toBe(4.5);
    expect(evaluar('5.e3', {})).toBe(5000);
    expect(() => evaluarViejo('1e5 * piezas', { piezas: 2 })).toThrow('no conozco la variable "e5"');
  });

  test('rechaza lo que el viejo aceptaba solo por ser JavaScript', () => {
    const vals = { emv: 1000, activacion: 0.5 };
    // --emv era un decremento (999), emv-- devolvía emv, la coma descartaba lo de la izquierda
    // y 010 era el octal 8. Ahora no se entienden, y la pantalla sigue con la original.
    for (const expr of ['--emv', 'emv--', '++emv', 'emv, activacion', '(emv, activacion)', '010 * emv']) {
      expect(resultado(evaluarViejo, expr, vals).ok, expr).toBeTypeOf('number');
      expect(resultado(evaluar, expr, vals), expr).toEqual({ rechaza: true });
    }
  });

  test('una fórmula mal escrita se rechaza con un aviso en español', () => {
    expect(() => evaluar('emv *', { emv: 1 })).toThrow('la fórmula quedó incompleta');
    expect(() => evaluar('(emv', { emv: 1 })).toThrow('la fórmula quedó incompleta');
    expect(() => evaluar('emv)', { emv: 1 })).toThrow('no esperaba ")"');
    expect(() => evaluar('emv emv', { emv: 1 })).toThrow('no esperaba "emv"');
    expect(() => evaluar('emv(2)', { emv: 1 })).toThrow('"emv" no es una función');
  });
});

describe('evaluar', () => {
  test('respeta la precedencia y la asociatividad de siempre', () => {
    expect(evaluar('2 + 3 * 4', {})).toBe(14);
    expect(evaluar('(2 + 3) * 4', {})).toBe(20);
    expect(evaluar('100 / 10 / 2', {})).toBe(5);
    expect(evaluar('10 - 4 - 3', {})).toBe(3);
    expect(evaluar('-2 * -3', {})).toBe(6);
    expect(evaluar('2 ** 3 ** 2', {})).toBe(512);
  });
  test('las funciones son las de Math', () => {
    expect(evaluar('max(1, 5, 3) + min(4, 2) + abs(-1) + sqrt(9) + pow(2, 3)', {})).toBe(5 + 2 + 1 + 3 + 8);
    expect(evaluar('round(2.5) + floor(2.9) + ceil(2.1) + log(1)', {})).toBe(3 + 2 + 3 + 0);
  });
  test('no ve nada del prototipo de los valores', () => {
    expect(() => evaluar('toString', {})).toThrow('no conozco la variable "toString"');
    expect(() => evaluar('__proto__', {})).toThrow('no conozco la variable "__proto__"');
  });
});
