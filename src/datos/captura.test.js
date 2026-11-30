// S99: la captura automática desde el Radar. Sin red: supabase-js es de mentira. Si la función `captura` no existe, no
// responde o dice `configurado: false`, el Radar la da por no configurada, sin avisar un error.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => ({ invocar: [], respuestas: [], canales: [], quitados: [], consultas: [] }));
vi.mock('./cliente.js', () => ({
  supabase: {
    functions: {
      invoke: async (nombre, o) => {
        red.invocar.push([nombre, o.body]);
        const r = red.respuestas.shift();
        if (r instanceof Error) throw r;
        return r ?? { data: null, error: null };
      },
    },
    from: tabla => {
      const q = { tabla, pasos: [] };
      red.consultas.push(q);
      const p = new Proxy(q, { get: (t, k) => (k === 'then'
        ? (ok, mal) => Promise.resolve({ data: [{ id: 1, estado: 'terminada' }], error: null }).then(ok, mal)
        : (...a) => { t.pasos.push([k, a]); return p; }) });
      return p;
    },
    channel: nombre => {
      const c = { nombre, on: [], subscribe() { return c; } };
      c.on = (...a) => { (c.ons ||= []).push(a); return c; };
      red.canales.push(c);
      return c;
    },
    removeChannel: async c => { red.quitados.push(c); },
  },
}));

import { estadoCaptura, estadoCapturaGuardado, actualizarCifras, leerCapturas, escucharCapturas, olvidarEstadoCaptura,
  capturasEnCurso } from './captura.js';

/** Un error de supabase.functions.invoke con su respuesta (como FunctionsHttpError). */
const errorHttp = (status, cuerpo) => ({ data: null, error: { name: 'FunctionsHttpError', context: new Response(JSON.stringify(cuerpo), { status }) } });

beforeEach(() => {
  red.invocar.length = 0; red.respuestas.length = 0; red.canales.length = 0; red.quitados.length = 0; red.consultas.length = 0;
  olvidarEstadoCaptura();
});

describe('estadoCaptura', () => {
  it('pide `estado` a la función y lo guarda', async () => {
    red.respuestas.push({ data: { configurado: true, encendida: true, tipos: { posts: true }, enfriar_horas: 6 }, error: null });
    expect(await estadoCaptura()).toMatchObject({ configurado: true, encendida: true });
    expect(red.invocar).toEqual([['captura', { accion: 'estado' }]]);
    expect(estadoCapturaGuardado()).toMatchObject({ configurado: true });
  });
  it('no vuelve a preguntar mientras lo guardado esté fresco (salvo que se pida)', async () => {
    red.respuestas.push({ data: { configurado: false }, error: null });
    await estadoCaptura();
    await estadoCaptura();
    expect(red.invocar).toHaveLength(1);
    red.respuestas.push({ data: { configurado: false }, error: null });
    await estadoCaptura({ forzar: true });
    expect(red.invocar).toHaveLength(2);
  });
  it('si la función no existe (404), no responde o falla: no configurado, sin lanzar', async () => {
    red.respuestas.push(errorHttp(404, { error: 'not found' }));
    expect(await estadoCaptura({ forzar: true })).toEqual({ configurado: false });
    red.respuestas.push(new TypeError('Failed to fetch'));
    expect(await estadoCaptura({ forzar: true })).toEqual({ configurado: false });
    red.respuestas.push({ data: 'no es json', error: null });
    expect(await estadoCaptura({ forzar: true })).toEqual({ configurado: false });
  });
  it('antes de preguntar, lo guardado es "no configurado"', () => {
    expect(estadoCapturaGuardado()).toEqual({ configurado: false });
  });
});

