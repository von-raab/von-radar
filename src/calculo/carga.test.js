// S75 · Qué mensaje ve la persona cuando la carga de los datos falla.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { errorDeCarga, errorDeAcceso, limitarTiempo, TOPE_ACCESO_MS, MSJ_ACCESO, MSJ_SIN_RESPUESTA, faltaLaTabla, desdesDePaginas, claveDeOrden, juntarPaginas,
  pideSonda, trasSonda } from './carga.js';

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

// S106 (R2): Safari rechaza fetch con "TypeError: Load failed" (postgrest-js lo entrega con status 0 y sin código).
// La regex de antes (/fetch|network|abort/) no lo reconocía y la carga decía "La base respondió con un error".
describe('R2: Safari sin red', () => {
  const safari = { message: 'TypeError: Load failed', details: '', hint: '', code: '', status: 0 };
  test('"TypeError: Load failed" con el aparato en línea es la base sin responder, no un error de la base', () => {
    expect(errorDeCarga({ porTiempo: false, enLinea: true, error: safari }))
      .toEqual({ tipo: 'sin-respuesta', mensaje: MSJ_SIN_RESPUESTA });
    expect(errorDeAcceso({ porTiempo: false, enLinea: true, error: safari }).tipo).toBe('sin-respuesta');
    expect(errorDeCarga({ porTiempo: false, enLinea: true, error: new TypeError('Load failed') }).tipo)
      .toBe('sin-respuesta');
  });
  test('sin red en el aparato: falta de red', () => {
    expect(errorDeCarga({ porTiempo: false, enLinea: false, error: safari }).tipo).toBe('red');
  });
});

// S106 (R1): con la base en pausa, auth-js reintenta la renovación unos 25 s y el arranque decía "La base tardó más de
// 15 segundos". Ante 'tiempo' o 'red' con el aparato en línea, una sonda de 5 s a /auth/v1/health decide: si tampoco
// responde (o responde 540), se dice que puede estar en pausa.
describe('R1: la sonda de la base', () => {
  test('se sondea solo ante tiempo o red, con el aparato en línea', () => {
    expect(pideSonda('tiempo', true)).toBe(true);
    expect(pideSonda('red', true)).toBe(true);
    expect(pideSonda('tiempo', false)).toBe(false);
    expect(pideSonda('sin-respuesta', true)).toBe(false);
    expect(pideSonda('base', true)).toBe(false);
  });
  test('si la sonda tampoco llega: puede que la base esté en pausa', () => {
    const tarde = errorDeAcceso({ porTiempo: true, enLinea: true, error: new Error('tope') });
    expect(trasSonda(tarde, 'sin-respuesta')).toEqual({ tipo: 'sin-respuesta', mensaje: MSJ_SIN_RESPUESTA });
    expect(MSJ_SIN_RESPUESTA).toContain('puede que la base esté en pausa');
  });
  test('si la sonda llega, el error queda como estaba', () => {
    const tarde = errorDeCarga({ porTiempo: true, enLinea: true, error: new Error('tope') });
    expect(trasSonda(tarde, 'responde')).toBe(tarde);
  });
});

