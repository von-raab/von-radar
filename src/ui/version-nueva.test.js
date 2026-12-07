// S106 (R7): después de un deploy, los import() que no pasan por irA quedaban rotos hasta recargar: Kal.AI no abría (en
// silencio) y los Excel, el .pptx e Importar cifras decían "Prueba de nuevo" para siempre (el navegador guarda el
// import() fallado). importarOAvisar muestra un aviso fijo "Hay una versión nueva del Radar · Recargar". Los avisos
// son de mentira; los import(), funciones que resuelven o rechazan.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ avisos: [] }));
vi.mock('./avisos.js', () => ({ avisar: (texto, o) => { h.avisos.push({ texto, o }); } }));

import { importarOAvisar, avisarVersionNueva, esVersionNueva, fijarRecarga, textoRecargar, TXT_VERSION_NUEVA }
  from './version-nueva.js';

const noLlego = () => Promise.reject(new TypeError(
  'Failed to fetch dynamically imported module: https://radar.example/assets/kalai-viejo.js'));

describe('importarOAvisar', () => {
  beforeEach(() => { h.avisos = []; vi.stubGlobal('navigator', { onLine: true }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  test('si el import() llega, devuelve el módulo sin avisar', async () => {
    const m = { abrir: () => 1 };
    expect(await importarOAvisar(() => Promise.resolve(m))).toBe(m);
    expect(h.avisos).toEqual([]);
  });

  test('si el import() no llega con red, avisa fijo "Hay una versión nueva del Radar" con Recargar', async () => {
    const e = await importarOAvisar(noLlego).then(() => 'llegó', x => x);
    expect(esVersionNueva(e)).toBe(true);
    expect(h.avisos).toHaveLength(1);
    const { texto, o } = h.avisos[0];
    expect(texto).toBe(TXT_VERSION_NUEVA);
    expect(TXT_VERSION_NUEVA).toBe('Hay una versión nueva del Radar');
    expect(o).toMatchObject({ fijo: true, clave: 'version-nueva', accion: { texto: 'Recargar' } });
  });

  test('Recargar hace lo que main.js le dio (guardar la vista y recargar)', async () => {
    const recargar = vi.fn();
    fijarRecarga(recargar);
    await importarOAvisar(noLlego).catch(() => {});
    h.avisos[0].o.accion.hacer();
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  test('sin red no ofrece recargar (dejaría la página sin conexión): el error sigue como estaba', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const e = await importarOAvisar(noLlego).then(() => 'llegó', x => x);
    expect(esVersionNueva(e)).toBe(false);
    expect(e).toBeInstanceOf(TypeError);
    expect(h.avisos).toEqual([]);
  });

  test('un error del módulo mismo (no del import) no es una versión nueva', async () => {
    const e = await importarOAvisar(() => Promise.reject(new ReferenceError('x is not defined'))).then(() => 'llegó', x => x);
    expect(e).toBeInstanceOf(ReferenceError);
    expect(h.avisos).toEqual([]);
  });

  test('avisarVersionNueva (vite:preloadError) avisa con red y no sin ella', () => {
    expect(avisarVersionNueva()).toBe(true);
    vi.stubGlobal('navigator', { onLine: false });
    expect(avisarVersionNueva()).toBe(false);
    expect(h.avisos).toHaveLength(1);
  });

  test('lo que dice quien llamó: recargar para terminar lo que pidió', () => {
    expect(textoRecargar('armar el Excel')).toBe('Hay una versión nueva del Radar: recarga para armar el Excel.');
  });
});
