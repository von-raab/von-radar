// S86: el Historial desde el Radar (la RPC linea_de_tiempo y la tabla notas). Sin red: supabase-js es de mentira y
// contesta lo que el test le pone en la cola (como datos/responsables.test.js). Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => {
  const r = { respuestas: [], llamadas: [], canales: [], quitados: [] };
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
  r.canal = nombre => {
    const c = { nombre, on: [], suscrito: false };
    c.api = {
      on: (tipo, filtro, fn) => { c.on.push({ tipo, filtro, fn }); return c.api; },
      subscribe: () => { c.suscrito = true; return c.api; },
    };
    r.canales.push(c);
    return c.api;
  };
  return r;
});
vi.mock('./cliente.js', () => ({
  supabase: {
    from: t => red.consulta(t),
    rpc: (n, args) => { const q = red.consulta('rpc:' + n); red.llamadas[red.llamadas.length - 1].args = args; return q; },
    channel: n => red.canal(n),
    removeChannel: c => { red.quitados.push(c); return Promise.resolve(); },
  },
}));

import { leerLineaDeTiempo, contarSistema, crearNota, editarNota, borrarNota, volverNota, escucharNotas, COLUMNAS_NOTA } from './historial.js';

const fila = (id, o = {}) => ({ id, persona_id: 'p1', campana_id: null, propuesta_id: null, autor: 'u-a', texto: 'Hola',
  menciones: [], editada_en: null, borrada_en: null, creado: '2026-11-18T12:00:00Z', ...o });
const pasos = q => q.pasos.map(([k, a]) => [k, ...a]);

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  red.respuestas.length = 0; red.llamadas.length = 0; red.canales.length = 0; red.quitados.length = 0;
});

describe('leerLineaDeTiempo', () => {
  it('pide la RPC con la ficha, el cursor del último evento (hora, clase e id), cuántas y si van las del sistema', async () => {
    red.respuestas.push({ data: [{ clase: 'nota', id: 1 }], error: null });
    const antes = { creado: '2026-11-18T10:00:00.123456+00:00', clase: 'cambio', id: 41 };
    const r = await leerLineaDeTiempo({ tipo: 'campana', id: 'c1', antes, sistema: true });
    expect(r).toEqual([{ clase: 'nota', id: 1 }]);
    expect(red.llamadas[0].destino).toBe('rpc:linea_de_tiempo');
    expect(red.llamadas[0].args).toEqual({ p_tipo: 'campana', p_id: 'c1', p_antes: '2026-11-18T10:00:00.123456+00:00',
      p_limite: 50, p_sistema: true, p_antes_clase: 'cambio', p_antes_id: 41 });
  });
  it('el id va como texto (el de la propuesta es un número) y sin "antes" el cursor va null', async () => {
    red.respuestas.push({ data: null, error: null });
    expect(await leerLineaDeTiempo({ tipo: 'propuesta', id: 7 })).toEqual([]);
    expect(red.llamadas[0].args).toMatchObject({ p_id: '7', p_antes: null, p_sistema: false, p_antes_clase: null, p_antes_id: null });
  });
  it('si falla lanza un ErrorGuardado', async () => {
    red.respuestas.push({ data: null, error: { code: 'XX000', message: 'falla' } });
    await expect(leerLineaDeTiempo({ tipo: 'persona', id: 'p1' })).rejects.toMatchObject({ name: 'ErrorGuardado' });
  });
});

describe('contarSistema', () => {
  it('cuenta los cambios del sistema de esa ficha sin traer filas', async () => {
    red.respuestas.push({ data: null, error: null, count: 4 });
    expect(await contarSistema({ tipo: 'persona', id: 'p1' })).toBe(4);
    expect(red.llamadas[0].destino).toBe('historial');
    expect(pasos(red.llamadas[0])).toEqual([['select', 'id', { count: 'exact', head: true }], ['eq', 'persona_id', 'p1'],
      ['eq', 'origen', 'sistema']]);
  });
  it('la columna depende de la ficha; si falla, null (el interruptor dice solo "Mostrar cambios del sistema")', async () => {
    red.respuestas.push({ data: null, error: { code: 'XX000', message: 'x' } });
    expect(await contarSistema({ tipo: 'propuesta', id: 7 })).toBeNull();
    expect(pasos(red.llamadas[0])[1]).toEqual(['eq', 'propuesta_id', 7]);
  });
});

describe('las notas', () => {
  it('crearNota inserta en la ficha (sin autor ni fecha: los pone la base) y devuelve la fila', async () => {
    red.respuestas.push({ data: [fila(9)], error: null });
    expect(await crearNota({ tipo: 'campana', id: 'c1', texto: '  Hola  ', menciones: ['u-b'] })).toEqual(fila(9));
    expect(red.llamadas[0].destino).toBe('notas');
    expect(pasos(red.llamadas[0])).toEqual([['insert', { campana_id: 'c1', texto: 'Hola', menciones: ['u-b'] }],
      ['select', COLUMNAS_NOTA]]);
  });
  it('editarNota cambia el texto y las menciones; si la base no cambia ninguna fila, es un permiso', async () => {
    red.respuestas.push({ data: [fila(9, { texto: 'Otra' })], error: null });
    expect((await editarNota(9, { texto: 'Otra', menciones: [] })).texto).toBe('Otra');
    expect(pasos(red.llamadas[0])).toEqual([['update', { texto: 'Otra', menciones: [] }], ['eq', 'id', 9], ['select', COLUMNAS_NOTA]]);
    red.respuestas.push({ data: [], error: null });
    await expect(editarNota(9, { texto: 'x', menciones: [] })).rejects.toMatchObject({ tipo: 'permiso' });
  });
  it('borrarNota pone borrada_en y volverNota la saca', async () => {
    red.respuestas.push({ data: [fila(9, { borrada_en: '2026-11-18T12:05:00Z' })], error: null });
    await borrarNota(9);
    expect(pasos(red.llamadas[0])[0][0]).toBe('update');
    expect(typeof pasos(red.llamadas[0])[0][1].borrada_en).toBe('string');
    red.respuestas.push({ data: [fila(9)], error: null });
    await volverNota(9);
    expect(pasos(red.llamadas[1])[0]).toEqual(['update', { borrada_en: null }]);
  });
});

describe('escucharNotas', () => {
  it('escucha las notas de esa ficha y entrega cada cambio; al dejar de escuchar, quita el canal', () => {
    const vistos = [];
    const dejar = escucharNotas('persona', 'p1', c => vistos.push(c));
    const c = red.canales[0];
    expect(c.suscrito).toBe(true);
    expect(c.on[0].filtro).toEqual({ event: '*', schema: 'public', table: 'notas', filter: 'persona_id=eq.p1' });
    c.on[0].fn({ eventType: 'INSERT', new: fila(3), old: {} });
    expect(vistos).toEqual([{ tipo: 'INSERT', fila: fila(3) }]);
    dejar();
    expect(red.quitados).toHaveLength(1);
    c.on[0].fn({ eventType: 'INSERT', new: fila(4), old: {} });
    expect(vistos).toHaveLength(1);
  });
});
