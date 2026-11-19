// consultas.js: leer, todas (de a 1.000), trozos (de a 200 ids) y porTrozos, lo que comparten repo.js y
// repo-historias.js. Sin base: cada consulta es una promesa con {data, error}.
import { describe, test, expect } from 'vitest';
import { leer, todas, trozos, porTrozos, PAGINA } from './consultas.js';

describe('consultas de la captura', () => {
  test('leer devuelve data; con error lanza "lectura de …" sin el mensaje de la base', async () => {
    expect(await leer(Promise.resolve({ data: [1], error: null }), 'piezas')).toEqual([1]);
    await expect(leer(Promise.resolve({ data: null, error: { message: 'secreto' } }), 'piezas'))
      .rejects.toThrow(/^lectura de piezas$/);
  });
  test('todas pide de a PAGINA hasta una página incompleta', async () => {
    const rangos = [];
    const r = await todas(async (d, h) => { rangos.push([d, h]); return { data: Array(d ? 2 : PAGINA).fill(d), error: null }; }, 'x');
    expect(rangos).toEqual([[0, 999], [1000, 1999]]);
    expect(r).toHaveLength(PAGINA + 2);
  });
  test('trozos de a 200; porTrozos pide uno por trozo y junta (null cuenta como vacío)', async () => {
    const ids = Array.from({ length: 401 }, (_, i) => i);
    expect(trozos(ids).map(t => t.length)).toEqual([200, 200, 1]);
    expect(trozos([])).toEqual([]);
    const pedidos = [];
    const r = await porTrozos(async t => { pedidos.push(t.length); return { data: t.length === 1 ? null : [t[0]], error: null }; }, ids, 'x');
    expect(pedidos).toEqual([200, 200, 1]);
    expect(r).toEqual([0, 200]);
  });
});
