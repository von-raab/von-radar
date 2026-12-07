// S59: la política de la clave es solo el largo (6, el mínimo de Supabase): sin mayúsculas, números ni símbolos.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

// S106: Auth de mentira (lo que contestan getSession, getUser y signInWithPassword lo pone cada test).
const auth = vi.hoisted(() => ({ sesion: null, errorSesion: null, errorUsuario: null, entrar: null, cerradas: 0 }));
vi.mock('./cliente.js', () => ({
  supabase: { auth: {
    getSession: async () => ({ data: { session: auth.sesion }, error: auth.errorSesion }),
    getUser: async () => ({ data: { user: auth.sesion?.user ?? null }, error: auth.errorUsuario }),
    signOut: async () => { auth.cerradas++; return { error: null }; },
    signInWithPassword: async () => auth.entrar,
  } },
  clienteDesechable: () => null,
  olvidarSesion: () => {},
}));
import { CLAVE_MINIMA, faltaEnClave, sesionActual, entrar } from './sesion.js';
import { MSJ_SIN_RESPUESTA } from '../calculo/carga.js';
import { esFallaDeRed } from '../calculo/red.js';
import { CLAVE_MINIMA as MINIMA_DE_LA_FUNCION } from '../../supabase/functions/admin-usuarios/reglas.js';

describe('faltaEnClave', () => {
  test('el mínimo es 6, igual que el de la función admin-usuarios y el de config.toml', () => {
    expect(CLAVE_MINIMA).toBe(6);
    expect(MINIMA_DE_LA_FUNCION).toBe(CLAVE_MINIMA);
  });
  test('con menos de 6 dice cuántos faltan como mínimo', () => {
    expect(faltaEnClave('abc12')).toBe('Le falta: 6 caracteres como mínimo.');
    expect(faltaEnClave('')).toBe('Le falta: 6 caracteres como mínimo.');
  });
  test('6 caracteres cualquiera alcanzan: no pide mayúsculas, números ni símbolos', () => {
    expect(faltaEnClave('abcdef')).toBe('');
    expect(faltaEnClave('123456')).toBe('');
    expect(faltaEnClave('ABCDEF')).toBe('');
  });
});

// S106 (R1): con la base en pausa y el token vencido, auth-js no logra renovar y, durante el enfriamiento de 60 s,
// getSession devuelve {session: null, error: AuthRetryableFetchError}. sesionActual devolvía null y "Reintentar" mandaba
// a Entrar aunque la sesión seguía guardada; y Entrar decía "Revisa tu conexión" con el aparato en línea.
describe('R1: la base en pausa', () => {
  // Como el de auth-js: un AuthRetryableFetchError de un fetch que no llegó tiene status 0.
  const reintentable = () => Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 });
  beforeEach(() => {
    Object.assign(auth, { sesion: null, errorSesion: null, errorUsuario: null, entrar: null, cerradas: 0 });
    vi.stubGlobal('navigator', { onLine: true });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  test('si getSession no pudo renovar por la red, sesionActual lanza un error de red (no devuelve null)', async () => {
    auth.errorSesion = reintentable();
    const e = await sesionActual().then(() => 'sin error', x => x);
    expect(e).not.toBe('sin error');
    expect(esFallaDeRed(e)).toBe(true);
    expect(auth.cerradas).toBe(0);   // la sesión guardada no se toca
  });

  test('sin sesión guardada y sin error, sigue siendo null (la pantalla de entrar)', async () => {
    expect(await sesionActual()).toBeNull();
  });

  test('Entrar con status 0 y el aparato en línea: puede que la base esté en pausa', async () => {
    auth.entrar = { data: { session: null }, error: reintentable() };
    expect(await entrar('ana', 'clave-de-prueba')).toEqual({ ok: false, mensaje: MSJ_SIN_RESPUESTA });
  });

  test('Entrar con un 540 (proyecto en pausa) y en línea: el mismo texto', async () => {
    auth.entrar = { data: { session: null }, error: { name: 'AuthUnknownError', status: 540 } };
    expect((await entrar('ana', 'clave-de-prueba')).mensaje).toBe(MSJ_SIN_RESPUESTA);
  });

  test('Entrar sin red en el aparato: revisa tu conexión', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    auth.entrar = { data: { session: null }, error: reintentable() };
    expect((await entrar('ana', 'clave-de-prueba')).mensaje).toMatch(/Revisa tu conexión/);
  });
});
