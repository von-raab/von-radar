// S82: lo que datos/cliente.js hace con el almacenamiento del navegador: dónde le dice a supabase-js que guarde la
// sesión (según la casilla "Mantener mi sesión iniciada", leída antes de crear el cliente), la casilla misma y las
// marcas del aparato. supabase-js y los dos almacenamientos son de mentira; la URL y la clave, inventadas.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const creados = vi.hoisted(() => []);
vi.mock('@supabase/supabase-js', () => ({ createClient: (url, clave, opciones) => { creados.push(opciones); return { opciones }; } }));

const memoria = (inicial = {}) => {
  const m = new Map(Object.entries(inicial));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
};
const roto = () => ({
  getItem: () => { throw new Error('SecurityError'); },
  setItem: () => { throw new Error('SecurityError'); },
  removeItem: () => { throw new Error('SecurityError'); },
});

let local, pestana;
const cargar = async (enLocal = {}, { sinAlmacen = false } = {}) => {
  local = sinAlmacen ? roto() : memoria(enLocal);
  pestana = sinAlmacen ? roto() : memoria();
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', pestana);
  vi.resetModules();
  creados.length = 0;
  return import('./cliente.js');
};

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'clave-publica-de-mentira');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('el almacenamiento de la sesión', () => {
  test('el cliente del Radar guarda la sesión con el storage propio, en la clave de siempre', async () => {
    const c = await cargar();
    const auth = creados.find(o => o.auth.storageKey === 'radar-sesion').auth;
    expect(auth.persistSession).toBe(true);
    expect(auth.storage).toBe(c.almacenSesion);
  });
  test('primera vez en el aparato: mantiene, y la sesión va a localStorage', async () => {
    const c = await cargar();
    expect(c.mantenerSesion()).toBe(true);
    c.almacenSesion.setItem('radar-sesion', 's');
    expect(local.getItem('radar-sesion')).toBe('s');
    expect(pestana.getItem('radar-sesion')).toBeNull();
  });
  test('si en este aparato se entró sin mantener, la sesión va a sessionStorage', async () => {
    const c = await cargar({ radar_mantener_sesion: '0' });
    expect(c.mantenerSesion()).toBe(false);
    c.almacenSesion.setItem('radar-sesion', 's');
    expect(pestana.getItem('radar-sesion')).toBe('s');
    expect(local.getItem('radar-sesion')).toBeNull();
  });
  test('elegirMantener recuerda la casilla en el aparato y cambia dónde se guarda lo que sigue', async () => {
    const c = await cargar();
    c.elegirMantener(false);
    expect(local.getItem('radar_mantener_sesion')).toBe('0');
    expect(c.mantenerSesion()).toBe(false);
    c.almacenSesion.setItem('radar-sesion', 's');
    expect(pestana.getItem('radar-sesion')).toBe('s');
    c.elegirMantener(true);
    expect(local.getItem('radar_mantener_sesion')).toBe('1');
    expect(c.mantenerSesion()).toBe(true);
  });
  test('olvidarSesion borra la sesión de los dos almacenamientos, con lo que supabase-js guarda al lado', async () => {
    const c = await cargar({ 'radar-sesion': 's', 'radar-sesion-user': 'u', radar_mantener_sesion: '1' });
    pestana.setItem('radar-sesion', 'vieja');
    pestana.setItem('radar-sesion-code-verifier', 'v');
    c.olvidarSesion();
    for (const k of ['radar-sesion', 'radar-sesion-user', 'radar-sesion-code-verifier']) {
      expect(local.getItem(k)).toBeNull();
      expect(pestana.getItem(k)).toBeNull();
    }
    expect(c.almacenSesion.getItem('radar-sesion')).toBeNull();
    expect(local.getItem('radar_mantener_sesion')).toBe('1');   // la casilla del aparato se queda
  });
  test('el cliente desechable (verificar la clave actual) sigue sin persistencia', async () => {
    const c = await cargar();
    c.clienteDesechable();
    const auth = creados.find(o => o.auth.storageKey === 'radar-sesion-verificacion').auth;
    expect(auth.persistSession).toBe(false);
    expect(auth.storage).toBeUndefined();
  });
});

describe('las marcas del aparato', () => {
  test('desde cuándo corre la sesión mantenida: se anota, se lee y se olvida', async () => {
    const c = await cargar();
    expect(c.inicioGuardado()).toBeNull();
    c.anotarInicio(1_800_000_000_000);
    expect(local.getItem('radar_sesion_desde')).toBe('1800000000000');
    expect(c.inicioGuardado()).toBe(1_800_000_000_000);
    c.olvidarInicio();
    expect(c.inicioGuardado()).toBeNull();
  });
  test('una marca que no es un número no cuenta', async () => {
    const c = await cargar({ radar_sesion_desde: 'basura' });
    expect(c.inicioGuardado()).toBeNull();
  });
  test('el aviso de sesión vencida guarda los días y se toma una sola vez', async () => {
    const c = await cargar();
    expect(c.tomarAvisoVencida()).toBeNull();
    c.anotarSesionVencida(30);
    expect(c.tomarAvisoVencida()).toBe(30);
    expect(c.tomarAvisoVencida()).toBeNull();
  });
});

describe('si el navegador no deja usar el almacenamiento', () => {
  test('nada lanza: mantiene por defecto, sin marcas ni avisos', async () => {
    const c = await cargar({}, { sinAlmacen: true });
    expect(c.mantenerSesion()).toBe(true);
    expect(() => { c.elegirMantener(false); c.anotarInicio(1); c.olvidarInicio(); c.anotarSesionVencida(30); c.olvidarSesion(); }).not.toThrow();
    expect(c.mantenerSesion()).toBe(false);   // vale para esta página, aunque no se pueda recordar
    expect(c.inicioGuardado()).toBeNull();
    expect(c.tomarAvisoVencida()).toBeNull();
  });
});
