// Las flechas de demostración: apagadas salvo que este navegador las haya encendido ("radar_tend" = '1').
import { describe, test, expect, vi, afterEach } from 'vitest';
import { memoria } from '../almacen-falso.mjs';

const conGuardado = async inicial => {
  vi.resetModules();
  vi.stubGlobal('localStorage', memoria(inicial));
  return import('./tendencias.js');
};
afterEach(() => { vi.unstubAllGlobals(); });

describe('DEMO_TR', () => {
  test('sin nada guardado, o guardado en "0", apagadas', async () => {
    expect((await conGuardado({})).DEMO_TR).toBe(false);
    expect((await conGuardado({ radar_tend: '0' })).DEMO_TR).toBe(false);
  });
  test('guardado en "1", encendidas: sin dato real, la flecha es de demostración', async () => {
    const t = await conGuardado({ radar_tend: '1' });
    expect(t.DEMO_TR).toBe(true);
    expect(t.tend({ id: 'p1', d_seg: null }, 'seg')?.demo).toBe(true);
    expect(t.tend({ id: 'p1', d_seg: 0.1 }, 'seg')).toEqual({ v: 0.1, demo: false });
  });
});
