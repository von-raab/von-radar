// paginar: trae todas las páginas de a 1.000 de una consulta de la Data API. Filas inventadas.
import { describe, test, expect } from 'vitest';
import { paginar, POR_PAGINA } from './paginar.js';

const filas = n => Array.from({ length: n }, (_, i) => ({ id: i }));

describe('paginar', () => {
  test('pide de a POR_PAGINA hasta una página incompleta y junta todo', async () => {
    const rangos = [];
    const r = await paginar(async (a, b) => {
      rangos.push([a, b]);
      return { data: filas(a === 0 ? POR_PAGINA : 3), error: null };
    }, 'No se pudo leer la prueba');
    expect(rangos).toEqual([[0, 999], [1000, 1999]]);
    expect(r).toHaveLength(POR_PAGINA + 3);
  });
  test('sin filas (data null) termina con lo que hay', async () => {
    expect(await paginar(async () => ({ data: null, error: null }), 'x')).toEqual([]);
  });
  test('si la base da error, lanza con el mensaje que recibe', async () => {
    await expect(paginar(async () => ({ data: null, error: { message: 'boom' } }), 'No se pudieron leer los errores'))
      .rejects.toThrow('No se pudieron leer los errores');
  });
  test('lo que lanza armar se propaga tal cual (un ErrorGuardado de pedir)', async () => {
    const e = new Error('propio');
    await expect(paginar(async () => { throw e; }, 'x')).rejects.toBe(e);
  });
});
