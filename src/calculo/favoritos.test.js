// S91 · Lo puro de los favoritos: si una ficha es favorita, el orden de una nueva, lo que muestra la barra, la estrella
// y cómo se nombra en Deshacer. Todo sintético.
import { describe, test, expect } from 'vitest';
import { esFavorito, ordenNuevo, fichasDeBarra, estrella, queFavorito, TOPE_BARRA } from './favoritos.js';

const f = (tipo, ref, orden = 0) => ({ owner: 'u', tipo, ref, orden });

describe('esFavorito', () => {
  test('por tipo y ref (un id numérico vale como texto)', () => {
    const l = [f('persona', 'p1'), f('propuesta', '7')];
    expect(esFavorito(l, { tipo: 'persona', id: 'p1' })).toBe(true);
    expect(esFavorito(l, { tipo: 'propuesta', id: 7 })).toBe(true);
    expect(esFavorito(l, { tipo: 'campana', id: 'p1' })).toBe(false);
    expect(esFavorito([], { tipo: 'persona', id: 'p1' })).toBe(false);
  });
});

describe('ordenNuevo', () => {
  test('va al final: uno más que el mayor; sin favoritos, 0', () => {
    expect(ordenNuevo([])).toBe(0);
    expect(ordenNuevo([f('persona', 'a', 3), f('persona', 'b', 1)])).toBe(4);
  });
});

describe('fichasDeBarra', () => {
  const nombre = (tipo, ref) => (ref === 'oculta' ? null : `${tipo}:${ref}`);
  test('por su orden, con su nombre; las que ya no se ven no salen', () => {
    const l = [f('campana', 'c1', 2), f('persona', 'oculta', 0), f('persona', 'p1', 1)];
    expect(fichasDeBarra(l, nombre)).toEqual({
      items: [{ tipo: 'persona', ref: 'p1', titulo: 'persona:p1' }, { tipo: 'campana', ref: 'c1', titulo: 'campana:c1' }],
      total: 2,
    });
  });
  test('hasta 7 en la barra; total dice cuántos hay (para "Ver todos")', () => {
    const l = Array.from({ length: 10 }, (_, i) => f('persona', 'p' + i, i));
    const b = fichasDeBarra(l, nombre);
    expect(TOPE_BARRA).toBe(7);
    expect(b.items).toHaveLength(7);
    expect(b.items[0].ref).toBe('p0');
    expect(b.total).toBe(10);
  });
  test('a igual orden, el que se marcó antes (como vienen)', () => {
    const l = [f('persona', 'b', 0), f('persona', 'a', 0)];
    expect(fichasDeBarra(l, nombre).items.map(x => x.ref)).toEqual(['b', 'a']);
  });
});

describe('estrella', () => {
  test('dice lo que va a hacer', () => {
    expect(estrella(false)).toEqual({ pulsada: false, accion: 'Agregar a favoritos' });
    expect(estrella(true)).toEqual({ pulsada: true, accion: 'Quitar de favoritos' });
  });
});

describe('queFavorito', () => {
  test('cómo se nombra en el historial de Deshacer', () => {
    expect(queFavorito(true, '@sint_1')).toBe('@sint_1 agregado a favoritos');
    expect(queFavorito(false, 'Campaña Uno')).toBe('Campaña Uno quitado de favoritos');
  });
});
