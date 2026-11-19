// S92: la bandeja de avisos desde el Radar. Sin red: supabase-js es de mentira y contesta lo que el test le pone en la
// cola (como datos/favoritos.test.js). Todo sintético.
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

import { leerAvisos, marcarLeidos, marcarSinLeer, marcarTodoLeido, archivarAviso, desarchivarAviso, LIMITE_AVISOS } from './avisos.js';
import { COLUMNAS_CARGA } from './cargar.js';

const aviso = (id, o = {}) => ({ id, para: 'u-a', tipo: 'mencion', de: 'u-b', persona_id: 'p1', campana_id: null, propuesta_id: null,
  nota_id: 3, detalle: { n: 1 }, leido_en: null, archivado_en: null, creado: '2026-11-19T10:00:00Z', ...o });
const pasos = (q, k) => q.pasos.filter(([n]) => n === k).map(([, a]) => a);
const paso = (q, k) => pasos(q, k)[0];

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  red.respuestas.length = 0; red.llamadas.length = 0;
});

describe('leerAvisos', () => {
  it('los no archivados, más nuevos primero, de a 50, con las columnas de la carga', async () => {
    red.respuestas.push({ data: [aviso(2), aviso(1)], error: null });
    expect((await leerAvisos()).map(a => a.id)).toEqual([2, 1]);
    const q = red.llamadas[0];
    expect(q.destino).toBe('avisos');
    expect(paso(q, 'select')?.[0]).toBe(COLUMNAS_CARGA.avisos);
    expect(pasos(q, 'is')).toEqual([['archivado_en', null]]);
    expect(pasos(q, 'order')).toEqual([['creado', { ascending: false }], ['id', { ascending: false }]]);
    expect(paso(q, 'limit')).toEqual([LIMITE_AVISOS]);
    expect(LIMITE_AVISOS).toBe(50);
  });
  it('con "antes", los de antes de esa hora (Ver más)', async () => {
    await leerAvisos({ antes: '2026-11-10T00:00:00Z', limite: 20 });
    const q = red.llamadas[0];
    expect(pasos(q, 'lt')).toEqual([['creado', '2026-11-10T00:00:00Z']]);
    expect(paso(q, 'limit')).toEqual([20]);
  });
  it('si la base falla, lanza el error traducido', async () => {
    red.respuestas.push({ data: null, error: { code: '42501', message: 'permission denied' } });
    await expect(leerAvisos()).rejects.toThrow();
  });
});

describe('marcar', () => {
  it('marcarLeidos: solo leido_en, solo esos ids, y devuelve cómo quedaron', async () => {
    red.respuestas.push({ data: [aviso(1, { leido_en: 'x' }), aviso(2, { leido_en: 'x' })], error: null });
    const r = await marcarLeidos([1, 2]);
    expect(r.map(a => a.id)).toEqual([1, 2]);
    const q = red.llamadas[0];
    expect(paso(q, 'update')?.[0]).toEqual({ leido_en: expect.any(String) });
    expect(pasos(q, 'in')).toEqual([['id', [1, 2]]]);
  });
  it('marcarLeidos sin ids no pide nada', async () => {
    expect(await marcarLeidos([])).toEqual([]);
    expect(red.llamadas).toHaveLength(0);
  });
  it('marcarSinLeer (Deshacer): leido_en en null', async () => {
    red.respuestas.push({ data: [aviso(1)], error: null });
    await marcarSinLeer([1]);
    expect(paso(red.llamadas[0], 'update')?.[0]).toEqual({ leido_en: null });
  });
  it('marcarTodoLeido: todos los míos sin leer (la RLS deja solo los propios)', async () => {
    red.respuestas.push({ data: [aviso(4, { leido_en: 'x' })], error: null });
    expect((await marcarTodoLeido()).map(a => a.id)).toEqual([4]);
    const q = red.llamadas[0];
    expect(pasos(q, 'is')).toEqual([['leido_en', null]]);
  });
  it('archivar y desarchivar: solo archivado_en; si no cambia ninguna fila, es una falla', async () => {
    red.respuestas.push({ data: [aviso(5, { archivado_en: 'x', leido_en: 'x' })], error: null });
    expect((await archivarAviso(5)).archivado_en).toBe('x');
    expect(paso(red.llamadas[0], 'update')?.[0]).toEqual({ archivado_en: expect.any(String) });
    red.respuestas.push({ data: [], error: null });
    await expect(desarchivarAviso(5)).rejects.toThrow(/no te dejó/);
    expect(paso(red.llamadas[1], 'update')?.[0]).toEqual({ archivado_en: null });
  });
});
