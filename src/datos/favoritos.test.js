// S91: los favoritos desde el Radar. Sin red: supabase-js es de mentira y contesta lo que el test le pone en la cola
// (datos/consulta-falsa.js). Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./cliente.js', () => import('./consulta-falsa.js').then(m => m.clienteFalso));
import { red, reiniciar, pasos, paso } from './consulta-falsa.js';

import { fijarFilas, filasActuales } from './memoria.js';
import { marcarFavorito, quitarFavorito, ordenarFavoritos } from './favoritos.js';
import { COLUMNAS_CARGA } from './cargar.js';

const fila = (tipo, ref, orden = 0) => ({ owner: 'u-a', tipo, ref, orden });

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  reiniciar();
  fijarFilas({ favoritos: [fila('persona', 'p1', 0)] });
});

describe('marcarFavorito', () => {
  it('manda solo tipo, ref (como texto) y orden; pide la fila con las columnas de la carga y la deja en memoria', async () => {
    red.respuestas.push({ data: [fila('propuesta', '7', 3)], error: null });
    const f = await marcarFavorito({ tipo: 'propuesta', ref: 7, orden: 3, owner: 'u-otra' });
    expect(f).toEqual(fila('propuesta', '7', 3));
    const q = red.llamadas[0];
    expect(q.destino).toBe('favoritos');
    expect(paso(q, 'insert')?.[0]).toEqual({ tipo: 'propuesta', ref: '7', orden: 3 });
    expect(paso(q, 'select')?.[0]).toBe(COLUMNAS_CARGA.favoritos);
    expect(filasActuales()?.favoritos.map(x => x.ref)).toEqual(['p1', '7']);
  });
  it('si la base no lo acepta, lanza el error traducido (el tope de 50)', async () => {
    red.respuestas.push({ data: null, error: { code: 'VR013', message: 'demasiados favoritos' } });
    await expect(marcarFavorito({ tipo: 'persona', ref: 'p2', orden: 1 })).rejects.toThrow(/50 favoritos/);
  });
});

describe('quitarFavorito', () => {
  it('borra por tipo y ref y lo saca de la memoria', async () => {
    red.respuestas.push({ data: [fila('persona', 'p1')], error: null });
    expect(await quitarFavorito({ tipo: 'persona', ref: 'p1' })).toBe(1);
    const q = red.llamadas[0];
    expect(q.pasos.map(([n]) => n)).toContain('delete');
    expect(pasos(q, 'eq')).toEqual([['tipo', 'persona'], ['ref', 'p1']]);
    expect(filasActuales()?.favoritos).toEqual([]);
  });
  it('si la base no borra ninguno, es una falla', async () => {
    red.respuestas.push({ data: [], error: null });
    await expect(quitarFavorito({ tipo: 'persona', ref: 'p9' })).rejects.toThrow();
  });
});

describe('ordenarFavoritos', () => {
  it('cambia solo el orden de los que cambiaron, uno por fila', async () => {
    red.respuestas.push({ data: [fila('campana', 'c1', 0)], error: null }, { data: [fila('persona', 'p1', 1)], error: null });
    const r = await ordenarFavoritos([{ tipo: 'campana', ref: 'c1', orden: 0 }, { tipo: 'persona', ref: 'p1', orden: 1 }]);
    expect(r).toHaveLength(2);
    expect(red.llamadas.map(q => paso(q, 'update')?.[0])).toEqual([{ orden: 0 }, { orden: 1 }]);
    expect(pasos(red.llamadas[1], 'eq')).toEqual([['tipo', 'persona'], ['ref', 'p1']]);
    expect(filasActuales()?.favoritos.find(x => x.ref === 'p1')?.orden).toBe(1);
  });
});
