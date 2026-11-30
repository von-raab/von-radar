// S66 (U18): guardar la configuración del equipo con un error sin causa conocida dice qué hacer y el código, igual que
// el resto de los guardados (datos/trabajo.js). Sin red: supabase-js es de mentira. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// `respuesta`: lo que devuelve el guardado (update … select). `relectura`: lo que devuelve volver a leer la fila.
const red = vi.hoisted(() => ({ respuesta: null, relectura: null, lecturas: 0 }));
vi.mock('./cliente.js', () => {
  const guardar = { eq: () => guardar, select: async () => red.respuesta };
  const leer = { eq: () => leer, maybeSingle: async () => red.relectura };
  return { supabase: { from: () => ({
    update: () => guardar,
    select: () => { red.lecturas++; return leer; },
  }) } };
});
vi.mock('./memoria.js', () => ({ anotarFilas: () => {} }));

import { guardarConfig } from './config.js';

describe('guardarConfig', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
    red.relectura = null; red.lecturas = 0;
    return () => vi.unstubAllGlobals();
  });
  it('guardado: devuelve la versión nueva sin volver a leer', async () => {
    red.respuesta = { data: [{ version: 8 }], error: null };
    expect(await guardarConfig({ cfg: {} }, 7)).toEqual({ version: 8 });
    expect(red.lecturas).toBe(0);
  });
  it('0 filas y otra versión en la base: alguien más guardó (conflicto)', async () => {
    red.respuesta = { data: [], error: null };
    red.relectura = { data: { version: 8, exigir_codigo_admins: true }, error: null };
    const e = await guardarConfig({ cfg: {} }, 7).catch(x => x);
    expect(e.tipo).toBe('conflicto');
    expect(e.message).toBe('Alguien más guardó la configuración. Recarga para ver la última.');
  });
  // Bug #23: un admin que enciende "Exigir código" sin haber entrado con código pasa a contar como equipo para la base
  // (S76, private.rol_actual): la RLS no deja guardar y antes decía que alguien más había guardado.
  it('0 filas y la misma versión, con el código exigido: lo que falta es entrar con el código', async () => {
    red.respuesta = { data: [], error: null };
    red.relectura = { data: { version: 7, exigir_codigo_admins: true }, error: null };
    const e = await guardarConfig({ inactividad_horas: 8 }, 7).catch(x => x);
    expect(e.tipo).toBe('permiso');
    expect(e.message).toBe('Para cambiar la configuración tienes que entrar con tu código de verificación. Sal y vuelve a '
      + 'entrar: si todavía no tienes uno, el Radar te pide activarlo.');
  });
  it('0 filas y la misma versión, sin el código exigido: la base no le reconoce el rol de admin', async () => {
    red.respuesta = { data: [], error: null };
    red.relectura = { data: { version: 7, exigir_codigo_admins: false }, error: null };
    const e = await guardarConfig({ cfg: {} }, 7).catch(x => x);
    expect(e.tipo).toBe('permiso');
    expect(e.message).toBe('Solo un admin puede cambiar la configuración del equipo.');
  });
  it('sin versión leída (no se filtra por versión), 0 filas es la RLS', async () => {
    red.respuesta = { data: [], error: null };
    red.relectura = { data: { version: 3, exigir_codigo_admins: true }, error: null };
    const e = await guardarConfig({ cfg: {} }, null).catch(x => x);
    expect(e.tipo).toBe('permiso');
  });
  it('0 filas y no se pudo volver a leer: el conflicto de siempre', async () => {
    red.respuesta = { data: [], error: null };
    red.relectura = { data: null, error: { code: '500', message: 'x' } };
    const e = await guardarConfig({ cfg: {} }, 7).catch(x => x);
    expect(e.tipo).toBe('conflicto');
  });
  it('un error sin causa conocida dice qué hacer y lleva el código', async () => {
    red.respuesta = { data: null, error: { code: '23514', message: 'check' } };
    const e = await guardarConfig({ cfg: {} }, 1).catch(x => x);
    expect(e.tipo).toBe('base');
    expect(e.generico).toBe(true);
    expect(e.message).toBe('Vuelve a intentar; si sigue pasando, avísale a un admin (código 23514).');
  });
  it('S106 (R2): "TypeError: Load failed" de Safari es falta de red, no el genérico', async () => {
    red.respuesta = { data: null, error: { message: 'TypeError: Load failed', code: '' }, status: 0 };
    const e = await guardarConfig({ cfg: {} }, 1).catch(x => x);
    expect(e.tipo).toBe('red');
  });
});
