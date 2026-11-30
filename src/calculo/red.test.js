// S106 (R2) · Una sola manera de reconocer que un pedido no llegó a la base. Antes había tres regex iguales
// (/fetch|network|abort/) en carga.js, trabajo.js y config.js, y ninguna reconocía el "Load failed" de Safari.
// Los textos son los que dan los navegadores cuando fetch no llega; los errores de Postgres son inventados.
import { describe, test, expect } from 'vitest';
import { esFallaDeRed, esFallaDeImport, MSJ_SESION_SIN_RENOVAR } from './red.js';

describe('esFallaDeRed', () => {
  test('los textos de fetch de Chrome, Firefox y Safari, sueltos o como los arma postgrest-js', () => {
    for (const texto of [
      'Failed to fetch',                                     // Chrome y Edge
      'NetworkError when attempting to fetch resource.',     // Firefox
      'Load failed',                                         // Safari e iPhone
      'The network connection was lost.',                    // Safari al cambiar de red
    ]) {
      expect(esFallaDeRed(new TypeError(texto)), texto).toBe(true);
      expect(esFallaDeRed({ message: `TypeError: ${texto}`, code: '' }), texto).toBe(true);
      expect(esFallaDeRed({ message: texto }), texto).toBe(true);
    }
  });

  test('R2: "TypeError: Load failed" (Safari) es falta de red', () => {
    expect(esFallaDeRed({ message: 'TypeError: Load failed', details: '', hint: '', code: '' })).toBe(true);
  });

  test('status 0 sin código de Postgres es falta de red; con código, no', () => {
    expect(esFallaDeRed({ message: 'algo', status: 0 })).toBe(true);
    expect(esFallaDeRed({ message: 'algo', status: 0, code: '' })).toBe(true);
    expect(esFallaDeRed({ name: 'AuthRetryableFetchError', message: '{}', status: 0 })).toBe(true);
    expect(esFallaDeRed({ message: 'algo', status: 0, code: '42501' })).toBe(false);
  });

  test('un AbortError (el tope del cliente) es falta de red, con nombre o dentro del mensaje', () => {
    expect(esFallaDeRed(new DOMException('This operation was aborted', 'AbortError'))).toBe(true);
    expect(esFallaDeRed({ message: 'AbortError: This operation was aborted', code: '' })).toBe(true);
  });

  test('R8: el pedido que no salió por la sesión sin renovar es falta de red', () => {
    expect(esFallaDeRed({ name: 'SesionSinRenovar', message: MSJ_SESION_SIN_RENOVAR })).toBe(true);
    expect(esFallaDeRed({ message: `SesionSinRenovar: ${MSJ_SESION_SIN_RENOVAR}`, code: '' })).toBe(true);
    // Storage lo envuelve en su propio error, con el mismo mensaje
    expect(esFallaDeRed({ name: 'StorageUnknownError', message: MSJ_SESION_SIN_RENOVAR })).toBe(true);
  });

  test('un error de Postgres no es falta de red', () => {
    expect(esFallaDeRed({ message: 'new row violates row-level security policy', code: '42501' })).toBe(false);
    expect(esFallaDeRed({ message: 'duplicate key value violates unique constraint', code: '23505', status: 409 }))
      .toBe(false);
    expect(esFallaDeRed({ message: 'Could not find the table', code: 'PGRST205', status: 404 })).toBe(false);
    expect(esFallaDeRed({ message: 'Service Unavailable', status: 503 })).toBe(false);   // contestó: es la base
  });

  test('nada, o un error cualquiera, no es falta de red', () => {
    expect(esFallaDeRed(null)).toBe(false);
    expect(esFallaDeRed(undefined)).toBe(false);
    expect(esFallaDeRed(new Error('otra cosa'))).toBe(false);
    expect(esFallaDeRed({ name: 'TopeDeTiempo', message: 'Pasaron 15000 ms sin respuesta' })).toBe(false);
  });
});

// R7: un import() que no llega (un deploy nuevo borró el archivo viejo, o se cortó la red al pedirlo).
describe('esFallaDeImport', () => {
  test('los textos de Chrome, Firefox y Safari, y el CSS que Vite no pudo precargar', () => {
    for (const e of [
      new TypeError('Failed to fetch dynamically imported module: https://radar.example/assets/kalai-abc.js'),
      new TypeError('error loading dynamically imported module: https://radar.example/assets/kalai-abc.js'),
      new TypeError('Importing a module script failed.'),
      new Error('Unable to preload CSS for /assets/est-abc.css'),
    ]) expect(esFallaDeImport(e), e.message).toBe(true);
  });
  test('un error del módulo mismo no es una falla del import', () => {
    expect(esFallaDeImport(new ReferenceError('x is not defined'))).toBe(false);
    expect(esFallaDeImport(new Error('otra cosa'))).toBe(false);
    expect(esFallaDeImport(null)).toBe(false);
  });
});
