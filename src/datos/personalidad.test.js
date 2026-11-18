// Bug #16: la personalidad se guarda de a una etiqueta (RPC cambiar_personalidad), no como la lista entera de memoria.
// Sin red: supabase-js es de mentira y anota qué se pidió. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => ({ llamadas: [], respuesta: null, lecturas: [], leer: () => ({ data: [], error: null }) }));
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
    // S83: la relectura de las filas que cambió el lote
    from: tabla => {
      const q = { tabla, pasos: [] };
      red.lecturas.push(q);
      const proxy = new Proxy(q, {
        get: (t, k) => (k === 'then'
          ? (ok, mal) => Promise.resolve(red.leer(q)).then(ok, mal)
          : (...a) => { t.pasos.push([k, a]); return proxy; }),
      });
      return proxy;
    },
  },
}));

import { fijarFilas, filasActuales } from './memoria.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { cambiarPersonalidad, cambiarPersonalidadLote } from './trabajo.js';

const persona = personalidad => ({ id: 'p1', usuario: 'ficticia_1', origen: 'import', personalidad, extra: {} });

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  red.llamadas.length = 0;
  red.lecturas.length = 0;
  red.leer = () => ({ data: [], error: null });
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

describe('cambiarPersonalidadLote (S83)', () => {
  it('manda los ids, la etiqueta y si se pone, y devuelve solo los que cambiaron', async () => {
    red.respuesta = { data: ['p1'], error: null };
    red.leer = () => ({ data: [persona(['Gracioso'])], error: null });
    const r = await cambiarPersonalidadLote(['p1', 'p2'], 'Gracioso', true);
    expect(red.llamadas[0].nombre).toBe('cambiar_personalidad_lote');
    expect(red.llamadas[0].args).toEqual({ p_ids: ['p1', 'p2'], p_etiqueta: 'Gracioso', p_poner: true });
    expect(r.cambiados).toEqual(['p1']);
    expect(r.filas[0].personalidad).toEqual(['Gracioso']);
  });
  it('relee solo los que cambiaron, de a 100, con las columnas de la carga, y deja la memoria al día', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `x${i}`);
    red.respuesta = { data: ids, error: null };
    red.leer = q => ({ data: q.pasos.find(([k]) => k === 'in')[1][1].map(id => ({ ...persona(['Serio']), id })), error: null });
    fijarFilas({ personas: [{ ...persona([]), id: 'x0' }] });
    const r = await cambiarPersonalidadLote(ids, 'Serio', true);
    expect(red.lecturas).toHaveLength(2);
    expect(red.lecturas[0].pasos[0]).toEqual(['select', [COLUMNAS_CARGA.personas]]);
    expect(red.lecturas[0].pasos[1][1][1]).toHaveLength(100);
    expect(red.lecturas[1].pasos[1][1][1]).toHaveLength(50);
    expect(r.filas).toHaveLength(150);
    expect(filasActuales().personas.find(f => f.id === 'x0').personalidad).toEqual(['Serio']);
  });
  it('sin cambios no relee nada', async () => {
    red.respuesta = { data: [], error: null };
    const r = await cambiarPersonalidadLote(['p1'], 'Serio', false);
    expect(r).toEqual({ cambiados: [], filas: [] });
    expect(red.lecturas).toHaveLength(0);
  });
  it('si la relectura falla, el cambio ya está hecho: devuelve los ids sin filas (no lanza)', async () => {
    red.respuesta = { data: ['p1'], error: null };
    red.leer = () => ({ data: null, error: { message: 'Failed to fetch' } });
    expect(await cambiarPersonalidadLote(['p1'], 'Serio', true)).toEqual({ cambiados: ['p1'], filas: [] });
  });
  it('más de 500 (VR010) dice que elijas 500 o menos', async () => {
    red.respuesta = { data: null, error: { code: 'VR010', message: 'demasiados' } };
    await expect(cambiarPersonalidadLote(['p1'], 'Serio', true)).rejects.toMatchObject({ name: 'ErrorGuardado',
      message: 'Son demasiados: elige 500 o menos.' });
  });
});
