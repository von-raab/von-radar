// "Salir" sin red y con el token vencido (bug #10 de la revisión de código): el computador estuvo suspendido más de una
// hora y vuelve sin wifi. supabase-js, para cerrar la sesión, primero intenta renovar el token vencido (unos 25 s de
// reintentos) y después devuelve el error sin borrar `radar-sesion`: la página se recarga y parece que salió, pero al
// volver la red la próxima persona que abre el Radar en ese aparato entra sola con esa cuenta.
//
// Con el supabase-js de verdad (el de package.json) y una red de mentira. La sesión es sintética; desde S82 vive en
// localStorage ("Mantener mi sesión iniciada") o en sessionStorage (sin mantener): salir la borra de los dos.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { crearSalida } from '../salida.js';

const memoria = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
};
const ahora = () => Math.floor(Date.now() / 1000);
const sesion = (expiraEn) => ({
  access_token: 'token.de.mentira', refresh_token: 'renovar-de-mentira', token_type: 'bearer', expires_in: 3600,
  expires_at: expiraEn, user: { id: 'u-sintetico', email: 'ficticio.equipo@vonraab.com' },
});
const sinRed = () => vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));

let local, pestana;
/** Carga datos/sesion.js (y con él el cliente de verdad) con la sesión guardada donde corresponde. */
const cargar = async ({ mantener = true, enLinea, red }) => {
  local = memoria();
  pestana = memoria();
  if (!mantener) local.setItem('radar_mantener_sesion', '0');
  (mantener ? local : pestana).setItem('radar-sesion', JSON.stringify(sesion(ahora() + 3600)));
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', pestana);
  vi.stubGlobal('navigator', { onLine: enLinea });
  vi.stubGlobal('fetch', red);
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'clave-publica-de-mentira');
  vi.resetModules();
  const m = await import('./sesion.js');
  await m.sesionActual().catch(() => null);   // el cliente terminó de arrancar (con la sesión vigente)
  return m;
};
/** Pasó más de una hora (el token venció) mientras el computador dormía. */
const vencer = (almacen) => almacen.setItem('radar-sesion', JSON.stringify(sesion(ahora() - 3600)));
const medir = async (f) => { const t = Date.now(); await f(); return Date.now() - t; };
// Cuánto tarda cuando hay que esperar el tope, en tiempo simulado (2026-11-19): con la máquina cargada por otras
// pruebas, medir esos segundos con el reloj de verdad a ratos pasaba el límite sin que nada estuviera mal. Con relojes de mentira, los reintentos de supabase-js (unos 25 s)
// y el tope de salir (unos segundos) corren igual, solo que sin esperar: si salir esperara la renovación, el tiempo
// simulado lo muestra igual. Avanza de a 50 ms hasta que termina (o hasta 60 s simulados).
const medirSimulado = async (f) => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  try {
    const t = Date.now();
    let listo = false, error = null;
    Promise.resolve().then(f).then(() => { listo = true; }, e => { error = e; listo = true; });
    await new Promise(r => setImmediate(r));   // lo que termina sin esperar ningún reloj, termina en 0 ms simulados
    for (let i = 0; i < 1200 && !listo; i++) await vi.advanceTimersByTimeAsync(50);
    if (error) throw error;
    expect(listo, 'no terminó en 60 s simulados').toBe(true);
    return Date.now() - t;
  } finally {
    // Lo que siguió esperando (los reintentos de renovación de un cliente que ya salió) termina acá, en tiempo
    // simulado, y no se cuela en la red de mentira de la prueba siguiente.
    await vi.advanceTimersByTimeAsync(60_000);
    vi.clearAllTimers();
    vi.useRealTimers();
  }
};

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('salir sin poder hablar con Auth', () => {
  test('sin red y con el token vencido: borra la sesión de este navegador y no espera la renovación', async () => {
    const red = sinRed();
    const { salir } = await cargar({ enLinea: false, red });
    vencer(local);
    const ms = await medir(salir);
    expect(local.getItem('radar-sesion')).toBeNull();
    expect(pestana.getItem('radar-sesion')).toBeNull();
    expect(ms).toBeLessThan(1000);
  }, 40_000);

  test('sin mantener la sesión (sessionStorage), igual', async () => {
    const { salir } = await cargar({ mantener: false, enLinea: false, red: sinRed() });
    vencer(pestana);
    await salir();
    expect(pestana.getItem('radar-sesion')).toBeNull();
    expect(local.getItem('radar-sesion')).toBeNull();
  }, 40_000);

  test('el navegador cree que hay red pero no llega nada: espera unos segundos y la borra igual', async () => {
    const { salir } = await cargar({ enLinea: true, red: sinRed() });
    vencer(local);
    const ms = await medirSimulado(salir);
    expect(local.getItem('radar-sesion')).toBeNull();
    expect(ms).toBeLessThan(5000);
  }, 40_000);
});

