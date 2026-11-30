// El diseño del Radar (src/app/tema-y-barra.js y src/estilos/pantallas/). 2026-11-19 (decisión del usuario): el diseño clásico (A) se
// retiró: B es el único, también en el build de pruebas. index.html trae <html data-diseno="b"> fijo (el CSS de B sigue
// bajo :root[data-diseno="b"]) y un navegador que guardó el clásico entra a B sin aviso: limpiarDisenoViejo borra las
// claves de antes (radar_diseno_clasico de S60 y radar_diseno del selector A | B). Sin DOM en Vitest: localStorage es
// de mentira.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import * as diseno from './tema-y-barra.js';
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
const leer = ruta => readFileSync(new URL(ruta, import.meta.url), 'utf8');
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('limpiarDisenoViejo: quien tenía guardado el diseño clásico entra a B', () => {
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

describe('B es el único diseño', () => {
  test('tema-y-barra.js no elige ni aplica versión', () => {
    for (const f of ['disenoGuardado', 'aplicarDiseno', 'elegirDiseno', 'montarInterruptorDiseno']) expect(f in diseno, f).toBe(false);
  });
  test('index.html abre con data-diseno="b" fijo en <html>', () => {
    expect(leer('../../index.html')).toMatch(/<html lang="es" data-diseno="b">/);
  });
  test('arranque.js limpia las claves viejas y no aplica versión', () => {
    const a = leer('./arranque.js');
    expect(a).toMatch(/limpiarDisenoViejo\(\);/);
    expect(a).not.toMatch(/aplicarDiseno|disenoGuardado|dataset\.diseno/);
  });
});

describe('no hay interruptor «Diseño clásico»', () => {
  test('ni en index.html', () => {
    const html = leer('../../index.html');
    for (const x of ['data-diseno-clasico', 'id="cfgClasico"', 'id="cfgDiseno"', 'Diseño clásico']) expect(html, x).not.toContain(x);
  });
  test('ni en el CSS', () => {
    const css = [...readdirSync(new URL('../estilos/', import.meta.url)).filter(f => f.endsWith('.css')).map(f => '../estilos/' + f),
      ...readdirSync(new URL('../estilos/pantallas/', import.meta.url)).filter(f => f.endsWith('.css')).map(f => '../estilos/pantallas/' + f)];
    expect(css.length).toBeGreaterThan(5);
    for (const f of css) expect(leer(f), f).not.toMatch(/cfgdiseno|cfgClasico|diseno-clasico/);
  });
});
