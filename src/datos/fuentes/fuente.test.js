// El enchufe para un proveedor de métricas (S56): sin proveedor elegido se usa el manual, que no llama a nada.
import { describe, test, expect, vi, beforeEach } from 'vitest';

// S99: el proveedor `apify` habla con la función `captura` por datos/captura.js; acá, de mentira.
const captura = vi.hoisted(() => ({ estado: { configurado: false }, pedidos: [] }));
vi.mock('../captura.js', () => ({
  estadoCapturaGuardado: () => captura.estado,
  actualizarCifras: async cid => { captura.pedidos.push(cid); return { ok: true, capturas: [1] }; },
}));

import { fuenteActiva, esFuente, PROVEEDORES } from './fuente.js';
import { manual } from './manual.js';
import { apify } from './apify.js';

beforeEach(() => { captura.estado = { configurado: false }; captura.pedidos.length = 0; });

describe('fuentes de métricas', () => {
  test('el proveedor por defecto es el manual', () => {
    expect(fuenteActiva()).toBe(manual);
    expect(fuenteActiva('no-existe')).toBe(manual);
    expect(Object.keys(PROVEEDORES)).toEqual(['manual', 'apify']);
  });
  test('el manual está disponible y no trae cifras: cada link vuelve sin métricas, sin llamar a la red', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(manual.nombre).toBe('manual');
    expect(manual.disponible()).toBe(true);
    expect(await manual.traerMetricas(['https://vm.tiktok.com/Z1/', 'https://www.instagram.com/p/A1/'])).toEqual([
      { link: 'https://vm.tiktok.com/Z1/', metricas: null },
      { link: 'https://www.instagram.com/p/A1/', metricas: null },
    ]);
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
  test('esFuente revisa la interfaz', () => {
    expect(esFuente(manual)).toBe(true);
    expect(esFuente({ nombre: 'x', disponible: () => true })).toBe(false);
    expect(esFuente(null)).toBe(false);
  });
});

describe('el proveedor apify (S99)', () => {
  test('cumple la interfaz', () => {
    expect(esFuente(apify)).toBe(true);
    expect(apify.nombre).toBe('apify');
  });
  test('sin APIFY_TOKEN (no configurado) o apagado no está disponible: se usa el manual', () => {
    expect(apify.disponible()).toBe(false);
    expect(fuenteActiva('apify')).toBe(manual);
    captura.estado = { configurado: true, encendida: false, tipos: { posts: true } };
    expect(fuenteActiva('apify')).toBe(manual);
    captura.estado = { configurado: true, encendida: true, tipos: { posts: false } };
    expect(fuenteActiva('apify')).toBe(manual);
  });
  test('configurado y encendido: disponible', () => {
    captura.estado = { configurado: true, encendida: true, tipos: { posts: true } };
    expect(apify.disponible()).toBe(true);
    expect(fuenteActiva('apify')).toBe(apify);
  });
  test('traerMetricas pide la corrida de la campaña y devuelve metricas null: las cifras llegan por la base', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const links = ['https://www.instagram.com/p/SINT02foto/'];
    expect(await apify.traerMetricas(links, { campanaId: 'c1' })).toEqual([{ link: links[0], metricas: null }]);
    expect(captura.pedidos).toEqual(['c1']);
    expect(await apify.traerMetricas(links)).toEqual([{ link: links[0], metricas: null }]);   // sin campaña no pide nada
    expect(captura.pedidos).toEqual(['c1']);
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
