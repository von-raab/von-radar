// S75 · Qué mensaje ve la persona cuando la carga de los datos falla.
import { describe, test, expect } from 'vitest';
import { errorDeCarga, MSJ_SIN_RESPUESTA, faltaLaTabla } from './carga.js';

describe('errorDeCarga', () => {
  test('por tiempo: la base tardó', () => {
    expect(errorDeCarga({ porTiempo: true, enLinea: true, error: new Error('AbortError') }).tipo).toBe('tiempo');
  });

  test('el aparato sin red: revisa tu conexión', () => {
    const r = errorDeCarga({ porTiempo: false, enLinea: false, error: new TypeError('Failed to fetch') });
    expect(r).toEqual({ tipo: 'red', mensaje: 'No pudimos conectar con la base. Revisa tu conexión.' });
  });

  test('con red, pero Supabase no contesta (fetch falla): el Radar no está respondiendo', () => {
    const r = errorDeCarga({ porTiempo: false, enLinea: true, error: new TypeError('Failed to fetch') });
    expect(r).toEqual({ tipo: 'sin-respuesta', mensaje: MSJ_SIN_RESPUESTA });
    expect(MSJ_SIN_RESPUESTA).toBe('El Radar no está respondiendo. Si sigue así, avísale a un admin '
      + '(puede que la base esté en pausa).');
  });

  test('con red y un 5xx (proyecto en pausa o caído): el Radar no está respondiendo', () => {
    for (const status of [500, 503, 540]) {
      expect(errorDeCarga({ porTiempo: false, enLinea: true, error: { message: 'x', status } }).tipo)
        .toBe('sin-respuesta');
    }
  });

  test('un error de la base (4xx): la base respondió con un error', () => {
    const r = errorDeCarga({ porTiempo: false, enLinea: true, error: { message: 'permission denied', status: 403 } });
    expect(r).toEqual({ tipo: 'base', mensaje: 'La base respondió con un error al cargar los datos.' });
  });
});

// S81: `responsables` es una tabla nueva. Si el Radar se despliega antes de aplicar su migración, la carga sigue
// (sin responsables) en vez de quedar en "No se pudieron cargar los datos".
describe('faltaLaTabla', () => {
  test('la base dice que la tabla no existe (Postgres 42P01 o PostgREST PGRST205)', () => {
    expect(faltaLaTabla({ code: '42P01' })).toBe(true);
    expect(faltaLaTabla({ code: 'PGRST205' })).toBe(true);
  });
  test('cualquier otro error (permiso, red, 5xx) no: esos sí cortan la carga', () => {
    expect(faltaLaTabla({ code: '42501' })).toBe(false);
    expect(faltaLaTabla({ message: 'Failed to fetch' })).toBe(false);
    expect(faltaLaTabla({ status: 503 })).toBe(false);
    expect(faltaLaTabla(null)).toBe(false);
  });
});
