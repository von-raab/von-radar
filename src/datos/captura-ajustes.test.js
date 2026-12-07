// S102: lo que Ajustes → Captura automática y la campaña leen y guardan (datos/captura.js). Sin red: supabase-js es de
// mentira y anota cada pedido. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => ({ pedidos: [], respuestas: [], invocar: [], funcion: [] }));
vi.mock('./cliente.js', () => {
  /** Una consulta que anota sus pasos y, al esperarla, responde con la siguiente respuesta de la fila. */
  const consulta = (q) => {
    const p = new Proxy(q, { get: (t, k) => (k === 'then'
      ? (ok, mal) => { const r = red.respuestas.shift(); return (r instanceof Error ? Promise.reject(r) : Promise.resolve(r ?? { data: null, error: null })).then(ok, mal); }
      : (...a) => { t.pasos.push([k, ...a]); return p; }) });
    return p;
  };
  return { supabase: {
    from: tabla => { const q = { tabla, pasos: [] }; red.pedidos.push(q); return consulta(q); },
    rpc: (nombre, args) => { const q = { rpc: nombre, args, pasos: [] }; red.pedidos.push(q); return consulta(q); },
    functions: { invoke: async (nombre, o) => {
      red.invocar.push([nombre, o.body]);
      const r = red.funcion.shift();
      if (r instanceof Error) throw r;
      return r;
    } },
  } };
});
vi.mock('./memoria.js', () => ({ anotarFilas: () => {} }));

import { leerConfigCaptura, guardarCapturaConfig, leerCorridas, probarConexion, gastoCampana } from './captura.js';

const paso = (q, m) => q.pasos.find(p => p[0] === m);
const errorHttp = (status, cuerpo) => ({ data: null, error: { name: 'FunctionsHttpError', context: new Response(JSON.stringify(cuerpo), { status }) } });

beforeEach(() => {
  red.pedidos.length = 0; red.respuestas.length = 0; red.invocar.length = 0; red.funcion.length = 0;
  vi.stubGlobal('navigator', { onLine: true });
  return () => vi.unstubAllGlobals();
});

describe('leerConfigCaptura', () => {
  it('pide estado_captura() (la RLS decide; sin secretos)', async () => {
    red.respuestas.push({ data: { encendida: false, version: 3, topes: { mes: 20 } }, error: null });
    expect(await leerConfigCaptura()).toEqual({ encendida: false, version: 3, topes: { mes: 20 } });
    expect(red.pedidos[0].rpc).toBe('estado_captura');
  });
});

describe('guardarCapturaConfig', () => {
  it('guarda solo lo que cambió, con la versión leída, y devuelve la nueva', async () => {
    red.respuestas.push({ data: [{ version: 4 }], error: null });
    expect(await guardarCapturaConfig({ encendida: true }, 3)).toEqual({ version: 4 });
    const q = red.pedidos[0];
    expect(q.tabla).toBe('captura_config');
    expect(paso(q, 'update')).toEqual(['update', { encendida: true }]);
    expect(q.pasos.filter(p => p[0] === 'eq')).toEqual([['eq', 'id', true], ['eq', 'version', 3]]);
  });
  it('0 filas y otra versión en la base: alguien más guardó (conflicto)', async () => {
    red.respuestas.push({ data: [], error: null }, { data: { version: 5 }, error: null });
    const e = await guardarCapturaConfig({ tope_mes_usd: 30 }, 3).catch(x => x);
    expect(e.tipo).toBe('conflicto');
    expect(e.message).toBe('Alguien más cambió la captura automática. Recarga Ajustes para ver lo último.');
  });
  it('0 filas y la misma versión con el código exigido: entrar con el código', async () => {
    red.respuestas.push({ data: [], error: null }, { data: { version: 3 }, error: null },
      { data: { exigir_codigo_admins: true }, error: null });
    const e = await guardarCapturaConfig({ tope_mes_usd: 30 }, 3).catch(x => x);
    expect(e.tipo).toBe('permiso');
    expect(e.message).toMatch(/^Para cambiar la configuración tienes que entrar con tu código de verificación/);
  });
  it('0 filas y la misma versión sin el código exigido: solo un admin', async () => {
    red.respuestas.push({ data: [], error: null }, { data: { version: 3 }, error: null },
      { data: { exigir_codigo_admins: false }, error: null });
    const e = await guardarCapturaConfig({ tope_mes_usd: 30 }, 3).catch(x => x);
    expect(e.tipo).toBe('permiso');
    expect(e.message).toBe('Solo un admin puede cambiar la captura automática.');
  });
  it('sin red: el error de red (la barra ofrece reintentar)', async () => {
    red.respuestas.push(new TypeError('Failed to fetch'));
    const e = await guardarCapturaConfig({ encendida: true }, 3).catch(x => x);
    expect(e.tipo).toBe('red');
  });
  it('un check de la base (23514): el error genérico con su código', async () => {
    red.respuestas.push({ data: null, error: { code: '23514', message: 'violates check constraint' } });
    const e = await guardarCapturaConfig({ tope_mes_usd: 900 }, 3).catch(x => x);
    expect(e.message).toBe('Vuelve a intentar; si sigue pasando, avísale a un admin (código 23514).');
  });
});

describe('leerCorridas', () => {
  it('las últimas 20, las más nuevas primero, sin el detalle', async () => {
    red.respuestas.push({ data: [{ id: 9 }], error: null });
    expect(await leerCorridas()).toEqual([{ id: 9 }]);
    const q = red.pedidos[0];
    expect(q.tabla).toBe('capturas');
    expect(paso(q, 'select')[1]).not.toMatch(/detalle|error/);
    expect(paso(q, 'order')).toEqual(['order', 'creada', { ascending: false }]);
    expect(paso(q, 'limit')).toEqual(['limit', 20]);
  });
});

describe('probarConexion', () => {
  it('pide `probar` a la función: el plan y los límites', async () => {
    red.funcion.push({ data: { ok: true, plan: 'STARTER', limites: { maxMensualUsd: 25, usadoMesUsd: 3 } }, error: null });
    expect(await probarConexion()).toEqual({ ok: true, plan: 'STARTER', limites: { maxMensualUsd: 25, usadoMesUsd: 3 } });
    expect(red.invocar).toEqual([['captura', { accion: 'probar' }]]);
  });
  it('un "no" con motivo (403, 502) vuelve como {ok: false, motivo}; sin red, sin motivo; nunca lanza', async () => {
    red.funcion.push(errorHttp(502, { ok: false, motivo: 'apify_fallo' }));
    expect(await probarConexion()).toEqual({ ok: false, motivo: 'apify_fallo' });
    red.funcion.push(errorHttp(403, { ok: false, motivo: 'no_autorizado' }));
    expect(await probarConexion()).toEqual({ ok: false, motivo: 'no_autorizado' });
    red.funcion.push(new TypeError('Failed to fetch'));
    expect(await probarConexion()).toEqual({ ok: false });
  });
});

describe('gastoCampana', () => {
  it('pide gasto_campana(campaña) y da un número', async () => {
    red.respuestas.push({ data: '1.2', error: null });
    expect(await gastoCampana('c1')).toBe(1.2);
    expect(red.pedidos[0]).toMatchObject({ rpc: 'gasto_campana', args: { p_campana: 'c1' } });
  });
});
