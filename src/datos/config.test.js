// S66 (U18): guardar la configuración del equipo con un error sin causa conocida dice qué hacer y el código, igual que
// el resto de los guardados (datos/trabajo.js). Sin red: supabase-js es de mentira. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => ({ respuesta: null }));
vi.mock('./cliente.js', () => {
  const q = { update: () => q, eq: () => q, select: async () => red.respuesta };
  return { supabase: { from: () => q } };
});
vi.mock('./memoria.js', () => ({ anotarFilas: () => {} }));

import { guardarConfig } from './config.js';

describe('guardarConfig', () => {
  beforeEach(() => { vi.stubGlobal('navigator', { onLine: true }); return () => vi.unstubAllGlobals(); });
  it('un error sin causa conocida dice qué hacer y lleva el código', async () => {
    red.respuesta = { data: null, error: { code: '23514', message: 'check' } };
    const e = await guardarConfig({ cfg: {} }, 1).catch(x => x);
    expect(e.tipo).toBe('base');
    expect(e.generico).toBe(true);
    expect(e.message).toBe('Vuelve a intentar; si sigue pasando, avísale a un admin (código 23514).');
  });
});