describe('salir con red', () => {
  test('le avisa a Auth (cierra la sesión en el servidor) y la borra', async () => {
    const red = vi.fn(async () => new Response(null, { status: 204 }));
    const { salir } = await cargar({ enLinea: true, red });
    await salir();
    expect(red.mock.calls.some(([url]) => /\/auth\/v1\/logout\?scope=local/.test(String(url)))).toBe(true);
    expect(local.getItem('radar-sesion')).toBeNull();
  });
});

// Antes de salir, arranque.js manda lo pendiente (la actividad de S20, los errores de S48) mientras hay sesión. Con el
// token vencido, ese envío también pasa por la renovación: sin red, otros 25 s de espera antes de llegar a salir().
describe('lo pendiente antes de salir', () => {
  const insertarActividad = async () => {
    const { supabase } = await import('./cliente.js');
    return supabase.from('actividad').insert({ tipo: 'tiempo' });
  };

  test('sin red no se espera: ni siquiera se intenta', async () => {
    const red = sinRed();
    const { mandarPendiente } = await cargar({ enLinea: false, red });
    vencer(local);
    red.mockClear();
    const ms = await medir(() => mandarPendiente([insertarActividad]));
    expect(ms).toBeLessThan(1000);
    expect(red).not.toHaveBeenCalled();
  }, 40_000);

  test('si el navegador cree que hay red pero no llega nada: unos segundos como mucho', async () => {
    const { mandarPendiente } = await cargar({ enLinea: true, red: sinRed() });
    vencer(local);
    const ms = await medirSimulado(() => mandarPendiente([insertarActividad]));
    expect(ms).toBeLessThan(5000);
  }, 40_000);

  test('con red, espera a que termine cada envío', async () => {
    const { mandarPendiente } = await cargar({ enLinea: true, red: vi.fn(async () => new Response(null, { status: 204 })) });
    const hechos = [];
    await mandarPendiente([
      () => new Promise(listo => setTimeout(() => { hechos.push('actividad'); listo(); }, 50)),
      async () => { hechos.push('errores'); },
      () => Promise.reject(new Error('si uno falla, se sale igual')),
    ]);
    expect(hechos.sort()).toEqual(['actividad', 'errores']);
  });
});

// "Salir" con el Radar abierto (src/salida.js, como lo arma arranque.js): el aviso SIGNED_OUT recarga la página para
// cuando la sesión se cierra en otra pestaña. Desde supabase-js 2.119 ese aviso llega ANTES de `/logout`: si recargara,
// cortaría el pedido y el refresh token quedaría vivo en Auth. Con el supabase-js de package.json, sea cual sea.
describe('salir con el Radar abierto', () => {
  test('avisa a Auth (/logout) y recién después recarga, una sola vez', async () => {
    const pasos = [];
    const red = vi.fn(async (url) => {
      if (/\/auth\/v1\/logout/.test(String(url))) {
        pasos.push('logout: pedido');
        await new Promise(listo => setTimeout(listo, 50));
        pasos.push('logout: respondido');
      }
      return new Response(null, { status: 204 });
    });
    const { salir, alSalir } = await cargar({ enLinea: true, red });
    const salida = crearSalida({
      salir, limpiar: async () => {}, radarAbierto: () => true, recargar: () => { pasos.push('recarga'); },
    });
    alSalir(salida.alCerrarse);
    await salida.salirYRecargar();
    await new Promise(listo => setTimeout(listo, 20));   // lo que el aviso haya dejado pendiente
    expect(pasos).toEqual(['logout: pedido', 'logout: respondido', 'recarga']);
    expect(local.getItem('radar-sesion')).toBeNull();
  });
});
