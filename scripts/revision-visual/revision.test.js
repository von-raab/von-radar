// Lo que se puede probar sin armar builds del comando de la revisión visual (revision.mjs) y de la captura: los
// argumentos, que las carpetas queden fuera del repo y qué cambió en la consola.
import { describe, expect, test } from 'vitest';
import { leerArgs, fueraDe, cambiosDeConsola } from './revision.mjs';
import { VISTAS, ANCHOS, TEMAS, elegir } from './capturar.mjs';

describe('leerArgs', () => {
  test('sin [despues] compara contra el árbol actual, con todas las vistas, anchos y temas', () => {
    expect(leerArgs(['origin/v5'])).toEqual({ ayuda: false, antes: 'origin/v5', despues: null, detalle: false, salida: null,
      vistas: VISTAS.map(v => v.nombre), anchos: ANCHOS, temas: Object.keys(TEMAS) });
  });

  test('con [despues] y las opciones', () => {
    expect(leerArgs(['a', 'HEAD', '--vistas', 'ficha,home', '--anchos', '390', '--temas', 'oscuro', '--detalle', '--salida', '/tmp/x']))
      .toMatchObject({ antes: 'a', despues: 'HEAD', vistas: ['home', 'ficha'], anchos: [390], temas: ['oscuro'], detalle: true, salida: '/tmp/x' });
  });

  test('sin <antes>, con tres referencias o con una vista que no existe: lanza', () => {
    expect(() => leerArgs([])).toThrow(/Falta <antes>/);
    expect(() => leerArgs(['a', 'b', 'c'])).toThrow(/Falta <antes>/);
    expect(() => leerArgs(['a', '--vistas', 'home,inventada'])).toThrow(/inventada/);
    expect(() => leerArgs(['a', '--anchos', '800'])).toThrow(/800/);
    expect(() => leerArgs(['a', '--rapido'])).toThrow();
  });

  test('--ayuda', () => { expect(leerArgs(['--ayuda'])).toEqual({ ayuda: true }); });
});

test('las vistas tienen nombres únicos y cada una sabe cómo abrirse', () => {
  const nombres = VISTAS.map(v => v.nombre);
  expect(new Set(nombres).size).toBe(nombres.length);
  for (const v of VISTAS) expect(Boolean(v.abrir) !== Boolean(v.ruta && v.listo), v.nombre).toBe(true);
  expect(elegir({}).vistas).toEqual(nombres);
});

test('fueraDe: la carpeta tiene que quedar fuera del repo', () => {
  expect(fueraDe('/tmp/radar-revision', '/Users/x/repo')).toBe(true);
  expect(fueraDe('/Users/x/repo-hermano', '/Users/x/repo')).toBe(true);
  expect(fueraDe('/Users/x/repo/dist-test', '/Users/x/repo')).toBe(false);
  expect(fueraDe('/Users/x/repo', '/Users/x/repo')).toBe(false);
});

test('cambiosDeConsola: lo que sale en una versión y no en la otra, con su tema y ancho', () => {
  const antes = { 'claro-1280': ['[error] viejo', '[warning] igual'] };
  const despues = { 'claro-1280': ['[warning] igual'], 'oscuro-390': ['[pageerror] nuevo'] };
  expect(cambiosDeConsola(antes, despues)).toEqual({ nuevas: ['oscuro-390: [pageerror] nuevo'], idas: ['claro-1280: [error] viejo'] });
});
