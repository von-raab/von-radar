// El indicador de guardado (S19): "Guardando…", "Guardado", "Sin conexión" o el error, siempre a la vista.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { crearIndicador, conPausa } from './guardado.js';

const pantalla = () => {
  const visto = [];
  return { visto, pintar: (estado, texto) => visto.push([estado, texto]), ultimo: () => visto[visto.length - 1] };
};
const falla = (mensaje, tipo) => Object.assign(new Error(mensaje), { tipo });

describe('crearIndicador', () => {
  test('mientras guarda dice "Guardando…" y al terminar "Guardado"', async () => {
    const p = pantalla();
    const ind = crearIndicador(p);
    let listo;
    const r = ind.seguir(new Promise(res => { listo = res; }), 'la propuesta');
    expect(p.ultimo()).toEqual(['guardando', 'Guardando…']);
    listo(42);
    expect(await r).toEqual({ ok: true, valor: 42 });
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('con dos guardados en curso sigue en "Guardando…" hasta que terminan los dos', async () => {
    const p = pantalla();
    const ind = crearIndicador(p);
    let a, b;
    const ra = ind.seguir(new Promise(res => { a = res; }), 'x');
    const rb = ind.seguir(new Promise(res => { b = res; }), 'y');
    a(); await ra;
    expect(p.ultimo()[0]).toBe('guardando');
    b(); await rb;
    expect(p.ultimo()[0]).toBe('guardado');
  });

  test('un error se ve con qué no se guardó, y no se lanza: lo recibe quien guardó', async () => {
    const p = pantalla();
    const ind = crearIndicador(p);
    const r = await ind.seguir(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la campaña');
    expect(r.ok).toBe(false);
    expect(r.error.message).toBe('La base no aceptó el cambio.');
    expect(p.ultimo()).toEqual(['error', 'No se guardó la campaña: La base no aceptó el cambio.']);
  });

  test('S66: el error genérico dice qué no se guardó, qué hacer y el código', async () => {
    const p = pantalla();
    const ind = crearIndicador(p);
    const e = Object.assign(falla('Vuelve a intentar; si sigue pasando, avísale a un admin (código 23514).', 'base'), { generico: true });
    await ind.seguir(Promise.reject(e), 'la propuesta');
    expect(p.ultimo()).toEqual(['error',
      'No se guardó la propuesta. Vuelve a intentar; si sigue pasando, avísale a un admin (código 23514).']);
  });

  test('sin red dice "Sin conexión"', async () => {
    const p = pantalla();
    const ind = crearIndicador(p);
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la edición');
    expect(p.ultimo()).toEqual(['sin-conexion', 'Sin conexión: no se guardó la edición']);
  });

  test('el error queda a la vista aunque después se guarde otra cosa bien', async () => {
    const p = pantalla();
    const ind = crearIndicador(p);
    await ind.seguir(Promise.reject(falla('x', 'base')), 'la propuesta');
    await ind.seguir(Promise.resolve(), 'otra cosa');
    expect(p.ultimo()[0]).toBe('error');
    ind.olvidarError();
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('"Sin conexión: no se guardó…" se borra cuando el siguiente guardado sale bien (S63, H-bug 11)', async () => {
    const p = pantalla();
    const ind = crearIndicador(p);
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta');
    expect(p.ultimo()[0]).toBe('sin-conexion');
    await ind.seguir(Promise.resolve(), 'la propuesta');
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('"Sin conexión" no se borra mientras otro guardado sigue en curso', async () => {
    const p = pantalla();
    const ind = crearIndicador(p);
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta');
    let otro;
    const ro = ind.seguir(new Promise(res => { otro = res; }), 'la campaña');
    await ind.seguir(Promise.resolve(), 'la edición');
    expect(p.ultimo()[0]).toBe('guardando');
    otro(); await ro;
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('fallas() cuenta los guardados que fallaron y da el último error (el motivo de "No se pudo deshacer")', async () => {
    const ind = crearIndicador(pantalla());
    expect(ind.fallas()).toEqual({ n: 0, error: null });
    await ind.seguir(Promise.resolve(1), 'x');
    expect(ind.fallas().n).toBe(0);
    const e = falla('Alguien más editó esta propuesta.', 'conflicto');
    await ind.seguir(Promise.reject(e), 'la propuesta');
    expect(ind.fallas()).toEqual({ n: 1, error: e });
    await ind.seguir(Promise.reject(falla('sin red', 'red')), 'la cifra');
    expect(ind.fallas().n).toBe(2);
    expect(ind.fallas().error.tipo).toBe('red');
  });

  test('pendientes() espera a todo lo que está guardándose', async () => {
    const ind = crearIndicador(pantalla());
    let fin = false;
    ind.seguir(new Promise(res => setTimeout(() => { fin = true; res(); }, 5)), 'x');
    await ind.pendientes();
    expect(fin).toBe(true);
  });
});

describe('conPausa', () => {
  afterEach(() => { vi.useRealTimers(); });

  test('corre una sola vez, 1 s después del último cambio, con los últimos argumentos', () => {
    vi.useFakeTimers();
    const f = vi.fn();
    const g = conPausa(f, 1000);
    g.programar(1); vi.advanceTimersByTime(600);
    g.programar(2); vi.advanceTimersByTime(999);
    expect(f).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith(2);
  });

  test('ya() corre lo programado al tiro, y cancelar() lo descarta', () => {
    vi.useFakeTimers();
    const f = vi.fn();
    const g = conPausa(f, 1000);
    g.programar('a'); g.ya();
    expect(f).toHaveBeenCalledWith('a');
    g.programar('b'); g.cancelar(); vi.advanceTimersByTime(2000);
    expect(f).toHaveBeenCalledTimes(1);
    expect(g.ya()).toBeUndefined();
  });
});
