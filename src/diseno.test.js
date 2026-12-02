// S60: B es la versión por defecto. disenoGuardado() abre B salvo que en este navegador se haya guardado el diseño
// clásico (radar_diseno_clasico = '1'); elegirDiseno() lo guarda y lo aplica. La clave vieja del selector A | B
// (radar_diseno) ya no cuenta y se borra. Sin DOM en Vitest: localStorage y document son de mentira.
// 2026-11-16 (decisión del usuario): para las personas solo existe B. El build de producción (npm run build, el que
// publica Vercel) abre siempre B y borra radar_diseno_clasico: un navegador que había quedado en A vuelve solo a B.
// Solo el build de pruebas (vite build --mode test: los E2E de siempre corren en A) la sigue respetando. Vitest corre
// en modo test; los casos de producción cambian el modo con vi.stubEnv('MODE', 'production'). El interruptor
// "Diseño clásico" de Ajustes que guardaba la clave ya no existe: elegirDiseno queda para los E2E, por el puente.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import * as diseno from './diseno.js';
import { disenoGuardado, elegirDiseno, aplicarDiseno } from './diseno.js';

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
const documento = () => {
  const dataset = {}, eventos = [];
  vi.stubGlobal('CustomEvent', class { constructor(tipo, o) { this.type = tipo; this.detail = o?.detail; } });
  vi.stubGlobal('document', {
    documentElement: { dataset },
    querySelectorAll: () => [],
    dispatchEvent: e => eventos.push(e),
  });
  return { dataset, eventos };
};
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('disenoGuardado', () => {
  test('sin nada guardado abre B', () => {
    guardado({});
    expect(disenoGuardado()).toBe('b');
  });
  test('con el diseño clásico encendido abre A', () => {
    guardado({ radar_diseno_clasico: '1' });
    expect(disenoGuardado()).toBe('a');
  });
  test('con el diseño clásico apagado, o con cualquier otro valor, abre B', () => {
    guardado({ radar_diseno_clasico: '0' });
    expect(disenoGuardado()).toBe('b');
    guardado({ radar_diseno_clasico: 'x' });
    expect(disenoGuardado()).toBe('b');
  });
  test('la elección vieja del selector A | B no cuenta: con radar_diseno = "a" abre B y la clave se borra', () => {
    const datos = guardado({ radar_diseno: 'a' });
    expect(disenoGuardado()).toBe('b');
    expect('radar_diseno' in datos).toBe(false);
  });
  test('si el navegador no deja leer, abre B', () => {
    sinAlmacenamiento();
    expect(disenoGuardado()).toBe('b');
  });
});

describe('elegirDiseno', () => {
  test('el diseño clásico se guarda, quita el atributo y avisa', () => {
    const datos = guardado({});
    const { dataset, eventos } = documento();
    dataset.diseno = 'b';
    elegirDiseno('a');
    expect(datos.radar_diseno_clasico).toBe('1');
    expect(dataset.diseno).toBeUndefined();
    expect(eventos.map(e => [e.type, e.detail])).toEqual([['radar:diseno', 'a']]);
  });
  test('volver a B lo guarda y pone el atributo', () => {
    const datos = guardado({ radar_diseno_clasico: '1' });
    const { dataset } = documento();
    elegirDiseno('b');
    expect(datos.radar_diseno_clasico).toBe('0');
    expect(dataset.diseno).toBe('b');
  });
  test('sin almacenamiento igual cambia la página (dura hasta recargar)', () => {
    sinAlmacenamiento();
    const { dataset } = documento();
    elegirDiseno('b');
    expect(dataset.diseno).toBe('b');
  });
});

