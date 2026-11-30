// limpiarDisenoViejo (app/tema-y-barra.js): un navegador que guardó la elección de diseño de antes entra al Radar sin
// aviso y esas claves se borran (radar_diseno_clasico de S60 y radar_diseno del selector A | B). Que el diseño clásico
// no vuelva lo revisa src/revisiones/un-solo-diseno.test.js. Sin DOM en Vitest: localStorage es de mentira.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { limpiarDisenoViejo } from './tema-y-barra.js';

const guardado = valores => {
  const datos = { ...valores };
  vi.stubGlobal('localStorage', {
    getItem: k => (k in datos ? datos[k] : null),
    setItem: (k, v) => { datos[k] = String(v); },
    removeItem: k => { delete datos[k]; },
  });
  return datos;
};
const sinAlmacenamiento = () => vi.stubGlobal('localStorage', {
  getItem: () => { throw new Error('bloqueado'); },
  setItem: () => { throw new Error('bloqueado'); },
  removeItem: () => { throw new Error('bloqueado'); },
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('limpiarDisenoViejo: quien tenía guardado el diseño clásico entra al único diseño', () => {
  test('borra radar_diseno_clasico, sea "1" (A) o "0" (B)', () => {
    let datos = guardado({ radar_diseno_clasico: '1', radar_tema: 'dark' });
    limpiarDisenoViejo();
    expect(datos).toEqual({ radar_tema: 'dark' });
    datos = guardado({ radar_diseno_clasico: '0' });
    limpiarDisenoViejo();
    expect(datos).toEqual({});
  });
  test('borra también la clave vieja del selector A | B', () => {
    const datos = guardado({ radar_diseno: 'a' });
    limpiarDisenoViejo();
    expect(datos).toEqual({});
  });
  test('en el build de producción hace lo mismo', () => {
    vi.stubEnv('MODE', 'production');
    const datos = guardado({ radar_diseno_clasico: '1' });
    limpiarDisenoViejo();
    expect(datos).toEqual({});
  });
  test('si el navegador no deja borrar, no falla', () => {
    sinAlmacenamiento();
    expect(() => limpiarDisenoViejo()).not.toThrow();
  });
});
