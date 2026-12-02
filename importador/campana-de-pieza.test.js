// La campaña de una pieza nueva, solo cuando no hay duda (mejoras 2026-11-18: las 28 piezas sin campaña).
import { describe, test, expect } from 'vitest';
import { asignarCampanas } from './campana-de-pieza.js';

const pieza = (extra = {}) => ({ persona_id: 'p1', link: 'https://example.com/post/1', fecha: '2026-08-10', ...extra });
const agosto = { id: 'c-ago', desde: '2026-08-01', hasta: '2026-08-31' };
const septiembre = { id: 'c-sep', desde: '2026-09-01', hasta: '2026-09-30' };
const enAgostoTambien = { id: 'c-ago-2', desde: '2026-08-05', hasta: '2026-08-20' };
const sinFechas = { id: 'pool', desde: null, hasta: null };
const en = (persona_id, campana_id) => ({ persona_id, campana_id });

describe('asignarCampanas', () => {
  test('el creador está en una sola campaña cuyo período incluye la fecha: se le asigna', () => {
    const r = asignarCampanas([pieza()], { campanas: [agosto, septiembre], creadores: [en('p1', 'c-ago'), en('p1', 'c-sep')] });
    expect(r.filas[0].campana_id).toBe('c-ago');
    expect(r).toMatchObject({ asignadas: 1, sinAsignar: 0 });
  });

  test('los bordes del período cuentan (desde y hasta inclusive)', () => {
    const r = asignarCampanas([pieza({ fecha: '2026-08-01' }), pieza({ link: 'x2', fecha: '2026-08-31' })],
      { campanas: [agosto], creadores: [en('p1', 'c-ago')] });
    expect(r.filas.map(f => f.campana_id)).toEqual(['c-ago', 'c-ago']);
  });

  test('dos campañas del creador incluyen la fecha: no se elige ninguna', () => {
    const r = asignarCampanas([pieza()], { campanas: [agosto, enAgostoTambien], creadores: [en('p1', 'c-ago'), en('p1', 'c-ago-2')] });
    expect(r.filas[0].campana_id).toBeNull();
    expect(r).toMatchObject({ asignadas: 0, sinAsignar: 1 });
  });

  test('una campaña del creador sin período declarado podría ser la suya: tampoco se elige', () => {
    const r = asignarCampanas([pieza()], { campanas: [agosto, sinFechas], creadores: [en('p1', 'c-ago'), en('p1', 'pool')] });
    expect(r.filas[0].campana_id).toBeNull();
  });

  test('fuera de todo período, sin fecha o de alguien que no está en ninguna campaña: sin asignar', () => {
    const r = asignarCampanas([pieza({ fecha: '2026-07-31' }), pieza({ link: 'x2', fecha: null }), pieza({ link: 'x3', persona_id: 'p2' })],
      { campanas: [agosto], creadores: [en('p1', 'c-ago')] });
    expect(r.filas.map(f => f.campana_id)).toEqual([null, null, null]);
    expect(r).toMatchObject({ asignadas: 0, sinAsignar: 3 });
  });

  test('solo cuentan las campañas del creador, no las de otros', () => {
    const r = asignarCampanas([pieza()], { campanas: [agosto, enAgostoTambien], creadores: [en('p1', 'c-ago'), en('p2', 'c-ago-2')] });
    expect(r.filas[0].campana_id).toBe('c-ago');
  });

  test('una participación repetida (del JSON y de la base) cuenta una vez', () => {
    const r = asignarCampanas([pieza()], { campanas: [agosto, agosto], creadores: [en('p1', 'c-ago'), en('p1', 'c-ago')] });
    expect(r.filas[0].campana_id).toBe('c-ago');
  });

  test('no toca las filas que recibe', () => {
    const p = pieza();
    asignarCampanas([p], { campanas: [agosto], creadores: [en('p1', 'c-ago')] });
    expect(p).not.toHaveProperty('campana_id');
  });
});
