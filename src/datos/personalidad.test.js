// Bug #16: la personalidad se guarda de a una etiqueta (RPC cambiar_personalidad), no como la lista entera de memoria.
// Sin red: supabase-js es de mentira y anota qué se pidió. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => ({ llamadas: [], respuesta: null }));
vi.mock('./cliente.js', () => ({
  supabase: {
    rpc: (nombre, args) => {
      const q = { nombre, args, pasos: [] };
      red.llamadas.push(q);
      const proxy = new Proxy(q, {
        get: (t, k) => (k === 'then'
          ? (ok, mal) => Promise.resolve(red.respuesta).then(ok, mal)
          : (...a) => { t.pasos.push([k, a]); return proxy; }),
      });
      return proxy;
    },
  },
}));

import { fijarFilas, filasActuales } from './memoria.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { cambiarPersonalidad } from './trabajo.js';

const persona = personalidad => ({ id: 'p1', usuario: 'ficticia_1', origen: 'import', personalidad, extra: {} });

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  red.llamadas.length = 0;
  fijarFilas({ personas: [persona([])] });
});

describe('cambiarPersonalidad', () => {
  it('manda solo la etiqueta y si se pone o se quita, con las columnas de la carga', async () => {
    red.respuesta = { data: [persona(['Gracioso', 'Serio'])], error: null };
    const filas = await cambiarPersonalidad('p1', 'Serio', true);
    expect(red.llamadas).toHaveLength(1);
    expect(red.llamadas[0].nombre).toBe('cambiar_personalidad');
    expect(red.llamadas[0].args).toEqual({ p_persona_id: 'p1', p_etiqueta: 'Serio', p_poner: true });
    expect(red.llamadas[0].pasos).toEqual([['select', [COLUMNAS_CARGA.personas]]]);
    expect(filas[0].personalidad).toEqual(['Gracioso', 'Serio']);
  });
  it('deja la fila de memoria como quedó en la base (con las etiquetas de los demás)', async () => {
    red.respuesta = { data: [persona(['Gracioso', 'Serio'])], error: null };
    await cambiarPersonalidad('p1', 'Serio', true);
    expect(filasActuales().personas[0].personalidad).toEqual(['Gracioso', 'Serio']);
  });
  it('sin ninguna fila (sin permiso o el creador ya no está) lanza un ErrorGuardado', async () => {
    red.respuesta = { data: [], error: null };
    await expect(cambiarPersonalidad('p1', 'Serio', false)).rejects.toMatchObject({ name: 'ErrorGuardado' });
  });
});
