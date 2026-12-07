// crearTap: la salida tipo TAP de las pruebas de la CI contra el Supabase local (importador/prueba-ci*.mjs y
// scripts/supabase-acceso-api.mjs).
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { crearTap } from './tap.mjs';

let log, error, salir;
beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  salir = vi.spyOn(process, 'exit').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); });
const lineas = espia => espia.mock.calls.map(c => c[0]);

describe('crearTap', () => {
  test('numera cada comprobación y, si todo pasó, cierra con el plan y el total', () => {
    const { ok, terminar } = crearTap();
    ok(true, 'una');
    ok(1 === 1, 'dos', 'no se muestra');
    terminar();
    expect(lineas(log)).toEqual(['ok 1 - una', 'ok 2 - dos', '1..2', 'Las 2 comprobaciones pasaron.']);
    expect(salir).not.toHaveBeenCalled();
  });
  test('la que falla lleva su detalle; al cerrar dice cuántas fallaron y sale con 1', () => {
    const { ok, terminar } = crearTap();
    ok(false, 'una', 'status 500');
    ok(false, 'otra');
    ok(true, 'la tercera');
    terminar();
    expect(lineas(log)).toEqual(['not ok 1 - una  (status 500)', 'not ok 2 - otra', 'ok 3 - la tercera', '1..3']);
    expect(lineas(error)).toEqual(['2 de 3 comprobaciones fallaron.']);
    expect(salir).toHaveBeenCalledWith(1);
  });
  test('con otras palabras para lo que falló y lo que pasó', () => {
    const t = crearTap({ fallaron: 'pruebas de acceso', pasaron: 'pruebas de acceso por la API' });
    t.ok(true, 'una');
    t.terminar();
    expect(lineas(log).at(-1)).toBe('Las 1 pruebas de acceso por la API pasaron.');
    const u = crearTap({ fallaron: 'pruebas de acceso', pasaron: 'pruebas de acceso por la API' });
    u.ok(false, 'una');
    u.terminar();
    expect(lineas(error)).toEqual(['1 de 1 pruebas de acceso fallaron.']);
  });
});
