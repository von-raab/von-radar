// Auditoría de fiabilidad (fiabilidad-1 y fiabilidad-4), con el supabase-js de verdad (el de package.json) y una red de
// mentira. Antes, un pedido sin respuesta quedaba colgado para siempre (la barra en "Guardando…", el arranque en
// "Revisando tu acceso") y la membresía fallaba sin decir el estado HTTP, así que con la base en pausa (503) el arranque
// decía "Revisa tu conexión". Todo sintético: ni sesión ni filas reales.
import { describe, test, expect, vi, afterEach } from 'vitest';

const memoria = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
};
const abortado = () => new DOMException('This operation was aborted', 'AbortError');

/** Una red que nunca contesta (como fetch, rechaza cuando se aborta su señal) y anota cada pedido. */
const redColgada = () => vi.fn((url, op = {}) => {
  if (op.signal?.aborted) return Promise.reject(abortado());
  return new Promise((_, rechazar) => op.signal?.addEventListener('abort', () => rechazar(abortado())));
});
/** Una red que contesta siempre con ese estado y ese cuerpo (con Retry-After: 0, postgrest-js reintenta sin esperar). */
const redCon = (status, cuerpo) => vi.fn(async () => new Response(JSON.stringify(cuerpo), {
  status, headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
}));

/** Carga datos/sesion.js (y con él el cliente de verdad) sin sesión guardada, con la red dada. */
const cargar = async (red) => {
  vi.stubGlobal('localStorage', memoria());
  vi.stubGlobal('sessionStorage', memoria());
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'clave-publica-de-mentira');
  vi.resetModules();
  const sesion = await import('./sesion.js');
  const { supabase } = await import('./cliente.js');
  await supabase.auth.getSession();   // el cliente terminó de arrancar (sin sesión: nada va a Auth)
  vi.stubGlobal('fetch', red);
  return { ...sesion, supabase };
};

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('un pedido colgado', () => {
  test('una lectura sin respuesta se corta a los 20 s y sale una sola vez (postgrest-js no la reintenta)', async () => {
    const red = redColgada();
    const { miMembresia } = await cargar(red);
    vi.useFakeTimers();
    let r = 'colgado';
    miMembresia('u-sintetico').catch(e => { r = e; });
    await vi.advanceTimersByTimeAsync(19_000);
    expect(r).toBe('colgado');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(r).toBeInstanceOf(Error);
    expect(String(r.message)).toMatch(/abort/i);
    await vi.advanceTimersByTimeAsync(120_000);   // y no hay reintentos después
    expect(red).toHaveBeenCalledTimes(1);
  });

  test('un guardado (PATCH) sin respuesta termina a los 20 s como "sin conexión" (tipo red), no queda en "Guardando…"', async () => {
    const red = redColgada();
    const { supabase } = await cargar(red);
    const { pedir } = await import('./trabajo.js');
    vi.useFakeTimers();
    let r = 'colgado';
    pedir(supabase.from('propuestas').update({ nombre: 'Propuesta sintética' }).eq('id', 'x').select())
      .catch(e => { r = e; });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(r).toMatchObject({ name: 'ErrorGuardado', tipo: 'red' });
    expect(red).toHaveBeenCalledTimes(1);
  });
});

describe('la membresía conserva el estado HTTP', () => {
  test('con la base en pausa (503), el error trae status 503', async () => {
    const { miMembresia } = await cargar(redCon(503, { message: 'Service Unavailable' }));
    await expect(miMembresia('u-sintetico')).rejects.toMatchObject({ status: 503 });
  });

  test('con un error propio de la base (403), el error trae status 403', async () => {
    const { miMembresia } = await cargar(redCon(403, { code: '42501', message: 'permission denied for table miembros' }));
    await expect(miMembresia('u-sintetico')).rejects.toMatchObject({ status: 403 });
  });

  test('sin fila, sigue siendo null (no es miembro)', async () => {
    const { miMembresia } = await cargar(redCon(200, null));
    await expect(miMembresia('u-sintetico')).resolves.toBeNull();
  });
});
