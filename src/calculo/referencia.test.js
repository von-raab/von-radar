// La referencia de alcance por tamaño (hallazgo datos-y-calculos-4, 2026-11-18): la proyección usaba un solo alcance
// por pieza, medido con piezas Nano y Micro, para todos los tamaños. Ahora un admin puede ajustarlo por tamaño
// (config_equipo.cfg.ref_tramo) y lo que nadie ajustó sigue al valor de siempre. Valores sintéticos.
import { describe, test, expect } from 'vitest';
import { alcancePorPieza, refTramoDe, tramosMedidos, origenReferencia, tramoDePersona, ajusteDeTramo, refDeCampos }
  from './referencia.js';

const cfg = { imp_seg_INSTA: 0.2, imp_seg_TIK_TOK: 0.1, emv_imp: 50 };
const def = { imp_seg_INSTA: 0.2, imp_seg_TIK_TOK: 0.1, emv_imp: 50 };

describe('alcancePorPieza', () => {
  test('sin ajuste por tamaño, el alcance de siempre para todos los tamaños', () => {
    for (const t of ['Nano', 'Micro', 'Macro', 'Celebrity']) {
      expect(alcancePorPieza('INSTA', t, cfg)).toBe(0.2);
      expect(alcancePorPieza('TIK_TOK', t, cfg)).toBe(0.1);
    }
  });
  test('con un ajuste de un tamaño, ese tamaño lo usa y los demás no', () => {
    const c = { ...cfg, ref_tramo: { Macro: { imp_seg_INSTA: 0.08 } } };
    expect(alcancePorPieza('INSTA', 'Macro', c)).toBe(0.08);
    expect(alcancePorPieza('TIK_TOK', 'Macro', c)).toBe(0.1);   // la otra red del mismo tamaño sigue al general
    expect(alcancePorPieza('INSTA', 'Micro', c)).toBe(0.2);
  });
  test('una red sin alcance propio no inventa uno', () => {
    expect(alcancePorPieza('YOUTUBE', 'Nano', cfg)).toBeUndefined();
  });
});

describe('ajusteDeTramo', () => {
  test('lo fuera de rango o que no es número no cuenta como ajuste', () => {
    expect(ajusteDeTramo({ ref_tramo: { Nano: { imp_seg_INSTA: 50 } } }, 'Nano', 'INSTA')).toBeUndefined();
    expect(ajusteDeTramo({ ref_tramo: { Nano: { imp_seg_INSTA: '0.1' } } }, 'Nano', 'INSTA')).toBeUndefined();
    expect(ajusteDeTramo({}, 'Nano', 'INSTA')).toBeUndefined();
  });
});

describe('refTramoDe', () => {
  test('guarda solo tamaños y redes conocidos, con valores en rango', () => {
    expect(refTramoDe({
      Macro: { imp_seg_INSTA: 0.08, imp_seg_TIK_TOK: 9, otra: 0.1 },
      Gigante: { imp_seg_INSTA: 0.1 },
      Nano: { imp_seg_TIK_TOK: 'x' },
      Celebrity: { imp_seg_TIK_TOK: 0.05 },
    })).toEqual({ Macro: { imp_seg_INSTA: 0.08 }, Celebrity: { imp_seg_TIK_TOK: 0.05 } });
  });
  test('sin nada guardado, o con basura, ningún ajuste', () => {
    expect(refTramoDe(undefined)).toEqual({});
    expect(refTramoDe('x')).toEqual({});
    expect(refTramoDe([1, 2])).toEqual({});
  });
});

describe('tramosMedidos', () => {
  test('los tamaños con piezas en la campaña medida, de menor a mayor', () => {
    expect(tramosMedidos([
      { tramo: 'Micro', piezas: 10, publicaron: 6 },
      { tramo: 'Nano', piezas: 18, publicaron: 12 },
      { tramo: 'Macro', piezas: 0, publicaron: 0 },
    ])).toEqual(['Nano', 'Micro']);
  });
  test('sin eficiencia, ninguno', () => {
    expect(tramosMedidos(undefined)).toEqual([]);
  });
});

describe('origenReferencia', () => {
  const medidos = ['Nano', 'Micro'];
  test('un tamaño medido, sin ajustes: medida', () => {
    expect(origenReferencia('Nano', cfg, def, medidos)).toBe('medida');
  });
  test('un tamaño que no se midió, sin ajustes: usa la de otros tamaños', () => {
    expect(origenReferencia('Macro', cfg, def, medidos)).toBe('prestada');
  });
  test('con el alcance general cambiado en Ajustes: ajustada para todos', () => {
    expect(origenReferencia('Nano', { ...cfg, imp_seg_TIK_TOK: 0.15 }, def, medidos)).toBe('ajustes');
    expect(origenReferencia('Macro', { ...cfg, imp_seg_INSTA: 0.15 }, def, medidos)).toBe('ajustes');
  });
  test('con un ajuste de ese tamaño: ajustada para ese tamaño', () => {
    const c = { ...cfg, imp_seg_INSTA: 0.15, ref_tramo: { Macro: { imp_seg_TIK_TOK: 0.05 } } };
    expect(origenReferencia('Macro', c, def, medidos)).toBe('tramo');
    expect(origenReferencia('Nano', c, def, medidos)).toBe('ajustes');
  });
  test('sin saber qué tamaños se midieron, no dice que es prestada', () => {
    expect(origenReferencia('Celebrity', cfg, def, [])).toBe('medida');
  });
});

describe('tramoDePersona', () => {
  test('el tramo de la persona o, sin él, el de sus seguidores', () => {
    expect(tramoDePersona({ tramo: 'Macro', seg: 10 })).toBe('Macro');
    expect(tramoDePersona({ seg: 2_000_000 })).toBe('Celebrity');
    expect(tramoDePersona({ tramo: 'raro', seg: 50_000 })).toBe('Micro');
  });
});

describe('refDeCampos (los campos por tamaño de Ajustes)', () => {
  const leer = t => Number(String(t).replace(',', '.'));
  const campo = (tramo, red, texto, tocado = true) => ({ tramo, red, texto, tocado });
  test('un campo escrito queda como ajuste de ese tamaño (en fracción)', () => {
    expect(refDeCampos([campo('Macro', 'INSTA', '8')], {}, leer))
      .toEqual({ ref: { Macro: { imp_seg_INSTA: 0.08 } }, malos: [] });
  });
  test('un campo vaciado vuelve al general; uno que nadie tocó queda como estaba', () => {
    const actual = { Macro: { imp_seg_INSTA: 0.08, imp_seg_TIK_TOK: 0.05 } };
    expect(refDeCampos([campo('Macro', 'INSTA', ''), campo('Macro', 'TIK_TOK', '5', false)], actual, leer))
      .toEqual({ ref: { Macro: { imp_seg_TIK_TOK: 0.05 } }, malos: [] });
  });
  test('lo que no es número o queda fuera de rango se avisa en su campo', () => {
    const r = refDeCampos([campo('Nano', 'INSTA', 'mucho'), campo('Celebrity', 'TIK_TOK', '900')], {}, leer);
    expect(r.malos).toEqual([{ i: 0, motivo: 'No es un número.' }, { i: 1, motivo: 'Fuera de rango: no se guardó.' }]);
    expect(r.ref).toEqual({});
  });
});
