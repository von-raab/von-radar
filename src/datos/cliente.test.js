// S82: lo que datos/cliente.js hace con el almacenamiento del navegador: dónde le dice a supabase-js que guarde la
// sesión (según la casilla "Mantener mi sesión iniciada", leída antes de crear el cliente), la casilla misma y las
// marcas del aparato. supabase-js y los dos almacenamientos son de mentira; la URL y la clave, inventadas.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { memoria, roto, entornoCliente, soltarEntorno } from '../sesion/almacen-falso.mjs';
import { esFallaDeRed, MSJ_SESION_SIN_RENOVAR } from '../calculo/red.js';

const creados = vi.hoisted(() => []);
vi.mock('@supabase/supabase-js', () => ({ createClient: (url, clave, opciones) => { creados.push(opciones); return { opciones }; } }));

let local, pestana;
const cargar = async (enLocal = {}, { sinAlmacen = false } = {}) => {
  ({ local, pestana } = entornoCliente(sinAlmacen ? { local: roto(), pestana: roto() } : { local: memoria(enLocal) }));
  creados.length = 0;
  return import('./cliente.js');
};

afterEach(soltarEntorno);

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
  test('S118: el aviso de sesión cerrada por la base se toma una sola vez', async () => {
    const c = await cargar();
    c.anotarSesionVencida('cerrada');
    expect(c.tomarAvisoVencida()).toBe('cerrada');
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

// Auditoría de fiabilidad (fiabilidad-1): ningún pedido a Supabase tenía tope de tiempo salvo la carga inicial. Un PATCH
// sin respuesta dejaba la barra en "Guardando…" para siempre y trababa los guardados siguientes. El fetch global del
// cliente corta cada pedido de la Data API, Storage y la Edge Function a los N ms con un AbortError (que postgrest-js
// no reintenta). Auth y las tablas que van con keepalive quedan como antes. La red es de mentira: nunca contesta.
describe('el tope de tiempo de cada pedido', () => {
  const URL_BASE = 'http://127.0.0.1:54321';
  /** @type {{url: string, op: any}[]} */
  let pedidos;
  const colgado = (url, op = {}) => {
    pedidos.push({ url: String(url), op });
    const abortado = () => new DOMException('This operation was aborted', 'AbortError');
    // como fetch: con la señal ya abortada rechaza al tiro; si no, cuando se aborte
    if (op.signal?.aborted) return Promise.reject(abortado());
    return new Promise((_, rechazar) => op.signal?.addEventListener('abort', () => rechazar(abortado())));
  };
  const fetchDelCliente = async () => {
    await cargar();
    return creados.find(o => o.auth.storageKey === 'radar-sesion').global.fetch;
  };
  /** Lo que pasa con el pedido a los `ms`: 'colgado', 'AbortError' o 'ok'. */
  const estadoA = async (promesa, ms) => {
    let estado = 'colgado';
    promesa.then(() => { estado = 'ok'; }, e => { estado = e?.name || 'error'; });
    await vi.advanceTimersByTimeAsync(ms);
    return estado;
  };

  beforeEach(() => { pedidos = []; vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  test('un PATCH de la Data API sin respuesta se corta a los 20 s con un AbortError', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', colgado);
    const p = f(`${URL_BASE}/rest/v1/propuestas?id=eq.1`, { method: 'PATCH', body: '{"nombre":"x"}' });
    expect(await estadoA(p, 19_999)).toBe('colgado');
    expect(await estadoA(p, 1)).toBe('AbortError');
    expect(pedidos).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('las lecturas (GET y HEAD) y los POST chicos a /rpc también tienen 20 s', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', colgado);
    for (const [url, op] of [
      [`${URL_BASE}/rest/v1/miembros?select=email`, { method: 'GET' }],
      [`${URL_BASE}/rest/v1/personas?select=id`, { method: 'HEAD' }],
      [`${URL_BASE}/rest/v1/rpc/guardar_estado_creador`, { method: 'POST', body: '{"p_estado":"ok"}' }],
      [`${URL_BASE}/rest/v1/config_equipo?select=id`, undefined],   // sin opciones: un GET
    ]) {
      const p = f(url, op);
      expect(await estadoA(p, 20_000), url).toBe('AbortError');
    }
  });

  test('Storage, la Edge Function y los POST con cuerpo grande (altas, Importar) tienen 60 s', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', colgado);
    const grande = JSON.stringify(Array.from({ length: 2000 }, (_, i) => ({ id: `p${i}`, nombre: 'Creador sintético' })));
    expect(grande.length).toBeGreaterThan(50_000);
    for (const [url, op] of [
      [`${URL_BASE}/storage/v1/object/fotos/personas/p1.webp`, { method: 'POST', body: 'x' }],
      [`${URL_BASE}/storage/v1/object/sign/fotos`, { method: 'POST', body: '{}' }],
      [`${URL_BASE}/functions/v1/admin-usuarios`, { method: 'POST', body: '{}' }],
      [`${URL_BASE}/rest/v1/personas`, { method: 'POST', body: grande }],
    ]) {
      const p = f(url, op);
      expect(await estadoA(p, 20_000), url).toBe('colgado');
      expect(await estadoA(p, 40_000), url).toBe('AbortError');
    }
  });

  test('las escrituras que no se pueden repetir sin cuidado (POST a una tabla, DELETE) tienen 60 s', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', colgado);
    for (const [url, op] of [
      [`${URL_BASE}/rest/v1/campanas`, { method: 'POST', body: '{"id":"c1"}' }],
      [`${URL_BASE}/rest/v1/piezas?id=in.(1,2)`, { method: 'DELETE' }],
    ]) {
      const p = f(url, op);
      expect(await estadoA(p, 20_000), url).toBe('colgado');
      expect(await estadoA(p, 40_000), url).toBe('AbortError');
    }
  });

  test('Auth queda como antes: sin tope ni señal propia (auth-js ya reintenta solo)', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', colgado);
    const p = f(`${URL_BASE}/auth/v1/user`, { method: 'GET' });
    expect(await estadoA(p, 120_000)).toBe('colgado');
    expect(pedidos[0].op.signal).toBeUndefined();
  });

  test('la actividad y los errores siguen con keepalive y sin tope', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', colgado);
    for (const tabla of ['actividad', 'errores_cliente']) {
      const p = f(`${URL_BASE}/rest/v1/${tabla}`, { method: 'POST', body: '[]' });
      expect(await estadoA(p, 120_000), tabla).toBe('colgado');
    }
    expect(pedidos.map(x => [x.op.keepalive, x.op.signal])).toEqual([[true, undefined], [true, undefined]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('con la señal del pedido (la carga de 15 s de cargar.js), abortarla corta el pedido al tiro', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', colgado);
    const externa = new AbortController();
    const p = f(`${URL_BASE}/rest/v1/personas?select=id`, { method: 'GET', signal: externa.signal });
    expect(await estadoA(p, 1000)).toBe('colgado');
    externa.abort();
    expect(await estadoA(p, 0)).toBe('AbortError');
    expect(vi.getTimerCount()).toBe(0);
  });

  // Revisión integral de mejoras: fetch se resuelve con las cabeceras y el cuerpo se lee después. La carga de cargar.js
  // corta a los 15 s abortando su señal; antes de los topes esa señal iba directo a fetch y cortaba también un cuerpo
  // que se quedó a medias. Tiene que seguir cortándolo: la señal propia se aborta aunque las cabeceras ya llegaron.
  test('abortar la señal del pedido después de las cabeceras corta también la lectura del cuerpo', async () => {
    const f = await fetchDelCliente();
    /** @type {AbortSignal | undefined} */
    let propia;
    vi.stubGlobal('fetch', vi.fn(async (_url, op) => { propia = op.signal; return new Response('[]', { status: 200 }); }));
    const externa = new AbortController();
    await f(`${URL_BASE}/rest/v1/personas?select=id`, { method: 'GET', signal: externa.signal });
    expect(propia?.aborted).toBe(false);
    externa.abort();
    expect(propia?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('con una señal ya abortada, el pedido sale abortado', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', colgado);
    const externa = new AbortController();
    externa.abort();
    const p = f(`${URL_BASE}/rest/v1/personas?select=id`, { method: 'GET', signal: externa.signal });
    expect(await estadoA(p, 0)).toBe('AbortError');
  });

  // S106 (R10): la respuesta llega con su estado, cabeceras y cuerpo; el temporizador se limpia al leer el cuerpo entero.
  test('si la base contesta a tiempo, la respuesta llega igual y el temporizador se limpia', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200 })));
    const r = await f(`${URL_BASE}/rest/v1/miembros?select=email`, { method: 'GET' });
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('[]');
    expect(vi.getTimerCount()).toBe(0);
  });
});

