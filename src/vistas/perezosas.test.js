// S46: cargar el código por vista. Los módulos de verdad necesitan los datos y la página: acá se cambian por
// módulos de mentira que cuentan cuántas veces se pidieron y se montaron.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const pedidos = { est: 0, kalai: 0, rep: 0 };
const montados = { est: 0, kalai: 0 };
let fallarRep = true;
vi.mock('./cargadores.js', () => ({
  CARGADORES: {
    est: async () => { pedidos.est++; return { montarEstadistica: () => montados.est++, pintarEst: () => 'est' }; },
    kalai: async () => { pedidos.kalai++; return { montarKalai: () => montados.kalai++ }; },
    rep: async () => { pedidos.rep++; if (fallarRep) throw new Error('sin conexión'); return { montarReportes: () => {} }; },
  },
}));

const { cargarVista, vistaCargada, vistasPedidas, precargarEnReposo, VISTAS_PEREZOSAS } = await import('./perezosas.js');

describe('cargarVista', () => {
  beforeEach(() => vi.useRealTimers());

  it('pide el módulo una sola vez y lo monta una sola vez', async () => {
    expect(vistaCargada('est')).toBeNull();
    const [a, b] = await Promise.all([cargarVista('est'), cargarVista('est')]);
    await cargarVista('est');
    expect(a).toBe(b);
    expect(a.pintarEst()).toBe('est');
    expect(pedidos.est).toBe(1);
    expect(montados.est).toBe(1);
    expect(vistaCargada('est')).toBe(a);
  });

  it('si falla, la próxima vez lo vuelve a pedir', async () => {
    await expect(cargarVista('rep')).rejects.toThrow('sin conexión');
    expect(vistaCargada('rep')).toBeNull();
    fallarRep = false;
    await cargarVista('rep');
    expect(pedidos.rep).toBe(2);
    expect(vistaCargada('rep')).not.toBeNull();
  });

  it('lista las vistas que cargan aparte y espera las pedidas', async () => {
    expect(VISTAS_PEREZOSAS).toEqual(['est', 'kalai', 'rep']);
    await expect(vistasPedidas()).resolves.toBeInstanceOf(Array);
  });
});

describe('precargarEnReposo', () => {
  it('pide las vistas de a una, cuando el navegador está libre, sin pedir las que no están en la lista', async () => {
    vi.useFakeTimers();
    const antes = pedidos.kalai;
    precargarEnReposo(['kalai']);
    expect(pedidos.kalai).toBe(antes);       // todavía no: espera a estar libre
    await vi.runAllTimersAsync();
    expect(pedidos.kalai).toBe(antes + 1);
    expect(montados.kalai).toBe(1);
    vi.useRealTimers();
  });
});
