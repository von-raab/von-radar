// El almacenamiento de mentira de los tests (no es un test: lo importan ellos; la app nunca). Es .mjs para que
// revisiones/almacenamiento.test.js (que revisa los .js de src/) no lo cuente como código que nombra localStorage.
import { vi } from 'vitest';

/** Un localStorage o sessionStorage en memoria; `m` es el Map de adentro. @param {Record<string, string>} [inicial] */
export const memoria = (inicial = {}) => {
  const m = new Map(Object.entries(inicial));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, m };
};

/** Un almacenamiento que el navegador no deja usar (modo privado, cuota): todo lanza. */
export const roto = () => ({
  getItem: () => { throw new Error('SecurityError'); },
  setItem: () => { throw new Error('QuotaExceededError'); },
  removeItem: () => { throw new Error('SecurityError'); },
});

/**
 * Lo que necesita datos/cliente.js para arrancar de verdad en Node: los dos almacenamientos, la URL y la clave
 * inventadas y los módulos de nuevo (el próximo import arma otro cliente). `enLinea` y `fetch`, solo si vienen.
 * Se suelta con soltarEntorno() en el afterEach.
 * @param {{local?: any, pestana?: any, enLinea?: boolean, fetch?: any}} [o]
 */
export const entornoCliente = ({ local = memoria(), pestana = memoria(), enLinea, fetch } = {}) => {
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', pestana);
  if (enLinea !== undefined) vi.stubGlobal('navigator', { onLine: enLinea });
  if (fetch) vi.stubGlobal('fetch', fetch);
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'clave-publica-de-mentira');
  vi.resetModules();
  return { local, pestana };
};
export const soltarEntorno = () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); };
