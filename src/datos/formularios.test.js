// S55 y S95: las respuestas del formulario desde el Radar. Sin red: supabase-js es de mentira y contesta lo que el
// test le pone en la cola (como datos/aprobacion.test.js). Todo sintético.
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

import { leerRespuestas, leerEnvios, COLUMNAS_RESPUESTA } from './formularios.js';

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  red.respuestas.length = 0; red.llamadas.length = 0;
});
const paso = (q, k) => q.pasos.find(([n]) => n === k)?.[1];

describe('las columnas', () => {
  it('desde S95, también la dirección por partes, las variantes y la aprobación', () => {
    for (const c of ['region', 'comuna_cut', 'numero', 'depto', 'referencia', 'variantes', 'acepta_aprobacion', 'nota'])
      expect(COLUMNAS_RESPUESTA.split(', ')).toContain(c);
  });
});

describe('leerRespuestas', () => {
  it('las de un creador en una campaña, la más nueva primero', async () => {
    red.respuestas.push({ data: [{ id: 2 }], error: null });
    expect(await leerRespuestas('c1', ['p1', 'p1b'])).toEqual([{ id: 2 }]);
    const q = red.llamadas[0];
    expect(q.destino).toBe('respuestas_formulario');
    expect(paso(q, 'select')).toEqual([COLUMNAS_RESPUESTA]);
    expect(paso(q, 'in')).toEqual(['persona_id', ['p1', 'p1b']]);
  });
});

describe('leerEnvios', () => {
  it('todas las de la campaña: la última de cada creador decide si va al Excel', async () => {
    red.respuestas.push({ data: [{ id: 1, acepta: true }], error: null });
    expect(await leerEnvios('c1')).toEqual([{ id: 1, acepta: true }]);
    const q = red.llamadas[0];
    expect(paso(q, 'eq')).toEqual(['campana_id', 'c1']);
    expect(paso(q, 'select')).toEqual([COLUMNAS_RESPUESTA]);
  });
  it('si la base falla, lanza (el botón lo dice)', async () => {
    red.respuestas.push({ data: null, error: { message: 'sin red', code: 'x' } });
    await expect(leerEnvios('c1')).rejects.toBeTruthy();
  });
});