describe('en producción (el build que publica Vercel) solo existe B', () => {
  const enProduccion = () => vi.stubEnv('MODE', 'production');
  test('con el diseño clásico guardado ("1") abre B y borra la clave: nadie queda atrapado en A', () => {
    enProduccion();
    const datos = guardado({ radar_diseno_clasico: '1' });
    expect(disenoGuardado()).toBe('b');
    expect('radar_diseno_clasico' in datos).toBe(false);
  });
  test('sin nada guardado, o con "0", abre B y no deja la clave', () => {
    enProduccion();
    guardado({});
    expect(disenoGuardado()).toBe('b');
    const datos = guardado({ radar_diseno_clasico: '0' });
    expect(disenoGuardado()).toBe('b');
    expect('radar_diseno_clasico' in datos).toBe(false);
  });
  test('la clave vieja del selector A | B también se borra', () => {
    enProduccion();
    const datos = guardado({ radar_diseno: 'a', radar_diseno_clasico: '1' });
    expect(disenoGuardado()).toBe('b');
    expect(datos).toEqual({});
  });
  test('si el navegador no deja leer ni borrar, abre B', () => {
    enProduccion();
    sinAlmacenamiento();
    expect(disenoGuardado()).toBe('b');
  });
  test('elegirDiseno("a") no abre A ni guarda el diseño clásico', () => {
    enProduccion();
    const datos = guardado({});
    const { dataset, eventos } = documento();
    elegirDiseno('a');
    expect(dataset.diseno).toBe('b');
    expect(datos.radar_diseno_clasico).toBeUndefined();
    expect(eventos.map(e => e.detail)).toEqual(['b']);
  });
  test('aplicarDiseno("a") tampoco: la página queda en B', () => {
    enProduccion();
    const { dataset, eventos } = documento();
    aplicarDiseno('a');
    expect(dataset.diseno).toBe('b');
    expect(eventos.map(e => e.detail)).toEqual(['b']);
  });
});

describe('en el build de pruebas el diseño clásico sigue (los E2E de siempre corren en A)', () => {
  test('Vitest corre en modo test, como dist-test', () => {
    expect(import.meta.env.MODE).toBe('test');
  });
  test('"1" abre A y la clave se queda', () => {
    const datos = guardado({ radar_diseno_clasico: '1' });
    expect(disenoGuardado()).toBe('a');
    expect(datos.radar_diseno_clasico).toBe('1');
  });
});

// 2026-11-16: sin diseño clásico para las personas, tampoco hay con qué encenderlo. El interruptor de Ajustes (S60) se
// fue con su CSS; los E2E que cambian de versión en el build de pruebas usan elegirDiseno por el puente (cambiarDiseno
// de pruebas/radar.mjs).
describe('no hay interruptor «Diseño clásico»', () => {
  const leer = ruta => readFileSync(new URL(ruta, import.meta.url), 'utf8');
  test('ni en index.html', () => {
    const html = leer('../index.html');
    for (const x of ['data-diseno-clasico', 'id="cfgClasico"', 'id="cfgDiseno"', 'Diseño clásico']) expect(html, x).not.toContain(x);
  });
  test('ni en el CSS', () => {
    const css = [...readdirSync(new URL('./estilos/', import.meta.url)).filter(f => f.endsWith('.css')).map(f => './estilos/' + f),
      ...readdirSync(new URL('./estilos/b/', import.meta.url)).filter(f => f.endsWith('.css')).map(f => './estilos/b/' + f)];
    expect(css.length).toBeGreaterThan(5);
    for (const f of css) expect(leer(f), f).not.toMatch(/cfgdiseno|cfgClasico|diseno-clasico/);
  });
  test('ni en el arranque: diseno.js no lo monta y arranque.js no lo llama', () => {
    expect('montarInterruptorDiseno' in diseno).toBe(false);
    expect(leer('./arranque.js')).not.toMatch(/montarInterruptorDiseno|data-diseno-clasico/);
  });
  test('aplicarDiseno ya no busca el interruptor', () => {
    const { dataset } = documento();
    const busca = vi.spyOn(document, 'querySelectorAll');
    aplicarDiseno('b');
    expect(dataset.diseno).toBe('b');
    expect(busca).not.toHaveBeenCalled();
  });
});
