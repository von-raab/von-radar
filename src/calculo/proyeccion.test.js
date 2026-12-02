// Proyección de una campaña: alcance esperado por persona y los números del paso 3 de "Crear
// campaña". Personas y benchmarks inventados.
import { describe, test, expect } from 'vitest';
import { segFactor, alcanceEsperado, proyectar, hayBench } from './proyeccion.js';

const cfg = { imp_seg_INSTA: 0.2, imp_seg_TIK_TOK: 0.1, emv_imp: 50, activacion: 0.5,
  costo_creador: 1000, costo_producto: 500 };

// Las fórmulas por defecto, escritas a mano: proyectar recibe cómo calcular cada una.
const calc = (k, v) => {
  switch (k) {
    case 'impresiones': return v.seguidores * v.alcance * v.piezas;
    case 'emv': return v.impresiones * v.emv_imp;
    case 'emv_esperado': return v.emv * v.activacion;
    case 'costo_total': return (v.costo_creador + v.costo_producto) * v.creadores;
    case 'roi': return v.emv_esperado / v.costo_total;
    case 'cpm': return v.costo_total / v.impresiones * 1000;
  }
  throw new Error('fórmula desconocida: ' + k);
};

describe('segFactor', () => {
  test('sin seguidores editados, o con una sola cuenta, no reparte nada', () => {
    expect(segFactor({ seg: 80000, cuentas: [{ seg: 10000 }, { seg: 30000 }] })).toBe(1);
    expect(segFactor({ editado: ['seg'], seg: 80000, cuentas: [{ seg: 10000 }] })).toBe(1);
    expect(segFactor({ editado: ['nom'], seg: 80000, cuentas: [{ seg: 10000 }, { seg: 30000 }] })).toBe(1);
  });
  test('con el total editado y varias cuentas, reparte a prorrata', () => {
    expect(segFactor({ editado: ['seg'], seg: 80000, cuentas: [{ seg: 10000 }, { seg: 30000 }] })).toBe(2);
  });
  test('si las cuentas no traen seguidores, no inventa un factor', () => {
    expect(segFactor({ editado: ['seg'], seg: 80000, cuentas: [{ seg: 0 }, {}] })).toBe(1);
  });
});

describe('alcanceEsperado', () => {
  test('suma seguidores por el alcance de cada red', () => {
    const p = { cuentas: [{ red: 'INSTA', seg: 10000 }, { red: 'TIK_TOK', seg: 20000 }] };
    expect(alcanceEsperado(p, cfg)).toBe(4000);   // 10.000·0,2 + 20.000·0,1
  });
  test('una red sin benchmark no suma, y sin nada que sumar es null', () => {
    expect(alcanceEsperado({ cuentas: [{ red: 'YOUTUBE', seg: 10000 }, { red: 'INSTA', seg: 1000 }] }, cfg)).toBe(200);
    expect(alcanceEsperado({ cuentas: [{ red: 'YOUTUBE', seg: 10000 }] }, cfg)).toBeNull();
    expect(alcanceEsperado({ cuentas: [{ red: 'INSTA', seg: 0 }] }, cfg)).toBeNull();
  });
  test('usa los seguidores editados repartidos entre las cuentas', () => {
    const p = { editado: ['seg'], seg: 60000, cuentas: [{ red: 'INSTA', seg: 10000 }, { red: 'TIK_TOK', seg: 20000 }] };
    expect(alcanceEsperado(p, cfg)).toBe(8000);
  });
});

