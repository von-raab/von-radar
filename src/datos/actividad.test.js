import { describe, it, expect, vi, afterEach } from 'vitest';
import { crearCola, engancharCola } from './actividad.js';

// Un "enviar" de prueba que anota cada lote, y que puede fallar a pedido.
const espia = () => {
  const lotes = [];
  let fallar = null;
  const enviar = async lote => {
    if (fallar) { const e = fallar; throw e; }
    lotes.push(lote.map(x => ({ ...x })));
  };
  return { lotes, enviar, falla: e => { fallar = e; } };
};

// Un documento mínimo: visibilityState y el evento visibilitychange.
const documento = () => {
  const d = new EventTarget();
  d.visibilityState = 'visible';
  d.ocultar = () => { d.visibilityState = 'hidden'; d.dispatchEvent(new Event('visibilitychange')); };
  d.mostrar = () => { d.visibilityState = 'visible'; d.dispatchEvent(new Event('visibilitychange')); };
  return d;
};

afterEach(() => { vi.useRealTimers(); });

describe('crearCola', () => {
  it('junta los eventos y los manda en un solo lote', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    c.registrar('ficha', { persona_id: 'ig:a' });
    c.registrar('busqueda');
    c.registrar('ficha', { persona_id: 'ig:b' });
    expect(s.lotes).toEqual([]);
    await c.vaciar();
    expect(s.lotes).toEqual([[
      { tipo: 'ficha', detalle: { persona_id: 'ig:a' } },
      { tipo: 'busqueda', detalle: {} },
      { tipo: 'ficha', detalle: { persona_id: 'ig:b' } },
    ]]);
    expect(c.pendientes()).toBe(0);
  });

  it('sin eventos no pide nada', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    await c.vaciar();
    expect(s.lotes).toEqual([]);
  });

  it('si el envío falla, los eventos vuelven a la cola y salen en el siguiente', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    c.registrar('duelo');
    s.falla(new Error('Failed to fetch'));
    expect(await c.vaciar()).toBe(false);
    expect(c.pendientes()).toBe(1);
    c.registrar('alta', { persona_id: 'man:x' });
    s.falla(null);
    expect(await c.vaciar()).toBe(true);
    expect(s.lotes).toEqual([[{ tipo: 'duelo', detalle: {} }, { tipo: 'alta', detalle: { persona_id: 'man:x' } }]]);
  });

  it('lo que la base rechaza por permiso no se reintenta', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    c.registrar('sesion');
    s.falla(Object.assign(new Error('rls'), { descartar: true }));
    await c.vaciar();
    expect(c.pendientes()).toBe(0);
  });

  it('dos vaciados seguidos no mandan el mismo evento dos veces', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    c.registrar('ficha');
    const a = c.vaciar();
    c.registrar('busqueda');
    const b = c.vaciar();
    await Promise.all([a, b]);
    expect(s.lotes.flat().map(x => x.tipo)).toEqual(['ficha', 'busqueda']);
  });

  it('el tiempo se junta y sale como un evento al llegar al tope o al vaciar con el tiempo', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar, tiempoMaxSeg: 90 });
    c.sumarTiempo(30); c.sumarTiempo(30);
    await c.vaciar();
    expect(s.lotes).toEqual([]);                 // 60 s todavía no llegan al tope
    c.sumarTiempo(30);
    await c.vaciar();
    expect(s.lotes).toEqual([[{ tipo: 'tiempo', detalle: { seg: 90 } }]]);
    c.sumarTiempo(30);
    await c.vaciar({ conTiempo: true });
    expect(s.lotes[1]).toEqual([{ tipo: 'tiempo', detalle: { seg: 30 } }]);
  });

  it('cuenta lo registrado en la sesión, aunque ya se haya mandado', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    c.registrar('busqueda'); c.registrar('busqueda'); c.registrar('ficha');
    await c.vaciar();
    expect(c.contados()).toEqual({ busqueda: 2, ficha: 1 });
  });

  it('lleva la cuenta del tiempo de la sesión, aunque ya se haya mandado', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar, tiempoMaxSeg: 60 });
    c.sumarTiempo(30); c.sumarTiempo(30); c.sumarTiempo(30);
    await c.vaciar({ conTiempo: true });
    expect(c.tiempo()).toBe(90);
  });

  it('no acepta textos en el detalle: solo ids, números y booleanos de las claves permitidas', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    c.registrar('ficha', { persona_id: 'ig:a', email: 'x@example.com', telefono: '+56900000000' });
    c.registrar('vista', { vista: 'busca' });
    await c.vaciar();
    expect(s.lotes[0]).toEqual([{ tipo: 'ficha', detalle: { persona_id: 'ig:a' } }, { tipo: 'vista', detalle: { vista: 'busca' } }]);
  });
});

describe('S83: el evento de un lote', () => {
  it('lleva qué acción fue y a cuántos (sin nombres ni ids de a uno)', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    c.registrar('lote', { accion: 'poner-etiqueta', n: 20, nombre: 'Gracioso' });
    c.registrar('lote', { accion: 'Algo Raro!', n: -1 });
    await c.vaciar();
    expect(s.lotes[0]).toEqual([{ tipo: 'lote', detalle: { accion: 'poner-etiqueta', n: 20 } }, { tipo: 'lote', detalle: {} }]);
  });
});

describe('engancharCola', () => {
  it('cada 30 s manda lo pendiente y suma el tiempo solo con la pestaña visible', async () => {
    vi.useFakeTimers();
    const s = espia();
    const c = crearCola({ enviar: s.enviar, tiempoMaxSeg: 60 });
    const d = documento();
    const soltar = engancharCola(c, { doc: d, cadaMs: 30000 });
    c.registrar('ficha');
    await vi.advanceTimersByTimeAsync(30000);
    expect(s.lotes).toEqual([[{ tipo: 'ficha', detalle: {} }]]);
    d.visibilityState = 'hidden';                 // de fondo: no corre el tiempo
    await vi.advanceTimersByTimeAsync(60000);
    d.visibilityState = 'visible';
    await vi.advanceTimersByTimeAsync(60000);
    expect(s.lotes.flat().filter(x => x.tipo === 'tiempo')).toEqual([{ tipo: 'tiempo', detalle: { seg: 60 } }]);
    soltar();
  });

  it('al ocultar la pestaña manda todo lo pendiente, con el tiempo acumulado', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    const d = documento();
    const soltar = engancharCola(c, { doc: d, cadaMs: 30000 });
    c.registrar('ficha'); c.registrar('ficha'); c.registrar('busqueda');
    c.sumarTiempo(12);
    d.ocultar();
    await vi.waitFor(() => expect(s.lotes).toHaveLength(1));
    expect(s.lotes[0].map(x => x.tipo)).toEqual(['ficha', 'ficha', 'busqueda', 'tiempo']);
    expect(c.pendientes()).toBe(0);
    soltar();
  });

  it('al volver a la pestaña no manda nada nuevo', async () => {
    const s = espia();
    const c = crearCola({ enviar: s.enviar });
    const d = documento();
    const soltar = engancharCola(c, { doc: d, cadaMs: 30000 });
    d.mostrar();
    await Promise.resolve();
    expect(s.lotes).toEqual([]);
    soltar();
  });
});
