// S76: lo de seguridad de config_equipo (exigir el código a los admins, horas de inactividad), con su respaldo.
// S82: suma los días que dura una sesión mantenida (sesion_dias). supabase-js es de mentira.
import { describe, test, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => ({ pedidos: [], responder: null }));
vi.mock('./cliente.js', () => {
  const consulta = (columnas) => {
    const q = { eq: () => q, maybeSingle: async () => red.responder(columnas) };
    return q;
  };
  return { supabase: { from: () => ({ select: (columnas) => { red.pedidos.push(columnas); return consulta(columnas); } }) } };
});

import { seguridadDe, leerSeguridad, seguridadActual, anotarSeguridad } from './seguridad.js';

beforeEach(() => { red.pedidos.length = 0; red.responder = null; });

describe('seguridadDe', () => {
  test('la fila tal cual', () => {
    expect(seguridadDe({ exigir_codigo_admins: false, inactividad_horas: 8, sesion_dias: 14 }))
      .toEqual({ exigir: false, horas: 8, dias: 14 });
  });
  test('sin fila (o sin las columnas, antes de la migración): se exige el código, 12 horas y 30 días', () => {
    expect(seguridadDe(null)).toEqual({ exigir: true, horas: 12, dias: 30 });
    expect(seguridadDe({})).toEqual({ exigir: true, horas: 12, dias: 30 });
  });
  test('horas y días fuera de rango quedan dentro', () => {
    expect(seguridadDe({ exigir_codigo_admins: true, inactividad_horas: 999, sesion_dias: 999 }))
      .toEqual({ exigir: true, horas: 72, dias: 90 });
  });
});

describe('leerSeguridad', () => {
  test('lee las tres columnas de la fila única', async () => {
    red.responder = () => ({ data: { exigir_codigo_admins: false, inactividad_horas: 6, sesion_dias: 7 }, error: null });
    expect(await leerSeguridad()).toEqual({ exigir: false, horas: 6, dias: 7, sinFila: false });
    expect(red.pedidos).toEqual(['exigir_codigo_admins, inactividad_horas, sesion_dias']);
    expect(seguridadActual()).toEqual({ exigir: false, horas: 6, dias: 7 });
  });
  test('si la base todavía no tiene sesion_dias (frontend antes que la migración), lee las de S76 y usa 30 días', async () => {
    red.responder = (columnas) => (columnas.includes('sesion_dias')
      ? { data: null, error: { code: '42703', message: 'column config_equipo.sesion_dias does not exist' } }
      : { data: { exigir_codigo_admins: false, inactividad_horas: 6 }, error: null });
    expect(await leerSeguridad()).toEqual({ exigir: false, horas: 6, dias: 30, sinFila: false });
    expect(red.pedidos).toEqual(['exigir_codigo_admins, inactividad_horas, sesion_dias', 'exigir_codigo_admins, inactividad_horas']);
  });
  test('si falla todo, lo de por defecto, sin lanzar', async () => {
    red.responder = () => { throw new Error('sin red'); };
    expect(await leerSeguridad()).toEqual({ exigir: true, horas: 12, dias: 30, sinFila: false });
  });
  test('S118: la base contesta sin la fila (no lo deja leerla): lo de por defecto y sinFila', async () => {
    red.responder = () => ({ data: null, error: null });
    expect(await leerSeguridad()).toEqual({ exigir: true, horas: 12, dias: 30, sinFila: true });
  });
  test('S118: un error no es "sin fila"', async () => {
    red.responder = () => ({ data: null, error: { code: '500', message: 'x' } });
    expect((await leerSeguridad()).sinFila).toBe(false);
  });
});

describe('anotarSeguridad', () => {
  test('después de guardar los días, lo demás queda como estaba', async () => {
    red.responder = () => ({ data: { exigir_codigo_admins: false, inactividad_horas: 6, sesion_dias: 30 }, error: null });
    await leerSeguridad();
    expect(anotarSeguridad({ sesion_dias: 10 })).toEqual({ exigir: false, horas: 6, dias: 10 });
    expect(anotarSeguridad({ inactividad_horas: 3 })).toEqual({ exigir: false, horas: 3, dias: 10 });
  });
});