// S106 (R1): la sonda de la base. Con la base en pausa, el arranque esperaba 15 s y decía "La base tardó más de 15
// segundos"; ahora le pregunta a /auth/v1/health con un tope de 5 s y, si tampoco llega o contesta 540, dice que
// puede estar en pausa. La red es de mentira.
describe('R1: sondearBase', () => {
  afterEach(() => { vi.useRealTimers(); });
  const URL_BASE = 'http://127.0.0.1:54321';

  test('pide /auth/v1/health con la clave publicable; si contesta 200, la base responde', async () => {
    const c = await cargar();
    const pedidos = [];
    vi.stubGlobal('fetch', vi.fn(async (url, op) => { pedidos.push({ url: String(url), op }); return new Response('{}'); }));
    expect(await c.sondearBase()).toBe('responde');
    expect(pedidos[0].url).toBe(`${URL_BASE}/auth/v1/health`);
    expect(new Headers(pedidos[0].op.headers).get('apikey')).toBe('clave-publica-de-mentira');
  });

  test('si el pedido no llega (Safari, Chrome) o contesta 540, la base no responde', async () => {
    const c = await cargar();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Load failed'); }));
    expect(await c.sondearBase()).toBe('sin-respuesta');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 540 })));
    expect(await c.sondearBase()).toBe('sin-respuesta');
  });

  test('si no contesta en 5 s, la base no responde', async () => {
    const c = await cargar();
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_url, op) => new Promise((_, rechazar) =>
      op.signal.addEventListener('abort', () => rechazar(new DOMException('aborted', 'AbortError')))));
    let r = 'esperando';
    c.sondearBase().then(x => { r = x; });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(r).toBe('esperando');
    await vi.advanceTimersByTimeAsync(1);
    expect(r).toBe('sin-respuesta');
    expect(vi.getTimerCount()).toBe(0);
  });
});

