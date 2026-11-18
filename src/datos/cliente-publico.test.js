// rpcPublica, la única puerta de las páginas públicas (/p/lista, /p/reporte, /p/formulario) a la base: un POST a
// PostgREST hecho con fetch, sin supabase-js (pesaba el 88 % del JS de /p/lista), y con tope de tiempo (con la base
// colgada, la página quedaba 45 s en «Abriendo el enlace…»). fetch es de mentira; la URL y la clave, inventadas.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const creados = vi.hoisted(() => []);
vi.mock('@supabase/supabase-js', () => ({ createClient: (url, clave, opciones) => { creados.push(opciones); return { opciones }; } }));

const URL_BASE = 'http://127.0.0.1:54321';
const CLAVE = 'clave-publica-de-mentira';

const respuesta = (status, cuerpo) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => cuerpo,
});

let fetchFalso;
const cargar = async ({ sinConfig = false } = {}) => {
  if (sinConfig) { vi.stubEnv('VITE_SUPABASE_URL', ''); vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', ''); }
  vi.resetModules();
  creados.length = 0;
  return import('./cliente-publico.js');
};

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', URL_BASE);
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', CLAVE);
  fetchFalso = vi.fn();
  vi.stubGlobal('fetch', fetchFalso);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('rpcPublica con fetch', () => {
  test('no crea ningún cliente de supabase-js: las páginas públicas no lo bajan', async () => {
    await cargar();
    expect(creados).toEqual([]);
  });

  test('hace POST a /rest/v1/rpc/<nombre> con la clave pública y devuelve el jsonb', async () => {
    fetchFalso.mockResolvedValue(respuesta(200, '{"estado":"abierta","personas":[1,2]}'));
    const { rpcPublica } = await cargar();
    await expect(rpcPublica('lista_publica', { p_token: 'tok' })).resolves.toEqual({ estado: 'abierta', personas: [1, 2] });
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe(`${URL_BASE}/rest/v1/rpc/lista_publica`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      apikey: CLAVE,
      Authorization: `Bearer ${CLAVE}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    expect(JSON.parse(init.body)).toEqual({ p_token: 'tok' });
    expect(init.signal).toBeDefined();
  });

  test('sin argumentos manda {}', async () => {
    fetchFalso.mockResolvedValue(respuesta(200, 'true'));
    const { rpcPublica } = await cargar();
    await expect(rpcPublica('enlace_publico_estado')).resolves.toBe(true);
    expect(fetchFalso.mock.calls[0][1].body).toBe('{}');
  });

  test('un cuerpo vacío (RPC que no devuelve nada) da null', async () => {
    fetchFalso.mockResolvedValue(respuesta(204, ''));
    const { rpcPublica } = await cargar();
    await expect(rpcPublica('confirmar_lista', { p_token: 'tok' })).resolves.toBeNull();
  });

  test('S77: un 400 con el código de la RPC lo trae en `codigo`', async () => {
    fetchFalso.mockResolvedValue(respuesta(400, '{"code":"P0001","message":"demasiadas_respuestas","details":null,"hint":null}'));
    const { rpcPublica } = await cargar();
    const error = await rpcPublica('responder_lista', { p_token: 'tok' }).catch(e => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('la base no respondió');
    expect(error.codigo).toBe('demasiadas_respuestas');
  });

  test('un error técnico de la base no pasa su mensaje: codigo null', async () => {
    fetchFalso.mockResolvedValue(respuesta(400, '{"code":"42883","message":"function public.x() does not exist"}'));
    const { rpcPublica } = await cargar();
    const error = await rpcPublica('lista_publica', {}).catch(e => e);
    expect(error.message).toBe('la base no respondió');
    expect(error.codigo).toBeNull();
  });

  test('un 502 con cuerpo HTML no rompe: «la base no respondió» con codigo null', async () => {
    fetchFalso.mockResolvedValue(respuesta(502, '<html><body>Bad Gateway</body></html>'));
    const { rpcPublica } = await cargar();
    const error = await rpcPublica('reporte_publico', { p_token: 'tok' }).catch(e => e);
    expect(error.message).toBe('la base no respondió');
    expect(error.codigo).toBeNull();
  });

  test('un fallo de red no deja pasar el mensaje técnico', async () => {
    fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'));
    const { rpcPublica } = await cargar();
    const error = await rpcPublica('formulario_publico', { p_token: 'tok' }).catch(e => e);
    expect(error.message).toBe('la base no respondió');
    expect(error.codigo).toBeNull();
  });

  test('una respuesta 200 que no es JSON cuenta como fallo, no como datos', async () => {
    fetchFalso.mockResolvedValue(respuesta(200, '<html>portal cautivo</html>'));
    const { rpcPublica } = await cargar();
    const error = await rpcPublica('lista_publica', { p_token: 'tok' }).catch(e => e);
    expect(error.message).toBe('la base no respondió');
    expect(error.codigo).toBeNull();
  });

  test('con la base colgada corta a los 15 s, aborta el pedido y no lo reintenta', async () => {
    vi.useFakeTimers();
    let senal;
    fetchFalso.mockImplementation((url, init) => {
      senal = init.signal;
      return new Promise((resolver, rechazar) => {
        init.signal.addEventListener('abort', () => rechazar(new DOMException('The operation was aborted.', 'AbortError')));
      });
    });
    const { rpcPublica } = await cargar();
    let resultado = 'pendiente';
    const promesa = rpcPublica('lista_publica', { p_token: 'tok' }).then(() => { resultado = 'ok'; }, e => { resultado = e; });
    await vi.advanceTimersByTimeAsync(14_900);
    expect(resultado).toBe('pendiente');
    await vi.advanceTimersByTimeAsync(200);
    await promesa;
    expect(resultado).toBeInstanceOf(Error);
    expect(resultado.message).toBe('la base no respondió');
    expect(resultado.codigo).toBeNull();
    expect(senal.aborted).toBe(true);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  test('una respuesta que llega a tiempo limpia el temporizador', async () => {
    vi.useFakeTimers();
    fetchFalso.mockResolvedValue(respuesta(200, '[]'));
    const { rpcPublica } = await cargar();
    await expect(rpcPublica('lista_publica', { p_token: 'tok' })).resolves.toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('sin la configuración del build lanza «sin configuración» y no llama a la red', async () => {
    const { rpcPublica } = await cargar({ sinConfig: true });
    await expect(rpcPublica('lista_publica', {})).rejects.toThrow('sin configuración');
    expect(fetchFalso).not.toHaveBeenCalled();
  });
});

describe('el cliente con Auth de crear-clave (cliente-auth-publico.js)', () => {
  test('sin guardar sesión, sin refrescarla, sin leer la URL y con su propia clave de almacenamiento', async () => {
    vi.resetModules();
    creados.length = 0;
    const { supabasePublico } = await import('./cliente-auth-publico.js');
    expect(supabasePublico).not.toBeNull();
    expect(creados).toEqual([{ auth: {
      storageKey: 'radar-publico', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
    } }]);
  });

  test('sin configuración es null', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.resetModules();
    const { supabasePublico } = await import('./cliente-auth-publico.js');
    expect(supabasePublico).toBeNull();
  });
});
