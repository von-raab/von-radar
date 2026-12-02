// S81: los responsables desde el Radar. Sin red: supabase-js es de mentira y contesta lo que el test le pone en la
// cola (como datos/trabajo.test.js). Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => {
  const r = { respuestas: [], llamadas: [] };
  r.consulta = destino => {
    const q = { destino, pasos: [] };
    r.llamadas.push(q);
    const proxy = new Proxy(q, {
      get: (t, k) => (k === 'then'
        ? (ok, mal) => Promise.resolve(r.respuestas.shift() ?? { data: [], error: null }).then(ok, mal)
        : (...a) => { t.pasos.push([k, a]); return proxy; }),
    });
    return proxy;
  };
  return r;
});
vi.mock('./cliente.js', () => ({
  supabase: { from: t => red.consulta(t), rpc: n => red.consulta('rpc:' + n) },
}));

import { fijarFilas, filasActuales } from './memoria.js';
import { leerEquipo, olvidarEquipo, equipoYaLeido, agregarResponsable, quitarResponsable } from './responsables.js';

const fila = (id, o = {}) => ({ id, campana_id: 'c1', propuesta_id: null, user_id: 'u-b', agregado_por: 'u-a', created_at: '2026-11-16T10:00:00Z', ...o });

beforeEach(() => {
  // en Node no hay navigator: sin esto todo se leería como "sin conexión"
  vi.stubGlobal('navigator', { onLine: true });
  red.respuestas.length = 0; red.llamadas.length = 0;
  fijarFilas({ responsables: [fila(1, { user_id: 'u-a' })] });
  olvidarEquipo();
});

describe('leerEquipo', () => {
  it('pide equipo_asignable una sola vez y lo recuerda', async () => {
    red.respuestas.push({ data: [{ user_id: 'u-a', nombre: 'Ana' }], error: null });
    expect(await leerEquipo()).toEqual([{ user_id: 'u-a', nombre: 'Ana' }]);
    expect(await leerEquipo()).toEqual([{ user_id: 'u-a', nombre: 'Ana' }]);
    expect(red.llamadas.map(l => l.destino)).toEqual(['rpc:equipo_asignable']);
  });
  it('si falla lanza, y la próxima vez lo vuelve a pedir', async () => {
    red.respuestas.push({ data: null, error: { code: '42501', message: 'permission denied' } });
    await expect(leerEquipo()).rejects.toMatchObject({ name: 'ErrorGuardado', tipo: 'permiso' });
    red.respuestas.push({ data: [], error: null });
    expect(await leerEquipo()).toEqual([]);
    expect(red.llamadas).toHaveLength(2);
  });
});

describe('equipoYaLeido', () => {
  it('es null mientras no llegó la lista, sin pedirla; después, la lista', async () => {
    expect(equipoYaLeido()).toBeNull();
    expect(red.llamadas).toEqual([]);
    red.respuestas.push({ data: [{ user_id: 'u-a', nombre: 'Ana' }], error: null });
    await leerEquipo();
    expect(equipoYaLeido()).toEqual([{ user_id: 'u-a', nombre: 'Ana' }]);
  });
  it('si falló sigue en null, y olvidarEquipo la olvida', async () => {
    red.respuestas.push({ data: null, error: { code: '42501', message: 'permission denied' } });
    await leerEquipo().catch(() => {});
    expect(equipoYaLeido()).toBeNull();
    red.respuestas.push({ data: [{ user_id: 'u-a', nombre: 'Ana' }], error: null });
    await leerEquipo();
    olvidarEquipo();
    expect(equipoYaLeido()).toBeNull();
  });
});

describe('agregarResponsable', () => {
  it('inserta solo el recurso y la persona (quién lo agregó lo pone la base) y deja la fila en memoria', async () => {
    red.respuestas.push({ data: [fila(2)], error: null });
    expect(await agregarResponsable({ campanaId: 'c1' }, 'u-b')).toEqual(fila(2));
    const [q] = red.llamadas;
    expect(q.destino).toBe('responsables');
    expect(q.pasos[0]).toEqual(['insert', [{ campana_id: 'c1', propuesta_id: null, user_id: 'u-b' }]]);
    expect(filasActuales().responsables.map(f => f.id)).toEqual([1, 2]);
  });
  it('en una propuesta manda propuesta_id', async () => {
    red.respuestas.push({ data: [fila(3, { campana_id: null, propuesta_id: 7 })], error: null });
    await agregarResponsable({ propuestaId: 7 }, 'u-b');
    expect(red.llamadas[0].pasos[0][1][0]).toEqual({ campana_id: null, propuesta_id: 7, user_id: 'u-b' });
  });
  it('si la base no deja (no es quien la creó ni admin), lanza un error de permiso y la memoria no cambia', async () => {
    red.respuestas.push({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
    await expect(agregarResponsable({ campanaId: 'c1' }, 'u-b')).rejects.toMatchObject({ tipo: 'permiso' });
    expect(filasActuales().responsables.map(f => f.id)).toEqual([1]);
  });
});

describe('quitarResponsable', () => {
  it('borra la fila por su id y la saca de memoria', async () => {
    red.respuestas.push({ data: [{ id: 1 }], error: null });
    await quitarResponsable(1);
    expect(red.llamadas[0].pasos.map(p => p[0])).toEqual(['delete', 'eq', 'select']);
    expect(red.llamadas[0].pasos[1]).toEqual(['eq', ['id', 1]]);
    expect(filasActuales().responsables).toEqual([]);
  });
  it('0 filas borradas (la RLS no dejó) es una falla de permiso y la fila sigue en memoria', async () => {
    red.respuestas.push({ data: [], error: null });
    await expect(quitarResponsable(1)).rejects.toMatchObject({ tipo: 'permiso' });
    expect(filasActuales().responsables.map(f => f.id)).toEqual([1]);
  });
});