// S106 (R8): si la renovación del token falla con un error reintentable y el token ya venció, supabase-js manda el
// pedido con la clave publicable (como anónimo). La base lo rechazaba como 'permiso' (definitivo): sin Reintentar ni
// aviso al cerrar, y el cambio se perdía. Con sesión guardada, ese pedido no sale: se rechaza como falta de red.
describe('R8: nada sale como anónimo habiendo sesión guardada', () => {
  const URL_BASE = 'http://127.0.0.1:54321';
  const comoAnonimo = { Authorization: 'Bearer clave-publica-de-mentira', apikey: 'clave-publica-de-mentira' };
  const conToken = { Authorization: 'Bearer token-de-mentira', apikey: 'clave-publica-de-mentira' };
  let pedidos;
  const fetchDelCliente = async (enLocal) => {
    await cargar(enLocal);
    pedidos = [];
    vi.stubGlobal('fetch', vi.fn(async (url) => { pedidos.push(String(url)); return new Response('[]'); }));
    return creados.find(o => o.auth.storageKey === 'radar-sesion').global.fetch;
  };

  test('un guardado a la Data API con la clave publicable y sesión guardada no sale y es falta de red', async () => {
    const f = await fetchDelCliente({ 'radar-sesion': '{"access_token":"vencido"}' });
    const e = await f(`${URL_BASE}/rest/v1/propuestas?id=eq.1`, { method: 'PATCH', headers: new Headers(comoAnonimo) })
      .then(() => 'salió', x => x);
    expect(e).not.toBe('salió');
    expect(pedidos).toEqual([]);
    expect(esFallaDeRed(e)).toBe(true);
    expect(e.message).toBe(MSJ_SESION_SIN_RENOVAR);
  });

  test('Storage tampoco sale como anónimo con sesión guardada (también en la sesión de la pestaña)', async () => {
    const f = await fetchDelCliente({ radar_mantener_sesion: '0' });
    pestana.setItem('radar-sesion', '{"access_token":"vencido"}');
    const e = await f(`${URL_BASE}/storage/v1/object/fotos/personas/p1.webp`, { method: 'POST', body: 'x',
      headers: comoAnonimo }).then(() => 'salió', x => x);
    expect(esFallaDeRed(e)).toBe(true);
    expect(pedidos).toEqual([]);
  });

  test('con el token de la sesión, sin sesión guardada, o a la actividad y los errores, el pedido sale', async () => {
    let f = await fetchDelCliente({ 'radar-sesion': '{"access_token":"vigente"}' });
    await f(`${URL_BASE}/rest/v1/propuestas?id=eq.1`, { method: 'PATCH', headers: new Headers(conToken) });
    await f(`${URL_BASE}/rest/v1/actividad`, { method: 'POST', body: '[]', headers: new Headers(comoAnonimo) });
    await f(`${URL_BASE}/rest/v1/errores_cliente`, { method: 'POST', body: '[]', headers: new Headers(comoAnonimo) });
    await f(`${URL_BASE}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: new Headers(comoAnonimo) });
    expect(pedidos).toHaveLength(4);
    f = await fetchDelCliente({});
    await f(`${URL_BASE}/rest/v1/miembros?select=email`, { method: 'GET', headers: new Headers(comoAnonimo) });
    expect(pedidos).toHaveLength(1);
  });
});

// S106 (R10): el tope de 20/60 s se soltaba al llegar las cabeceras: un cuerpo que se cortaba a medias quedaba
// esperando para siempre (una relectura en vivo, un guardado). Ahora el reloj sigue hasta leer el cuerpo entero.
describe('R10: el tope cubre también el cuerpo', () => {
  const URL_BASE = 'http://127.0.0.1:54321';
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const fetchDelCliente = async () => {
    await cargar();
    return creados.find(o => o.auth.storageKey === 'radar-sesion').global.fetch;
  };

  test('un cuerpo que nunca termina se corta a los 20 s con un AbortError', async () => {
    const f = await fetchDelCliente();
    // como fetch: las cabeceras llegan, el cuerpo manda un trozo y se queda; abortar la señal corta el cuerpo
    vi.stubGlobal('fetch', vi.fn(async (_url, op) => new Response(new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode('[{"id":1},'));
        op.signal.addEventListener('abort', () => c.error(new DOMException('This operation was aborted', 'AbortError')));
      },
    }))));
    const r = await f(`${URL_BASE}/rest/v1/campana_creadores?select=campana_id`, { method: 'GET' });
    let estado = 'colgado';
    r.text().then(() => { estado = 'ok'; }, e => { estado = e?.name || 'error'; });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(estado).toBe('colgado');
    await vi.advanceTimersByTimeAsync(1);
    expect(estado).toBe('AbortError');
    expect(vi.getTimerCount()).toBe(0);
  });

  test('un cuerpo que llega entero suelta el reloj al terminar', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[{"id":1}]', { status: 200, headers: { 'content-range': '0-0/1' } })));
    const r = await f(`${URL_BASE}/rest/v1/miembros?select=email`, { method: 'GET' });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-range')).toBe('0-0/1');
    expect(await r.json()).toEqual([{ id: 1 }]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('una respuesta sin cuerpo (204) suelta el reloj al llegar', async () => {
    const f = await fetchDelCliente();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
    const r = await f(`${URL_BASE}/rest/v1/propuestas?id=eq.1`, { method: 'PATCH', body: '{}' });
    expect(r.status).toBe(204);
    expect(vi.getTimerCount()).toBe(0);
  });
});
