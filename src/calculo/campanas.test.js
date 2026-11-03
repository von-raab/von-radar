// estadoPropio y campanasDe (S31): el estado de una campaña propia por sus fechas, y cuáles son de quien entró.
import { describe, test, expect } from 'vitest';
import { estadoPropio, campanasDe, ESTADO_PROPIO_LBL } from './campanas.js';

const HOY = '2026-10-29';

describe('estadoPropio', () => {
  test('terminada cuando la fecha de término ya pasó', () => {
    expect(estadoPropio({ desde: '2026-09-01', hasta: '2026-10-28' }, HOY)).toBe('terminada');
  });
  test('en curso el último día (hasta == hoy) y entre las dos fechas', () => {
    expect(estadoPropio({ desde: '2026-10-01', hasta: HOY }, HOY)).toBe('en_curso');
    expect(estadoPropio({ desde: HOY, hasta: '2026-11-28' }, HOY)).toBe('en_curso');
  });
  test('borrador si todavía no empieza o no tiene fecha de inicio', () => {
    expect(estadoPropio({ desde: '2026-11-02', hasta: '2026-12-01' }, HOY)).toBe('borrador');
    expect(estadoPropio({ desde: null, hasta: null }, HOY)).toBe('borrador');
    expect(estadoPropio({}, HOY)).toBe('borrador');
  });
  test('cada estado tiene su etiqueta', () => {
    for (const e of ['borrador', 'en_curso', 'terminada']) expect(ESTADO_PROPIO_LBL[e]).toBeTruthy();
  });
});

describe('campanasDe', () => {
  const L = [
    { id: 'a', created_by: 'u1', updated_at: '2026-10-01T10:00:00Z' },
    { id: 'b', created_by: 'u2', updated_at: '2026-10-05T10:00:00Z' },
    { id: 'c', created_by: 'u1', updated_at: '2026-10-07T10:00:00Z' },
    { id: 'd', created_by: null, updated_at: '2026-10-09T10:00:00Z' },
  ];
  test('solo las creadas por esa persona, la más nueva primero', () => {
    expect(campanasDe(L, 'u1').map(c => c.id)).toEqual(['c', 'a']);
  });
  test('sin quien no hay ninguna, y una campaña sin autor no es de nadie', () => {
    expect(campanasDe(L, null)).toEqual([]);
    expect(campanasDe(L, undefined)).toEqual([]);
    expect(campanasDe(L, 'u3')).toEqual([]);
  });
  test('no cambia la lista que recibe', () => {
    const copia = L.map(c => ({ ...c }));
    campanasDe(L, 'u1');
    expect(L).toEqual(copia);
  });
});
