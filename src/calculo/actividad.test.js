import { describe, it, expect } from 'vitest';
import { resumirActividad, rangoPeriodo, PERIODOS } from './actividad.js';

const fila = (tipo, detalle = {}) => ({ tipo, detalle, creado: '2026-10-10T12:00:00Z' });

describe('resumirActividad', () => {
  it('cuenta cada tipo de evento', () => {
    const r = resumirActividad([
      fila('sesion'), fila('ficha', { persona_id: 'ig:a' }), fila('ficha', { persona_id: 'ig:b' }),
      fila('ficha', { persona_id: 'ig:a' }), fila('busqueda'), fila('busqueda'), fila('duelo'),
      fila('campana'), fila('alta'), fila('edicion'), fila('edicion'),
    ]);
    expect(r).toMatchObject({ sesiones: 1, fichas: 3, busquedas: 2, duelos: 1, campanas: 1, altas: 1, ediciones: 2 });
  });

  it('suma el tiempo con la pestaña visible y cuenta las vistas por nombre', () => {
    const r = resumirActividad([
      fila('tiempo', { seg: 300 }), fila('tiempo', { seg: 45 }),
      fila('vista', { vista: 'busca' }), fila('vista', { vista: 'busca' }), fila('vista', { vista: 'home' }),
    ]);
    expect(r.seg).toBe(345);
    expect(r.vistas).toEqual({ busca: 2, home: 1 });
  });

  it('sin filas da todo en cero', () => {
    expect(resumirActividad([])).toEqual({ sesiones: 0, fichas: 0, busquedas: 0, duelos: 0, campanas: 0, altas: 0,
      ediciones: 0, seg: 0, vistas: {}, ultima: null });
  });

  it('ignora tipos que no conoce y tiempos que no son números', () => {
    const r = resumirActividad([fila('otro'), fila('tiempo', { seg: 'x' }), fila('tiempo', { seg: -5 }), fila('vista', {})]);
    expect(r.seg).toBe(0);
    expect(r.vistas).toEqual({});
  });

  it('guarda la fecha del último evento', () => {
    const r = resumirActividad([
      { tipo: 'sesion', detalle: {}, creado: '2026-10-01T10:00:00Z' },
      { tipo: 'ficha', detalle: {}, creado: '2026-10-03T10:00:00Z' },
      { tipo: 'ficha', detalle: {}, creado: '2026-10-02T10:00:00Z' },
    ]);
    expect(r.ultima).toBe('2026-10-03T10:00:00Z');
  });
});

describe('rangoPeriodo', () => {
  const ahora = new Date('2026-10-15T15:30:00');

  it('7 días: desde la medianoche local de hace 6 días', () => {
    const { desde } = rangoPeriodo('7', ahora);
    const d = new Date(desde);
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 10, 9, 0, 0]);
  });

  it('hoy: desde la medianoche local de hoy', () => {
    const d = new Date(rangoPeriodo('hoy', ahora).desde);
    expect([d.getDate(), d.getHours()]).toEqual([15, 0]);
  });

  it('todo: sin fecha de inicio', () => {
    expect(rangoPeriodo('todo', ahora)).toEqual({ desde: null });
  });

  it('un período que no existe es "todo"', () => {
    expect(rangoPeriodo('nada', ahora)).toEqual({ desde: null });
  });

  it('cada período de la lista tiene su etiqueta', () => {
    expect(PERIODOS.map(p => p[0])).toEqual(['hoy', '7', '30', '90', 'todo']);
    PERIODOS.forEach(([, lbl]) => expect(lbl).toBeTruthy());
  });
});
