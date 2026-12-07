// limpiarDisenoViejo (app/tema-y-barra.js): un navegador que guardó la elección de diseño de antes entra al Radar sin
// aviso y esas claves se borran (radar_diseno_clasico de S60 y radar_diseno del selector A | B). Que el diseño clásico
// no vuelva lo revisa src/revisiones/un-solo-diseno.test.js. Sin DOM en Vitest: localStorage es de mentira.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { limpiarDisenoViejo, montarBotonTema } from './tema-y-barra.js';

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

// S115 (COD-7): el botón del tema vivía en main.js y el resto del tema acá; ahora todo el tema está en este archivo.
describe('montarBotonTema: Automático → Claro → Oscuro, y se recuerda', () => {
  const pagina = () => {
    const atributos = {};
    const boton = { onclick: null };
    const valor = { textContent: '' };
    vi.stubGlobal('document', {
      documentElement: { setAttribute: (k, v) => { atributos[k] = v; }, removeAttribute: k => { delete atributos[k]; } },
      getElementById: id => ({ bTema: boton, temaVal: valor })[id] || null,
    });
    const apretar = () => boton.onclick({ stopPropagation: () => {} });
    return { atributos, valor, apretar };
  };
  test('sin nada guardado sigue al sistema y cada clic pasa al siguiente', () => {
    const datos = guardado({});
    const { atributos, valor, apretar } = pagina();
    const alCambiar = vi.fn();
    montarBotonTema({ alCambiar });
    expect([valor.textContent, atributos['data-theme']]).toEqual(['Automático', undefined]);
    apretar();
    expect([valor.textContent, atributos['data-theme'], datos.radar_tema]).toEqual(['Claro', 'light', 'light']);
    apretar();
    expect([valor.textContent, atributos['data-theme'], datos.radar_tema]).toEqual(['Oscuro', 'dark', 'dark']);
    apretar();
    expect([valor.textContent, atributos['data-theme'], datos.radar_tema]).toEqual(['Automático', undefined, 'auto']);
    expect(alCambiar).toHaveBeenCalledTimes(3);
  });
  test('arranca con el tema guardado', () => {
    guardado({ radar_tema: 'dark' });
    const { atributos, valor } = pagina();
    montarBotonTema();
    expect([valor.textContent, atributos['data-theme']]).toEqual(['Oscuro', 'dark']);
  });
  test('sin almacenamiento, el botón igual cambia el tema (dura hasta recargar)', () => {
    sinAlmacenamiento();
    const { atributos, valor, apretar } = pagina();
    montarBotonTema();
    apretar();
    expect([valor.textContent, atributos['data-theme']]).toEqual(['Claro', 'light']);
  });
});

// Los E2E (tema-oscuro.spec.mjs) fijan el tema por el puente con lo que devuelve montarBotonTema, sin guardarlo.
describe('fijarTema, lo que devuelve montarBotonTema', () => {
  test('pone el tema y su rótulo sin guardarlo; uno desconocido es Automático', () => {
    const datos = guardado({});
    const atributos = {}, valor = { textContent: '' };
    vi.stubGlobal('document', {
      documentElement: { setAttribute: (k, v) => { atributos[k] = v; }, removeAttribute: k => { delete atributos[k]; } },
      getElementById: id => (id === 'temaVal' ? valor : null),
    });
    const fijarTema = montarBotonTema();
    expect(fijarTema('dark')).toBe('dark');
    expect([valor.textContent, atributos['data-theme'], datos.radar_tema]).toEqual(['Oscuro', 'dark', undefined]);
    expect(fijarTema('morado')).toBe('auto');
    expect([valor.textContent, atributos['data-theme']]).toEqual(['Automático', undefined]);
  });
});
