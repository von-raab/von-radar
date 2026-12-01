import { describe, it, test, expect, beforeAll, afterAll } from 'vitest';
import { resumirActividad, rangoPeriodo, PERIODOS, accionesAdmin } from './actividad.js';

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

// BUG-12 (S116): Auditoría y Eficiencia cuentan "hoy", 7, 30 y 90 días desde la medianoche de Chile, no la del aparato.
// Se prueba con el aparato en Madrid: a las 22:00 de Chile del 9 de junio allá ya es el 10 a las 04:00.
describe('rangoPeriodo', () => {
  const ahora = new Date('2026-10-15T15:30:00Z');
  const TZ = process.env.TZ;
  beforeAll(() => { process.env.TZ = 'Europe/Madrid'; });
  afterAll(() => { if (TZ === undefined) delete process.env.TZ; else process.env.TZ = TZ; });

  it('BUG-12: hoy parte en la medianoche de Chile, aunque el aparato ya esté en el día siguiente', () => {
    expect(rangoPeriodo('hoy', new Date('2026-06-10T02:00:00Z')).desde).toBe('2026-06-09T04:00:00.000Z');
  });

  it('BUG-12: 7, 30 y 90 días desde la medianoche de Chile del primer día (hoy cuenta como uno)', () => {
    const junio = new Date('2026-06-10T02:00:00Z');
    expect(rangoPeriodo('7', junio).desde).toBe('2026-06-03T04:00:00.000Z');
    expect(rangoPeriodo('30', junio).desde).toBe('2026-05-11T04:00:00.000Z');
    // en abril el primer día está en el horario de verano (UTC−3)
    expect(rangoPeriodo('90', new Date('2026-04-06T15:00:00Z')).desde).toBe('2026-01-07T03:00:00.000Z');
    expect(rangoPeriodo('7', ahora).desde).toBe('2026-10-09T03:00:00.000Z');
  });

  it('BUG-12: el domingo en que empieza el horario de verano, hoy parte a la 01:00 (las 00:00 no existen)', () => {
    expect(rangoPeriodo('hoy', new Date('2026-09-06T15:00:00Z')).desde).toBe('2026-09-06T04:00:00.000Z');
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

// S76: las acciones de admin (las deja la Edge Function admin-usuarios en actividad, tipo admin_*).
describe('accionesAdmin (S76)', () => {
  test('solo las admin_*, la más nueva primero, con el texto de cada una', () => {
    const filas = [
      { tipo: 'vista', detalle: { vista: 'home' }, creado: '2026-11-10T10:00:00Z' },
      { tipo: 'admin_crear', detalle: { usuario: 'ana.prueba', rol: 'equipo' }, creado: '2026-11-10T10:01:00Z' },
      { tipo: 'admin_cambiar_rol', detalle: { usuario: 'ana.prueba', rol: 'admin' }, creado: '2026-11-10T10:03:00Z' },
      { tipo: 'admin_cambiar_clave', detalle: { usuario: 'ana.prueba' }, creado: '2026-11-10T10:02:00Z' },
      { tipo: 'admin_quitar_factor', detalle: { usuario: 'ana.prueba' }, creado: '2026-11-10T10:04:00Z' },
      { tipo: 'admin_eliminar', detalle: { usuario: 'ana.prueba' }, creado: '2026-11-10T10:05:00Z' },
      { tipo: 'admin_enviar_enlace', detalle: { usuario: 'ana.prueba' }, creado: '2026-11-10T10:06:00Z' },
    ];
    expect(accionesAdmin(filas)).toEqual([
      { tipo: 'admin_enviar_enlace', texto: 'Le envió a ana.prueba el enlace para crear su contraseña', creado: '2026-11-10T10:06:00Z' },
      { tipo: 'admin_eliminar', texto: 'Eliminó a ana.prueba', creado: '2026-11-10T10:05:00Z' },
      { tipo: 'admin_quitar_factor', texto: 'Quitó el código de verificación de ana.prueba', creado: '2026-11-10T10:04:00Z' },
      { tipo: 'admin_cambiar_rol', texto: 'Cambió el rol de ana.prueba a admin', creado: '2026-11-10T10:03:00Z' },
      { tipo: 'admin_cambiar_clave', texto: 'Cambió la contraseña de ana.prueba', creado: '2026-11-10T10:02:00Z' },
      { tipo: 'admin_crear', texto: 'Creó a ana.prueba (equipo)', creado: '2026-11-10T10:01:00Z' },
    ]);
  });
  test('un tipo admin_ desconocido o sin detalle se muestra igual, sin romper', () => {
    expect(accionesAdmin([{ tipo: 'admin_otra', detalle: null, creado: 'x' }]))
      .toEqual([{ tipo: 'admin_otra', texto: 'Acción de admin (admin_otra)', creado: 'x' }]);
    expect(accionesAdmin([{ tipo: 'admin_crear', detalle: {}, creado: 'x' }])[0].texto).toBe('Creó a alguien');
    expect(accionesAdmin(null)).toEqual([]);
  });
  test('las admin_* no cuentan en el resumen de uso', () => {
    const r = resumirActividad([{ tipo: 'admin_crear', detalle: { usuario: 'a' }, creado: '2026-11-10T10:00:00Z' }]);
    expect(r.sesiones + r.fichas + r.busquedas + r.campanas + r.altas + r.ediciones).toBe(0);
  });
});
