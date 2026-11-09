// S60: B es la versión por defecto. disenoGuardado() abre B salvo que en este navegador un admin haya encendido
// el diseño clásico (radar_diseno_clasico = '1'); elegirDiseno() lo guarda y lo aplica, que es lo que hace el
// interruptor "Diseño clásico" de Ajustes. La clave vieja del selector A | B (radar_diseno) ya no cuenta y se borra:
// quien apretó "A" alguna vez no queda atrapado en A sin el interruptor, que es solo de admin. Sin DOM en Vitest: localStorage y document son de mentira.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { disenoGuardado, elegirDiseno } from './diseno.js';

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
  const dataset = {}, eventos = [], interruptor = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  vi.stubGlobal('CustomEvent', class { constructor(tipo, o) { this.type = tipo; this.detail = o?.detail; } });
  vi.stubGlobal('document', {
    documentElement: { dataset },
    querySelectorAll: s => (s === '[data-diseno-clasico]' ? [interruptor] : []),
    dispatchEvent: e => eventos.push(e),
  });
  return { dataset, eventos, interruptor };
};
afterEach(() => vi.unstubAllGlobals());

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
  test('el diseño clásico se guarda, quita el atributo, marca el interruptor y avisa', () => {
    const datos = guardado({});
    const { dataset, eventos, interruptor } = documento();
    dataset.diseno = 'b';
    elegirDiseno('a');
    expect(datos.radar_diseno_clasico).toBe('1');
    expect(dataset.diseno).toBeUndefined();
    expect(interruptor.attrs['aria-checked']).toBe('true');
    expect(eventos.map(e => [e.type, e.detail])).toEqual([['radar:diseno', 'a']]);
  });
  test('volver a B lo guarda y pone el atributo', () => {
    const datos = guardado({ radar_diseno_clasico: '1' });
    const { dataset, interruptor } = documento();
    elegirDiseno('b');
    expect(datos.radar_diseno_clasico).toBe('0');
    expect(dataset.diseno).toBe('b');
    expect(interruptor.attrs['aria-checked']).toBe('false');
  });
  test('sin almacenamiento igual cambia la página (dura hasta recargar)', () => {
    sinAlmacenamiento();
    const { dataset } = documento();
    elegirDiseno('b');
    expect(dataset.diseno).toBe('b');
  });
});