describe('actualizarCifras', () => {
  it('pide `actualizar` con la campaña y devuelve lo que dijo la función', async () => {
    red.respuestas.push({ data: { ok: true, capturas: [4, 5], piezas: 3, sin_resolver: 0 }, error: null });
    expect(await actualizarCifras('c1')).toEqual({ ok: true, capturas: [4, 5], piezas: 3, sin_resolver: 0 });
    expect(red.invocar).toEqual([['captura', { accion: 'actualizar', campana_id: 'c1' }]]);
  });
  it('un "no" con motivo (también en 403 o 502) vuelve como {ok: false, motivo}', async () => {
    red.respuestas.push({ data: { ok: false, motivo: 'muy_seguido', vuelve: '2026-11-17T19:40:00.000Z' }, error: null });
    expect(await actualizarCifras('c1')).toEqual({ ok: false, motivo: 'muy_seguido', vuelve: '2026-11-17T19:40:00.000Z' });
    red.respuestas.push(errorHttp(502, { ok: false, motivo: 'apify_fallo' }));
    expect(await actualizarCifras('c1')).toEqual({ ok: false, motivo: 'apify_fallo' });
    red.respuestas.push(errorHttp(403, { ok: false, motivo: 'no_autorizado' }));
    expect(await actualizarCifras('c1')).toEqual({ ok: false, motivo: 'no_autorizado' });
  });
  it('sin red lanza un ErrorGuardado de red (la barra ofrece reintentar); otro error, uno de la base', async () => {
    red.respuestas.push(new TypeError('Failed to fetch'));
    await expect(actualizarCifras('c1')).rejects.toMatchObject({ name: 'ErrorGuardado', tipo: 'red' });
    red.respuestas.push(errorHttp(500, { ok: false }));
    await expect(actualizarCifras('c1')).rejects.toMatchObject({ name: 'ErrorGuardado', tipo: 'base' });
  });
});

describe('las corridas', () => {
  it('leerCapturas pide solo estado y costo de esas corridas', async () => {
    expect(await leerCapturas([4, 5])).toEqual([{ id: 1, estado: 'terminada' }]);
    const q = red.consultas[0];
    expect(q.tabla).toBe('capturas');
    expect(q.pasos).toContainEqual(['select', ['id, estado, costo_usd']]);
    expect(q.pasos).toContainEqual(['in', ['id', [4, 5]]]);
  });
  it('escucharCapturas se suscribe a los cambios de esas filas y devuelve cómo dejar de escuchar', async () => {
    const vistos = [];
    const parar = escucharCapturas([4, 5], f => vistos.push(f));
    const [c] = red.canales;
    const [evento, filtro, alLlegar] = c.ons[0];
    expect(evento).toBe('postgres_changes');
    expect(filtro).toEqual({ event: 'UPDATE', schema: 'public', table: 'capturas', filter: 'id=in.(4,5)' });
    alLlegar({ new: { id: 4, estado: 'terminada', costo_usd: 0.02 } });
    expect(vistos).toEqual([{ id: 4, estado: 'terminada', costo_usd: 0.02 }]);
    parar();
    alLlegar({ new: { id: 5, estado: 'terminada' } });
    expect(vistos).toHaveLength(1);
    expect(red.quitados).toEqual([c]);
  });
});

// S109 (R5): tras el corte de 60 s, el Radar no vuelve a pedir: mira si el pedido llegó (su fila ya existe en vuelo).
describe('capturasEnCurso', () => {
  it('las "Actualizar cifras" en vuelo de esa campaña: solo id, estado y costo', async () => {
    expect(await capturasEnCurso('c1')).toEqual([{ id: 1, estado: 'terminada' }]);
    const q = red.consultas[0];
    expect(q.tabla).toBe('capturas');
    expect(q.pasos).toContainEqual(['select', ['id, estado, costo_usd']]);
    expect(q.pasos).toContainEqual(['eq', ['campana_id', 'c1']]);
    expect(q.pasos).toContainEqual(['eq', ['motivo', 'manual']]);
    expect(q.pasos).toContainEqual(['in', ['estado', ['pendiente', 'corriendo']]]);
  });
});
