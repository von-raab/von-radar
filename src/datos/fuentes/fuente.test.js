// El enchufe para un proveedor de métricas (S56): sin proveedor elegido se usa el manual, que no llama a nada.
import { describe, test, expect, vi } from 'vitest';
import { fuenteActiva, esFuente, PROVEEDORES } from './fuente.js';
import { manual } from './manual.js';

describe('fuentes de métricas', () => {
  test('el proveedor por defecto es el manual', () => {
    expect(fuenteActiva()).toBe(manual);
    expect(fuenteActiva('no-existe')).toBe(manual);
    expect(Object.keys(PROVEEDORES)).toEqual(['manual']);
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