describe('proyectar', () => {
  const pid = new Map([
    ['a', { id: 'a', cuentas: [{ red: 'INSTA', seg: 10000 }, { red: 'TIK_TOK', seg: 20000 }] }],
    ['b', { id: 'b', cuentas: [{ red: 'INSTA', seg: 5000 }] }],
  ]);
  const sel = new Map([['a', 2], ['b', 1]]);   // id → piezas

  test('impresiones, EMV, costo y retorno con las piezas de cada uno', () => {
    expect(proyectar(sel, pid, { red: '', costo: 0 }, cfg, calc)).toEqual({
      n: 2, cuentas: 3, seg: 35000,
      imp: 9000,                // 10.000·0,2·2 + 20.000·0,1·2 + 5.000·0,2·1
      emv: 450000, act: 0.5, impR: 4500, emvR: 225000,
      costoTot: 3000,           // (1.000 + 500) · 2 creadores
      roi: 75,
      cpm: 3000 / 9000 * 1000,
    });
  });

  test('con una red elegida, solo cuentan las cuentas de esa red', () => {
    const r = proyectar(sel, pid, { red: 'INSTA', costo: 0 }, cfg, calc);
    expect([r.cuentas, r.seg, r.imp]).toEqual([2, 15000, 5000]);
  });

  test('con varias plataformas (S36, versión B) cuentan las cuentas de cualquiera de ellas', () => {
    const r = proyectar(sel, pid, { redes: ['INSTA', 'YOUTUBE'], costo: 0 }, cfg, calc);
    expect([r.cuentas, r.seg, r.imp]).toEqual([2, 15000, 5000]);
    const todas = proyectar(sel, pid, { redes: [], costo: 0 }, cfg, calc);
    expect([todas.cuentas, todas.seg]).toEqual([3, 35000]);
  });

  test('el costo por creador del brief manda sobre el de la configuración', () => {
    expect(proyectar(sel, pid, { red: '', costo: 2000 }, cfg, calc).costoTot).toBe(5000);
  });

  test('una red sin benchmark propio usa el de Instagram', () => {
    const yt = new Map([['y', { id: 'y', cuentas: [{ red: 'YOUTUBE', seg: 1000 }] }]]);
    expect(proyectar(new Map([['y', 1]]), yt, { red: '', costo: 0 }, cfg, calc).imp).toBe(200);
  });

  test('alguien que ya no está en la base no suma alcance', () => {
    const r = proyectar(new Map([['b', 1], ['fantasma', 3]]), pid, { red: '', costo: 0 }, cfg, calc);
    expect([r.cuentas, r.seg, r.imp]).toEqual([1, 5000, 1000]);
  });

  test('sin costo no hay retorno, y sin impresiones no hay CPM', () => {
    const gratis = { ...cfg, costo_creador: 0, costo_producto: 0 };
    expect(proyectar(sel, pid, { red: '', costo: 0 }, gratis, calc).roi).toBeNull();
    expect(proyectar(new Map(), pid, { red: '', costo: 0 }, cfg, calc).cpm).toBeNull();
  });

  test('sin tasa de activación se supone que publican todos', () => {
    const r = proyectar(sel, pid, { red: '', costo: 0 }, { ...cfg, activacion: 0 }, calc);
    expect([r.act, r.impR]).toEqual([1, 9000]);
  });
});

// 2026-11-17: el pie de Crear campaña cita la campaña medida de la que salen los benchmarks; sin ella decía
// "undefined publicaciones". hayBench dice si hay con qué citarla.
describe('hayBench', () => {
  test('con la campaña base y publicaciones medidas, sí', () => {
    expect(hayBench({ campana_base: 'Campaña Ficticia', n_posts: 12 })).toBe(true);
  });
  test('vacío, sin campaña o sin publicaciones, no', () => {
    expect(hayBench({})).toBe(false);
    expect(hayBench(null)).toBe(false);
    expect(hayBench({ campana_base: '', n_posts: 12 })).toBe(false);
    expect(hayBench({ campana_base: 'Campaña Ficticia', n_posts: 0 })).toBe(false);
    expect(hayBench({ campana_base: 'Campaña Ficticia' })).toBe(false);
  });
});

// Hallazgo datos-y-calculos-4 (2026-11-18): la referencia de alcance se puede ajustar por tamaño (cfg.ref_tramo).
describe('proyección con la referencia por tamaño', () => {
  const conMacro = { ...cfg, ref_tramo: { Macro: { imp_seg_INSTA: 0.05 } } };
  test('alcanceEsperado usa el alcance del tamaño de la persona', () => {
    const macro = { tramo: 'Macro', seg: 200000, cuentas: [{ red: 'INSTA', seg: 200000 }, { red: 'TIK_TOK', seg: 100000 }] };
    expect(alcanceEsperado(macro, conMacro)).toBe(20000);   // 200.000·0,05 + 100.000·0,1 (TikTok sigue al general)
    const micro = { tramo: 'Micro', seg: 20000, cuentas: [{ red: 'INSTA', seg: 20000 }] };
    expect(alcanceEsperado(micro, conMacro)).toBe(4000);    // 20.000·0,2: Micro no se ajustó
  });
  test('sin tramo, el de sus seguidores', () => {
    expect(alcanceEsperado({ seg: 300000, cuentas: [{ red: 'INSTA', seg: 300000 }] }, conMacro)).toBe(15000);
  });
  test('proyectar usa el alcance del tamaño de cada invitado', () => {
    const pid = new Map([
      ['m', { id: 'm', tramo: 'Macro', seg: 200000, cuentas: [{ red: 'INSTA', seg: 200000 }] }],
      ['n', { id: 'n', tramo: 'Nano', seg: 5000, cuentas: [{ red: 'INSTA', seg: 5000 }] }],
    ]);
    const r = proyectar(new Map([['m', 1], ['n', 2]]), pid, { red: '', costo: 0 }, conMacro, calc);
    expect(r.imp).toBe(200000 * 0.05 + 5000 * 0.2 * 2);
  });
  test('sin ajustes por tamaño, da lo mismo que antes', () => {
    const pid = new Map([['m', { id: 'm', tramo: 'Macro', seg: 200000, cuentas: [{ red: 'INSTA', seg: 200000 }] }]]);
    expect(proyectar(new Map([['m', 1]]), pid, { red: '', costo: 0 }, cfg, calc).imp).toBe(40000);
  });
});
