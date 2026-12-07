// El número de vencidos en la barra y la línea del Home (vistas/midia-resumen.js) se pintan con cada cambio en vivo.
// Armar lo de Mi día recorre todo lo que hay en memoria (los despachos contra los creadores de cada campaña): una sola
// vez por evento, no una por cada cosa que se pinta. DOM de mentira; itemsMiDia, el de verdad con un contador.
import { describe, test, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ llamadas: 0, cuenta: null, banner: null, texto: null }));

vi.mock('../calculo/midia.js', async (original) => {
  const real = await original();
  return { ...real, itemsMiDia: (/** @type {any} */ o) => { h.llamadas++; return real.itemsMiDia(o); } };
});
vi.mock('../ui/dom.js', () => ({ $: (/** @type {string} */ id) => {
  if (id === 'navMiDia') return { querySelector: () => h.cuenta };
  if (id === 'hAlertas') return h.banner;
  return null;
} }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../ui/navegacion.js', () => ({ irA: async () => {} }));
vi.mock('./alertas.js', () => ({ pasosLeidos: () => [
  // dos pasos vencidos de quien entró (fechas muy en el pasado: vencidos sea cual sea el día de hoy)
  { id: 'paso-1', campana_id: 'c-1', paso: 'Paso sintético', vence: '2020-01-10', responsable: 'u-yo' },
  { id: 'paso-2', campana_id: 'c-1', paso: 'Otro paso', vence: '2020-01-11', responsable: 'u-yo' },
] }));
vi.mock('./recordatorios.js', () => ({ recordatoriosParaMiDia: () => [] }));
vi.mock('../app/estado.js', () => ({
  T: { responsables: [], plan: [], propuestas: [] }, P: [], D: { meta: { despachos: { filas: [] } } },
  YO: { id: 'u-yo' }, CFG: {},
  todasCampanas: () => [{ id: 'c-1', nombre: 'Campaña sintética', cliente: 'Cliente', desde: '2020-01-01', hasta: '2020-02-01',
    estado: 'activa', responsable: 'u-yo' }],
}));

const { pintarCuentaMiDia } = await import('./midia-resumen.js');

beforeEach(() => {
  h.llamadas = 0;
  h.cuenta = { hidden: true, innerHTML: '' };
  h.texto = { textContent: '' };
  // la línea del Home ya está (se cambia solo su texto)
  h.banner = { querySelector: () => ({ remove() {}, querySelector: () => h.texto }), insertAdjacentHTML() {} };
});

describe('pintarCuentaMiDia', () => {
  test('arma lo de Mi día una sola vez por evento, con la barra y la línea del Home a la vista', () => {
    pintarCuentaMiDia();
    expect(h.llamadas).toBe(1);
  });

  test('y pinta lo mismo que antes: el número en la barra y la línea del Home', () => {
    pintarCuentaMiDia();
    expect(h.cuenta.hidden).toBe(false);
    expect(h.cuenta.innerHTML).toContain('2 vencidos');
    expect(h.texto.textContent).toMatch(/^Mi día: 2 vencidos/);
  });

  test('si la línea no estaba (llegaron los pasos), va al final del banner: no corre la cabecera (S44)', () => {
    const insertadas = [];
    h.banner = { querySelector: () => null, insertAdjacentHTML: (donde, html) => insertadas.push([donde, html]) };
    pintarCuentaMiDia();
    expect(insertadas).toHaveLength(1);
    expect(insertadas[0][0]).toBe('beforeend');
    expect(insertadas[0][1]).toContain('Mi día: 2 vencidos');
  });

  test('sin la barra ni el Home a la vista no arma nada', () => {
    h.cuenta = null;
    h.banner = null;
    pintarCuentaMiDia();
    expect(h.llamadas).toBe(0);
  });
});
