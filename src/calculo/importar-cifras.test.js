// Importar cifras de publicaciones (CSV o Excel): lo puro de vistas/publicaciones.js. Links sintéticos.
import { describe, test, expect } from 'vitest';
import { enTandas, resumenImportacion, restaurables, TANDA } from './importar-cifras.js';

const espera = ms => new Promise(r => setTimeout(r, ms));

describe('enTandas', () => {
  test('nunca corre más de `n` a la vez y devuelve los resultados en el orden de entrada', async () => {
    let enCurso = 0, maximo = 0;
    const r = await enTandas([5, 1, 4, 2, 3, 0, 6, 7], 3, async x => {
      enCurso++; maximo = Math.max(maximo, enCurso);
      await espera(x);
      enCurso--;
      return x * 10;
    });
    expect(r).toEqual([50, 10, 40, 20, 30, 0, 60, 70]);
    expect(maximo).toBeLessThanOrEqual(3);
  });

  test('las tandas son de 6 y una lista vacía no llama a nada', async () => {
    expect(TANDA).toBe(6);
    expect(await enTandas([], TANDA, async () => { throw new Error('no debía llamarse'); })).toEqual([]);
  });
});

describe('resumenImportacion', () => {
  test('sin fallas dice lo de siempre, con las mismas frases', () => {
    expect(resumenImportacion({ ok: 1, fallidas: [], sinPieza: ['https://x/1'], errores: [] }))
      .toBe('1 publicación actualizada. 1 link no está registrado en esta campaña (pégalos arriba primero).');
    expect(resumenImportacion({ ok: 62, fallidas: [], sinPieza: [], errores: [{ fila: 3, motivo: 'sin link' }] }))
      .toBe('62 publicaciones actualizadas. 1 fila con problemas: fila 3, sin link.');
  });

  test('las que no se guardaron se dicen, con qué hacer y hasta 3 links', () => {
    const fallidas = [1, 2, 3, 4, 5].map(i => ({ id: i, link: `https://www.tiktok.com/@ficticia/video/${i}` }));
    const t = resumenImportacion({ ok: 62, fallidas, sinPieza: [], errores: [] });
    expect(t).toContain('62 publicaciones actualizadas');
    expect(t).toContain('5 no se guardaron (sin conexión o error): vuelve a importar el mismo archivo');
    expect(t).toContain('tiktok.com/@ficticia/video/1, tiktok.com/@ficticia/video/2, tiktok.com/@ficticia/video/3 y 2 más');
    expect(t).not.toContain('video/4');
  });

  test('una sola que falló va en singular', () => {
    expect(resumenImportacion({ ok: 0, fallidas: [{ id: 1, link: 'https://youtu.be/abc' }], sinPieza: [], errores: [] }))
      .toBe('0 publicaciones actualizadas. 1 no se guardó (sin conexión o error): vuelve a importar el mismo archivo (youtu.be/abc).');
  });
});

describe('restaurables (Deshacer de la importación)', () => {
  const entrada = (id, importado, antes) => ({ id, importado, antes });
  test('solo las piezas que siguen con lo importado: lo que otro editó después no se pisa', () => {
    const entradas = [
      entrada(1, { impresiones: 2000, likes: 90 }, { impresiones: null, likes: null, er: null, emv: null }),
      entrada(2, { impresiones: 500 }, { impresiones: 100, er: 0.1, emv: 10 }),
      entrada(3, { alcance: 10 }, { alcance: null }),
    ];
    const actuales = [
      { id: 1, impresiones: 2000, likes: 90, er: 0.05 },
      { id: 2, impresiones: 777 },            // otro la cambió por Realtime o en otra pestaña
    ];                                         // la 3 ya no está (la borraron)
    const r = restaurables(entradas, actuales);
    expect(r.map(x => x.pieza.id)).toEqual([1]);
    expect(r[0].antes).toEqual({ impresiones: null, likes: null, er: null, emv: null });
    expect(r[0].pieza).toBe(actuales[1 - 1]);
  });
});
