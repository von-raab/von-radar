// store: lo guardado en el navegador, siempre con try/catch. Se prueba con un almacenamiento
// de mentira que se comporta como localStorage, y con uno que falla en todo (modo privado,
// datos del sitio bloqueados o cuota llena).
import { describe, test, expect } from 'vitest';
import { crearStore, storePestana } from './store.js';

const memoria = (inicial = {}) => {
  const m = new Map(Object.entries(inicial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    datos: m,
  };
};
const roto = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('QuotaExceededError'); },
  removeItem: () => { throw new Error('SecurityError'); } };

describe('get y set guardan JSON', () => {
  test('lo guardado vuelve igual', () => {
    const mem = memoria();
    const s = crearStore(() => mem);
    expect(s.set('radar_x', { a: [1, 'dos'] })).toBe(true);
    expect(mem.datos.get('radar_x')).toBe('{"a":[1,"dos"]}');
    expect(s.get('radar_x', {})).toEqual({ a: [1, 'dos'] });
  });
  test('sin nada guardado, o vacío, da el valor por defecto', () => {
    const s = crearStore(() => memoria({ vacio: '' }));
    expect(s.get('no_hay', [])).toEqual([]);
    expect(s.get('vacio', { d: 1 })).toEqual({ d: 1 });
  });
  test('un JSON roto da el valor por defecto', () => {
    expect(crearStore(() => memoria({ k: '{roto' })).get('k', 'def')).toBe('def');
  });
  test('un null guardado vuelve como null, como antes', () => {
    expect(crearStore(() => memoria({ k: 'null' })).get('k', {})).toBeNull();
  });
});

describe('getTexto y setTexto guardan el texto tal cual', () => {
  test('sin pasar por JSON', () => {
    const mem = memoria();
    const s = crearStore(() => mem);
    expect(s.setTexto('radar_tema', 'dark')).toBe(true);
    expect(mem.datos.get('radar_tema')).toBe('dark');
    expect(s.getTexto('radar_tema')).toBe('dark');
  });
  test('sin nada guardado da null', () => {
    expect(crearStore(() => memoria()).getTexto('no_hay')).toBeNull();
  });
});

describe('quitar', () => {
  test('borra la clave', () => {
    const mem = memoria({ radar_x: '1', otra: '2' });
    expect(crearStore(() => mem).quitar('radar_x')).toBe(true);
    expect([...mem.datos.keys()]).toEqual(['otra']);
  });
  test('si el navegador no deja, devuelve false sin lanzar', () => {
    expect(crearStore(() => roto).quitar('k')).toBe(false);
  });
});

describe('storePestana', () => {
  test('es el sessionStorage de esta pestaña', () => {
    const mem = memoria();
    const antes = globalThis.sessionStorage;
    globalThis.sessionStorage = mem;
    try {
      expect(storePestana.setTexto('radar_x', 'a')).toBe(true);
      expect(mem.datos.get('radar_x')).toBe('a');
    } finally { globalThis.sessionStorage = antes; }
  });
});

describe('si el navegador no deja', () => {
  test('leer da el valor por defecto (o null) y guardar devuelve false, sin lanzar', () => {
    const s = crearStore(() => roto);
    expect(s.get('k', { d: 1 })).toEqual({ d: 1 });
    expect(s.getTexto('k')).toBeNull();
    expect(s.set('k', 1)).toBe(false);
    expect(s.setTexto('k', 'x')).toBe(false);
  });
  test('ni siquiera se puede llegar a localStorage', () => {
    const s = crearStore(() => { throw new Error('SecurityError'); });
    expect(s.get('k', 7)).toBe(7);
    expect(s.set('k', 1)).toBe(false);
  });
});

describe('claves', () => {
  test('lista lo guardado, ordenado', () => {
    expect(crearStore(() => memoria({ radar_b: '1', radar_a: '2', otra: '3' })).claves()).toEqual(['otra', 'radar_a', 'radar_b']);
  });
  test('si el navegador no deja, una lista vacía', () => {
    expect(crearStore(() => { throw new Error('SecurityError'); }).claves()).toEqual([]);
  });
});
