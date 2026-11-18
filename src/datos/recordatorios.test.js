// S89: los recordatorios desde el Radar. Sin red: supabase-js es de mentira y contesta lo que el test le pone en la cola
// (como datos/plan.test.js). Todo sintético.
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
vi.mock('./cliente.js', () => ({ supabase: { from: t => red.consulta(t) } }));

import { fijarFilas, filasActuales } from './memoria.js';
import { crearRecordatorio, posponerRecordatorio, marcarRecordatorio, borrarRecordatorio } from './recordatorios.js';
import { COLUMNAS_CARGA } from './cargar.js';

const fila = (id, o = {}) => ({ id, owner: 'u-a', persona_id: 'p1', campana_id: null, propuesta_id: null, texto: null,
  para: '2026-11-19T12:00:00+00:00', pospuesto: 0, hecho_en: null, updated_at: '2026-11-18T10:00:00+00:00', ...o });
const paso = (q, k) => q.pasos.find(([n]) => n === k)?.[1];

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  red.respuestas.length = 0; red.llamadas.length = 0;
  fijarFilas({ recordatorios: [fila(1), fila(2, { campana_id: 'c1', persona_id: null })] });
});

describe('crearRecordatorio', () => {
  it('manda solo la ficha, el texto y para; pide la fila con las columnas de la carga y la deja en memoria', async () => {
    red.respuestas.push({ data: [fila(5, { texto: 'Escribirle' })], error: null });
    const r = await crearRecordatorio({ persona_id: 'p1', texto: '  Escribirle ', para: '2026-11-19T12:00:00.000Z',
      owner: 'u-otra', pospuesto: 4 });
    expect(r.id).toBe(5);
    const q = red.llamadas[0];
    expect(q.destino).toBe('recordatorios');
    expect(paso(q, 'insert')?.[0]).toEqual({ persona_id: 'p1', texto: 'Escribirle', para: '2026-11-19T12:00:00.000Z' });
    expect(paso(q, 'select')?.[0]).toBe(COLUMNAS_CARGA.recordatorios);
    expect(filasActuales()?.recordatorios.map(f => f.id)).toEqual([1, 2, 5]);
  });
  it('un texto vacío va como null', async () => {
    red.respuestas.push({ data: [fila(6)], error: null });
    await crearRecordatorio({ campana_id: 'c1', texto: '   ', para: '2026-11-19T12:00:00.000Z' });
    expect(paso(red.llamadas[0], 'insert')?.[0]).toEqual({ campana_id: 'c1', texto: null, para: '2026-11-19T12:00:00.000Z' });
  });
  it('con 200 sin hacer (VR012), lo dice', async () => {
    red.respuestas.push({ data: null, error: { code: 'VR012', message: 'demasiados recordatorios sin hacer' } });
    await expect(crearRecordatorio({ persona_id: 'p1', para: '2026-11-19T12:00:00.000Z' }))
      .rejects.toMatchObject({ name: 'ErrorGuardado', tipo: 'conflicto', motivo: 'tope-recordatorios',
        message: 'Tienes 200 recordatorios sin hacer: marca alguno como hecho antes de crear otro.' });
  });
  it('si la base no deja (RLS: una campaña que no ve), lanza un ErrorGuardado de permiso', async () => {
    red.respuestas.push({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
    await expect(crearRecordatorio({ campana_id: 'cx', para: '2026-11-19T12:00:00.000Z' }))
      .rejects.toMatchObject({ tipo: 'permiso' });
  });
});

describe('posponerRecordatorio y marcarRecordatorio', () => {
  it('posponer cambia solo para y pospuesto, y deja la fila al día en memoria', async () => {
    red.respuestas.push({ data: [fila(1, { para: '2026-11-20T12:00:00+00:00', pospuesto: 1 })], error: null });
    const r = await posponerRecordatorio(1, { para: '2026-11-20T12:00:00.000Z', pospuesto: 1, texto: 'x' });
    expect(r.pospuesto).toBe(1);
    const q = red.llamadas[0];
    expect(paso(q, 'update')?.[0]).toEqual({ para: '2026-11-20T12:00:00.000Z', pospuesto: 1 });
    expect(paso(q, 'eq')).toEqual(['id', 1]);
    expect(filasActuales()?.recordatorios.find(f => f.id === 1)?.pospuesto).toBe(1);
  });
  it('marcar hecho pone hecho_en; deshacerlo lo vuelve a null', async () => {
    red.respuestas.push({ data: [fila(1, { hecho_en: '2026-11-18T13:00:00+00:00' })], error: null });
    await marcarRecordatorio(1, true);
    const h = paso(red.llamadas[0], 'update')?.[0];
    expect(Object.keys(h)).toEqual(['hecho_en']);
    expect(Date.parse(h.hecho_en)).toBeGreaterThan(Date.now() - 60000);
    red.respuestas.push({ data: [fila(1)], error: null });
    await marcarRecordatorio(1, false);
    expect(paso(red.llamadas[1], 'update')?.[0]).toEqual({ hecho_en: null });
  });
  it('si no cambió ninguna fila (ya no está), es una falla', async () => {
    red.respuestas.push({ data: [], error: null });
    await expect(marcarRecordatorio(9, true)).rejects.toMatchObject({ tipo: 'permiso' });
  });
});

describe('borrarRecordatorio', () => {
  it('borra por id y lo saca de memoria', async () => {
    red.respuestas.push({ data: [{ id: 1 }], error: null });
    await borrarRecordatorio(1);
    expect(paso(red.llamadas[0], 'eq')).toEqual(['id', 1]);
    expect(filasActuales()?.recordatorios.map(f => f.id)).toEqual([2]);
  });
});
