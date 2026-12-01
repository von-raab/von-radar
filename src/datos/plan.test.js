// S87: las piezas comprometidas desde el Radar. Sin red: supabase-js es de mentira y contesta lo que el test le pone en
// la cola (datos/consulta-falsa.js). Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./cliente.js', () => import('./consulta-falsa.js').then(m => m.clienteFalso));
import { red, reiniciar } from './consulta-falsa.js';
import { fijarFilas, filasActuales } from './memoria.js';
import { leerPlan, crearPlan, editarPlan, borrarPlan, restaurarPlan, quitarCreadas } from './plan.js';
import { COLUMNAS_CARGA } from './cargar.js';

const fila = (id, o = {}) => ({ id, campana_id: 'c1', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: '2027-03-10',
  estado: 'pendiente', pieza_id: null, orden: 0, created_by: 'u-a', updated_by: 'u-a', updated_at: '2026-11-18T10:00:00Z', ...o });

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  reiniciar();
  fijarFilas({ piezas_plan: [fila(1), fila(2, { campana_id: 'c2' })] });
});

describe('crearPlan', () => {
  it('inserta solo lo que el cliente escribe, pide las filas con las columnas de la carga y las deja en memoria', async () => {
    red.respuestas.push({ data: [fila(5), fila(6, { orden: 1 })], error: null });
    const nuevas = [
      { campana_id: 'c1', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: '2027-03-10', orden: 0, estado: 'publicada' },
      { campana_id: 'c1', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: null, orden: 1 },
    ];
    const r = await crearPlan(nuevas);
    expect(r.map(f => f.id)).toEqual([5, 6]);
    const q = red.llamadas[0];
    expect(q.destino).toBe('piezas_plan');
    const insert = q.pasos.find(([k]) => k === 'insert')?.[1][0];
    expect(insert).toEqual([
      { campana_id: 'c1', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: '2027-03-10', orden: 0 },
      { campana_id: 'c1', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: null, orden: 1 },
    ]);
    expect(q.pasos.find(([k]) => k === 'select')?.[1][0]).toBe(COLUMNAS_CARGA.piezas_plan);
    expect(filasActuales()?.piezas_plan.map(f => f.id)).toEqual([1, 2, 5, 6]);
  });
  it('nada que crear: no pide nada', async () => {
    expect(await crearPlan([])).toEqual([]);
    expect(red.llamadas).toEqual([]);
  });
  it('si la base no deja (RLS), lanza un ErrorGuardado de permiso', async () => {
    red.respuestas.push({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
    await expect(crearPlan([{ campana_id: 'c1', persona_id: 'p1', formato: 'Reel' }]))
      .rejects.toMatchObject({ name: 'ErrorGuardado', tipo: 'permiso' });
  });
});

describe('editarPlan', () => {
  it('cambia solo lo editable y deja la fila al día en memoria', async () => {
    red.respuestas.push({ data: [fila(1, { fecha: '2027-03-12' })], error: null });
    const r = await editarPlan(1, { fecha: '2027-03-12', estado: 'publicada', pieza_id: 3 });
    expect(r.fecha).toBe('2027-03-12');
    const q = red.llamadas[0];
    expect(q.pasos.find(([k]) => k === 'update')?.[1][0]).toEqual({ fecha: '2027-03-12' });
    expect(q.pasos.find(([k]) => k === 'eq')?.[1]).toEqual(['id', 1]);
    expect(filasActuales()?.piezas_plan.find(f => f.id === 1)?.fecha).toBe('2027-03-12');
  });
  it('si no cambió ninguna fila (ya no está o no la ve), es una falla', async () => {
    red.respuestas.push({ data: [], error: null });
    await expect(editarPlan(1, { fecha: null })).rejects.toMatchObject({ tipo: 'permiso' });
  });
});

describe('borrarPlan', () => {
  it('S103 (C1): quita por la RPC quitar_piezas_plan, las saca de memoria y devuelve los ids de papelera', async () => {
    red.respuestas.push({ data: [{ id: 1, papelera: 501 }], error: null });
    expect(await borrarPlan([1])).toEqual({ ids: [1], papelera: [501] });
    expect(red.llamadas[0].destino).toBe('rpc:quitar_piezas_plan');
    expect(red.llamadas[0].args).toEqual({ p_ids: [1] });
    expect(filasActuales()?.piezas_plan.map(f => f.id)).toEqual([2]);
  });
  it('si la base no quitó ninguna (no la ve o ya no estaba), es una falla de permiso y memoria no cambia', async () => {
    red.respuestas.push({ data: [], error: null });
    await expect(borrarPlan([1])).rejects.toMatchObject({ tipo: 'permiso' });
    expect(filasActuales()?.piezas_plan.map(f => f.id)).toEqual([1, 2]);
  });
  it('nada que borrar: no pide nada', async () => {
    expect(await borrarPlan([])).toEqual({ ids: [], papelera: [] });
    expect(red.llamadas).toEqual([]);
  });
});

// S111 (BUG-1): el Deshacer de "Armar" y "Agregar pieza" no se lleva lo que ya tiene trabajo
describe('quitarCreadas', () => {
  it('pide quitar_piezas_creadas y saca de memoria solo las quitadas (y las que ya no estaban)', async () => {
    fijarFilas({ piezas_plan: [fila(1), fila(2, { estado: 'aprobada' }), fila(3)] });
    red.respuestas.push({ data: [{ id: 1, motivo: null }, { id: 2, motivo: 'revision' }, { id: 4, motivo: 'no_esta' }],
      error: null });
    const r = await quitarCreadas([1, 2, 4]);
    expect(red.llamadas[0].destino).toBe('rpc:quitar_piezas_creadas');
    expect(red.llamadas[0].args).toEqual({ p_ids: [1, 2, 4] });
    expect(r).toEqual([{ id: 1, motivo: null }, { id: 2, motivo: 'revision' }, { id: 4, motivo: 'no_esta' }]);
    expect(filasActuales()?.piezas_plan.map(f => f.id)).toEqual([2, 3]);
  });
  it('nada que quitar: no pide nada', async () => {
    expect(await quitarCreadas([])).toEqual([]);
    expect(red.llamadas).toEqual([]);
  });
});

describe('restaurarPlan (S103, C1: el Deshacer de quitar)', () => {
  it('pide restaurar_piezas_plan con los ids de papelera y deja las piezas de vuelta en memoria, con su mismo id', async () => {
    fijarFilas({ piezas_plan: [fila(2, { campana_id: 'c2' })] });
    red.respuestas.push({ data: [fila(1, { estado: 'aprobada', borrador_link: 'https://example.com/b' })], error: null });
    const r = await restaurarPlan([501]);
    expect(red.llamadas[0].destino).toBe('rpc:restaurar_piezas_plan');
    expect(red.llamadas[0].args).toEqual({ p_papelera: [501] });
    expect(r.map(f => [f.id, f.estado])).toEqual([[1, 'aprobada']]);
    expect(filasActuales()?.piezas_plan.map(f => f.id)).toEqual([2, 1]);
  });
  it('S111 (BUG-4): si el creador ya salió de la campaña, dice por qué', async () => {
    red.respuestas.push({ data: null, error: { code: 'VR015', message: 'sin_creador' } });
    await expect(restaurarPlan([501])).rejects.toMatchObject({ tipo: 'conflicto', motivo: 'sin_creador',
      message: 'Esa pieza no volvió: el creador ya no está en la campaña.' });
  });
  it('si ya no se puede (pasaron 24 h), dice por qué', async () => {
    red.respuestas.push({ data: null, error: { code: 'VR015', message: 'vencida' } });
    await expect(restaurarPlan([501])).rejects.toMatchObject({ tipo: 'conflicto', motivo: 'vencida',
      message: 'Pasaron más de 24 horas: ya no se puede deshacer.' });
  });
  it('nada que devolver: no pide nada', async () => {
    expect(await restaurarPlan([])).toEqual([]);
    expect(red.llamadas).toEqual([]);
  });
});

describe('leerPlan', () => {
  it('trae las de una campaña y reemplaza en memoria solo las de esa campaña', async () => {
    red.respuestas.push({ data: [fila(1, { estado: 'publicada', pieza_id: 7 }), fila(9)], error: null });
    const r = await leerPlan('c1');
    expect(r.map(f => f.id)).toEqual([1, 9]);
    expect(red.llamadas[0].pasos.find(([k]) => k === 'eq')?.[1]).toEqual(['campana_id', 'c1']);
    const enMemoria = filasActuales()?.piezas_plan;
    expect(enMemoria?.map(f => f.id).sort()).toEqual([1, 2, 9]);
    expect(enMemoria?.find(f => f.id === 1)?.estado).toBe('publicada');
  });
  it('lo que la base ya no trae de esa campaña sale de memoria', async () => {
    red.respuestas.push({ data: [], error: null });
    await leerPlan('c1');
    expect(filasActuales()?.piezas_plan.map(f => f.id)).toEqual([2]);
  });
});
