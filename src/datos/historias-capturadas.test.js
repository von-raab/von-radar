// S100: leer las historias capturadas de una campaña y las URLs firmadas de sus imágenes. Sin red: supabase-js es de
// mentira.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => ({ consultas: [], firmas: [], filas: [], firmadas: null }));
vi.mock('./cliente.js', () => ({
  supabase: {
    from: tabla => {
      const q = { tabla, pasos: [] };
      red.consultas.push(q);
      const p = new Proxy(q, { get: (t, k) => (k === 'then'
        ? (ok, mal) => Promise.resolve({ data: red.filas, error: null }).then(ok, mal)
        : (...a) => { t.pasos.push([k, a]); return p; }) });
      return p;
    },
    storage: { from: bucket => ({ createSignedUrls: async (rutas, s) => { red.firmas.push({ bucket, rutas, s }); return red.firmadas; } }) },
  },
}));

import { leerHistorias, urlsFirmadas, COLUMNAS_HISTORIA } from './historias-capturadas.js';

beforeEach(() => { red.consultas.length = 0; red.firmas.length = 0; red.filas = []; red.firmadas = null; });

describe('leerHistorias', () => {
  it('las de la campaña (la RLS: quien la ve), sin textos ni otras cuentas', async () => {
    red.filas = [{ id: 1 }];
    expect(await leerHistorias('c1')).toEqual([{ id: 1 }]);
    const q = red.consultas[0];
    expect(q.tabla).toBe('historias_capturadas');
    expect(q.pasos).toContainEqual(['select', [COLUMNAS_HISTORIA]]);
    expect(q.pasos).toContainEqual(['eq', ['campana_id', 'c1']]);
    expect(COLUMNAS_HISTORIA).not.toMatch(/\*/);
  });
});

describe('urlsFirmadas', () => {
  it('del bucket historias, por 1 hora; las que fallan quedan fuera', async () => {
    red.firmadas = { data: [{ path: 'c1/p1/1.jpg', signedUrl: 'https://sintetico.supabase.co/storage/v1/object/sign/historias/c1/p1/1.jpg?token=x', error: null },
      { path: 'c1/p1/2.jpg', signedUrl: null, error: 'Object not found' }], error: null };
    const m = await urlsFirmadas(['c1/p1/1.jpg', 'c1/p1/2.jpg']);
    expect(red.firmas[0]).toEqual({ bucket: 'historias', rutas: ['c1/p1/1.jpg', 'c1/p1/2.jpg'], s: 3600 });
    expect([...m.keys()]).toEqual(['c1/p1/1.jpg']);
  });
  it('sin rutas no pide nada; si Storage falla, ninguna (se ve el recuadro con la fecha)', async () => {
    expect((await urlsFirmadas([])).size).toBe(0);
    expect(red.firmas).toEqual([]);
    red.firmadas = { data: null, error: { message: 'no' } };
    expect((await urlsFirmadas(['c1/p1/1.jpg'])).size).toBe(0);
  });
});