// Auditoría de fiabilidad (fiabilidad-4): con Supabase en pausa o con 5xx, revisar el acceso al entrar decía "Revisa tu
// conexión" aunque el aparato tuviera red, y el mensaje de base en pausa de S75 no se veía nunca (la membresía es lo
// primero que se le pide a la base). Ahora el arranque pasa por errorDeAcceso: lo mismo que la carga, salvo el error
// propio de la base (un permiso), que sigue siendo "No pudimos revisar tu acceso".
describe('errorDeAcceso', () => {
  const enLinea = true;
  test('con red y la base en pausa (503) o sin contestar: el Radar no está respondiendo', () => {
    expect(errorDeAcceso({ porTiempo: false, enLinea, error: { message: 'Service Unavailable', status: 503 } }))
      .toEqual({ tipo: 'sin-respuesta', mensaje: MSJ_SIN_RESPUESTA });
    expect(errorDeAcceso({ porTiempo: false, enLinea, error: new TypeError('Failed to fetch') }).mensaje).toBe(MSJ_SIN_RESPUESTA);
    // Auth con 502/503/504 (auth-js lo lanza como AuthRetryableFetchError)
    expect(errorDeAcceso({ porTiempo: false, enLinea, error: { name: 'AuthRetryableFetchError', message: '', status: 503 } }).mensaje)
      .toBe(MSJ_SIN_RESPUESTA);
    // un pedido cortado por el tope del cliente (AbortError)
    expect(errorDeAcceso({ porTiempo: false, enLinea, error: { message: 'AbortError: This operation was aborted' } }).mensaje)
      .toBe(MSJ_SIN_RESPUESTA);
  });

  test('sin red en el aparato: revisa tu conexión', () => {
    const r = errorDeAcceso({ porTiempo: false, enLinea: false, error: { message: 'x', status: 503 } });
    expect(r.tipo).toBe('red');
    expect(r.mensaje).toContain('Revisa tu conexión');
  });

  test('pasó el tope del arranque: la base tardó', () => {
    expect(errorDeAcceso({ porTiempo: true, enLinea, error: new Error('tope') }))
      .toEqual({ tipo: 'tiempo', mensaje: `La base tardó más de ${TOPE_ACCESO_MS / 1000} segundos en responder.` });
  });

  test('la base contestó con un error propio (un permiso): no pudimos revisar tu acceso, sin culpar a la red', () => {
    const r = errorDeAcceso({ porTiempo: false, enLinea, error: { message: 'permission denied for table miembros', status: 403 } });
    expect(r).toEqual({ tipo: 'base', mensaje: MSJ_ACCESO });
    expect(MSJ_ACCESO).toMatch(/^No pudimos revisar tu acceso\./);
    expect(MSJ_ACCESO).not.toContain('conexión');
  });
});

describe('limitarTiempo', () => {
  afterEach(() => { vi.useRealTimers(); });

  test('si la promesa no termina a tiempo, rechaza con TopeDeTiempo (sin cancelar nada)', async () => {
    vi.useFakeTimers();
    let r = 'esperando';
    limitarTiempo(new Promise(() => {}), 15_000).catch(e => { r = e.name; });
    await vi.advanceTimersByTimeAsync(14_999);
    expect(r).toBe('esperando');
    await vi.advanceTimersByTimeAsync(1);
    expect(r).toBe('TopeDeTiempo');
  });

  test('lo que termina a tiempo pasa tal cual, y el temporizador se limpia', async () => {
    vi.useFakeTimers();
    await expect(limitarTiempo(Promise.resolve(7), 15_000)).resolves.toBe(7);
    const e = Object.assign(new Error('x'), { status: 503 });
    await expect(limitarTiempo(Promise.reject(e), 15_000)).rejects.toBe(e);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('el tope del arranque es de 15 s, como la carga', () => {
    expect(TOPE_ACCESO_MS).toBe(15_000);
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

// Rendimiento (2026-11-16): con el total de la primera página (count=exact), las demás se piden en paralelo. Cada una
// empieza en la última fila de la anterior (una fila de solape) para poder revisar que calcen, y la última pedida
// debería venir incompleta: si viene llena, entraron filas después del conteo y hay que seguir.
describe('desdesDePaginas', () => {
  test('una tabla que cabe en la primera página no pide más (tampoco con justo 1.000 filas: ya vinieron todas)', () => {
    expect(desdesDePaginas(0, 1000)).toEqual([]);
    expect(desdesDePaginas(999, 1000)).toEqual([]);
    expect(desdesDePaginas(1000, 1000)).toEqual([]);
  });

  test('6.504 filas: seis páginas más, cada una desde la última fila de la anterior', () => {
    expect(desdesDePaginas(6504, 1000)).toEqual([999, 1998, 2997, 3996, 4995, 5994]);
  });

  test('la última página pedida queda incompleta aunque el total calce justo con las páginas', () => {
    expect(desdesDePaginas(1001, 1000)).toEqual([999]);          // 999–1000: 2 filas
    expect(desdesDePaginas(1998, 1000)).toEqual([999]);          // 999–1997: 999 filas
    expect(desdesDePaginas(1999, 1000)).toEqual([999, 1998]);    // 999–1998 llena; 1998: 1 fila
  });

  test('con páginas chicas, la misma regla', () => {
    expect(desdesDePaginas(10, 4)).toEqual([3, 6, 9]);   // 0–3, 3–6, 6–9, 9: la última con 1 fila
  });
});

describe('claveDeOrden', () => {
  test('la clave de una fila son sus columnas de orden: dos filas de la misma campaña con otro creador no son la misma', () => {
    const clave = claveDeOrden('campana_id,persona_id');
    expect(clave({ campana_id: 'c1', persona_id: 'p1', piezas: 2 })).toBe(clave({ campana_id: 'c1', persona_id: 'p1', piezas: 5 }));
    expect(clave({ campana_id: 'c1', persona_id: 'p1' })).not.toBe(clave({ campana_id: 'c1', persona_id: 'p2' }));
    expect(clave({ campana_id: 'c1', persona_id: 'p2' })).not.toBe(clave({ campana_id: 'c2', persona_id: 'p1' }));
  });

  test('con una sola columna, su valor', () => {
    const clave = claveDeOrden('id');
    expect(clave({ id: 7 })).toBe(clave({ id: 7, extra: {} }));
    expect(clave({ id: 7 })).not.toBe(clave({ id: 8 }));
  });
});

describe('juntarPaginas', () => {
  const f = id => ({ id });
  const clave = claveDeOrden('id');
  const ids = r => r.filas.map(x => x.id);

  test('páginas que calzan: junta en orden, sin repetir la fila de solape, y la incompleta cierra la tabla', () => {
    const r = juntarPaginas([[f('a'), f('b'), f('c'), f('d')], [f('d'), f('e'), f('f'), f('g')], [f('g'), f('h')]], clave, 4);
    expect(r.estado).toBe('completa');
    expect(ids(r)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  });

  test('una página que trae solo la fila de solape: la tabla terminó justo ahí', () => {
    const r = juntarPaginas([[f('a'), f('b'), f('c'), f('d')], [f('d')]], clave, 4);
    expect(r.estado).toBe('completa');
    expect(ids(r)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('tabla vacía o de una página incompleta', () => {
    expect(juntarPaginas([[]], clave, 4)).toEqual({ estado: 'completa', filas: [] });
    expect(ids(juntarPaginas([[f('a'), f('b')]], clave, 4))).toEqual(['a', 'b']);
  });

  test('todas llenas: entraron filas después del conteo y falta pedir la siguiente', () => {
    const r = juntarPaginas([[f('a'), f('b'), f('c'), f('d')], [f('d'), f('e'), f('f'), f('g')]], clave, 4);
    expect(r.estado).toBe('sigue');
    expect(ids(r)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  });

  test('salieron filas antes del corte: la siguiente página empieza más adelante y una fila no llegaría nunca', () => {
    // se leyó a–d; después se borraron b y c: la segunda página (desde la posición 3) trae f, g, h y la e se pierde
    const r = juntarPaginas([[f('a'), f('b'), f('c'), f('d')], [f('f'), f('g'), f('h')]], clave, 4);
    expect(r.estado).toBe('descalce');
  });

  test('entró una fila antes del corte: la siguiente empieza una antes (se repetiría), tampoco calza', () => {
    const r = juntarPaginas([[f('a'), f('b'), f('c'), f('d')], [f('c'), f('d'), f('e'), f('f')], [f('f')]], clave, 4);
    expect(r.estado).toBe('descalce');
    // igual sale sin filas repetidas, en el orden en que llegaron (por si ya no quedan intentos)
    expect(ids(r)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  test('una página vacía después de una llena tampoco calza (la tabla se achicó mientras tanto)', () => {
    expect(juntarPaginas([[f('a'), f('b'), f('c'), f('d')], []], clave, 4).estado).toBe('descalce');
  });

  test('una página con filas después de la que cerró la tabla tampoco calza', () => {
    expect(juntarPaginas([[f('a'), f('b')], [f('c')]], clave, 4).estado).toBe('descalce');
  });
});
