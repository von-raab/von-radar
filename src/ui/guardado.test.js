// El indicador de guardado (S19): "Guardando…", "Guardado", "Sin conexión" o el error, siempre a la vista.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearIndicador, conPausa, avisoAlCerrar, montarGuardado, guardando } from './guardado.js';

const pantalla = () => {
  const visto = [];
  return { visto, pintar: (estado, texto) => visto.push([estado, texto]), ultimo: () => visto[visto.length - 1] };
};
const armar = () => { const p = pantalla(); return { p, ind: crearIndicador(p) }; };   // un indicador y su pantalla
const falla = (mensaje, tipo) => Object.assign(new Error(mensaje), { tipo });

describe('crearIndicador', () => {
  test('mientras guarda dice "Guardando…" y al terminar "Guardado"', async () => {
    const { p, ind } = armar();
    let listo;
    const r = ind.seguir(new Promise(res => { listo = res; }), 'la propuesta');
    expect(p.ultimo()).toEqual(['guardando', 'Guardando…']);
    listo(42);
    expect(await r).toEqual({ ok: true, valor: 42 });
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('con dos guardados en curso sigue en "Guardando…" hasta que terminan los dos', async () => {
    const { p, ind } = armar();
    let a, b;
    const ra = ind.seguir(new Promise(res => { a = res; }), 'x');
    const rb = ind.seguir(new Promise(res => { b = res; }), 'y');
    a(); await ra;
    expect(p.ultimo()[0]).toBe('guardando');
    b(); await rb;
    expect(p.ultimo()[0]).toBe('guardado');
  });

  test('un error se ve con qué no se guardó, y no se lanza: lo recibe quien guardó', async () => {
    const { p, ind } = armar();
    const r = await ind.seguir(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la campaña');
    expect(r.ok).toBe(false);
    expect(r.error.message).toBe('La base no aceptó el cambio.');
    expect(p.ultimo()).toEqual(['error', 'No se guardó la campaña: La base no aceptó el cambio.']);
  });

  test('S66: el error genérico dice qué no se guardó, qué hacer y el código', async () => {
    const { p, ind } = armar();
    const e = Object.assign(falla('Vuelve a intentar; si sigue pasando, avísale a un admin (código 23514).', 'base'), { generico: true });
    await ind.seguir(Promise.reject(e), 'la propuesta');
    expect(p.ultimo()).toEqual(['error',
      'No se guardó la propuesta. Vuelve a intentar; si sigue pasando, avísale a un admin (código 23514).']);
  });

  test('sin red dice "Sin conexión", qué no se guardó y que hay que volver a intentarlo', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la edición');
    expect(p.ultimo()).toEqual(['sin-conexion', 'Sin conexión: no se guardó la edición. Vuelve a intentarlo']);
  });

  test('el error queda a la vista aunque después se guarde otra cosa bien', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(falla('x', 'base')), 'la propuesta');
    await ind.seguir(Promise.resolve(), 'otra cosa');
    expect(p.ultimo()[0]).toBe('error');
    ind.olvidarError();
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('"Sin conexión: no se guardó…" se borra cuando el siguiente guardado sale bien (S63, H-bug 11)', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta');
    expect(p.ultimo()[0]).toBe('sin-conexion');
    await ind.seguir(Promise.resolve(), 'la propuesta');
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('"Sin conexión" no se borra mientras otro guardado sigue en curso', async () => {
    const { p, ind } = armar();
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

// Auditoría de fiabilidad (2026-11-18): al volver la red, la barra decía "Guardado" aunque lo que falló no se guardó.
describe('al volver la red (evento online)', () => {
  test('un guardado que falló sin red no pasa a "Guardado": dice qué quedó sin guardar', async () => {
    const { p, ind } = armar();
    ind.sinRed();
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta');
    ind.alVolverRed();
    expect(p.ultimo()).toEqual(['error', 'Sin guardar: la propuesta. Vuelve a intentarlo']);
  });

  test('sin nada perdido, "Sin conexión" se va y queda "Guardado"', () => {
    const { p, ind } = armar();
    ind.sinRed();
    expect(p.ultimo()).toEqual(['sin-conexion', 'Sin conexión']);
    ind.alVolverRed();
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('"Sin guardar" se borra cuando el siguiente guardado sale bien (como S63)', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta');
    ind.alVolverRed();
    await ind.seguir(Promise.resolve(), 'la propuesta');
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('un guardado que falla sin red mientras el navegador dice "Sin conexión" muestra qué no se guardó', async () => {
    const { p, ind } = armar();
    ind.sinRed();
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la edición');
    expect(p.ultimo()).toEqual(['sin-conexion', 'Sin conexión: no se guardó la edición. Vuelve a intentarlo']);
  });

  test('un error de la base sigue a la vista al volver la red', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la campaña');
    ind.sinRed();
    ind.alVolverRed();
    expect(p.ultimo()).toEqual(['error', 'No se guardó la campaña: La base no aceptó el cambio.']);
  });
});

describe('hayPendientes', () => {
  test('dice, sin esperar, si hay algún guardado en curso', async () => {
    const ind = crearIndicador(pantalla());
    expect(ind.hayPendientes()).toBe(false);
    let listo;
    const r = ind.seguir(new Promise(res => { listo = res; }), 'x');
    expect(ind.hayPendientes()).toBe(true);
    listo(); await r;
    expect(ind.hayPendientes()).toBe(false);
  });
});

describe('avisoAlCerrar (beforeunload)', () => {
  const evento = () => ({ prevented: false, returnValue: undefined, preventDefault() { this.prevented = true; } });
  test('pide confirmación mientras hay un guardado en curso o uno programado', () => {
    for (const [pendientes, programado] of [[true, false], [false, true]]) {
      const e = evento();
      avisoAlCerrar({ hayPendientes: () => pendientes, programado: () => programado })(e);
      expect(e.prevented).toBe(true);
      expect(e.returnValue).toBe('');
    }
  });
  test('sin nada por guardar, deja cerrar sin preguntar', () => {
    const e = evento();
    avisoAlCerrar({ hayPendientes: () => false, programado: () => false })(e);
    expect(e.prevented).toBe(false);
    expect(e.returnValue).toBeUndefined();
  });
  test('si el Radar recarga a propósito (Salir, la sesión cerrada), no pregunta', () => {
    const e = evento();
    avisoAlCerrar({ hayPendientes: () => true, programado: () => true, aProposito: () => true })(e);
    expect(e.prevented).toBe(false);
  });
  // Mejoras (2026-11-18): un guardado que falló deja el cambio sin guardar y ya no hay nada en curso ni programado.
  test('pide confirmación con un cambio que no se pudo guardar, aunque no haya nada en curso ni programado', () => {
    const e = evento();
    avisoAlCerrar({ hayPendientes: () => false, programado: () => false, sinGuardar: () => true })(e);
    expect(e.prevented).toBe(true);
    expect(e.returnValue).toBe('');
  });
  test('con algo sin guardar, tampoco pregunta cuando el Radar recarga a propósito', () => {
    const e = evento();
    avisoAlCerrar({ hayPendientes: () => false, sinGuardar: () => true, aProposito: () => true })(e);
    expect(e.prevented).toBe(false);
  });
  test('con el indicador: un guardado que falló pide confirmar; reintentado con éxito, ya no (sin bandera pegada)', async () => {
    const ind = crearIndicador(pantalla());
    const aviso = avisoAlCerrar({ hayPendientes: ind.hayPendientes, sinGuardar: ind.haySinGuardar });
    const pregunta = () => { const e = evento(); aviso(e); return e.prevented; };
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta');
    expect(pregunta()).toBe(true);
    let listo;
    const reintento = ind.seguir(new Promise(res => { listo = res; }), 'la propuesta');
    expect(pregunta()).toBe(true);
    listo(); await reintento;
    expect(pregunta()).toBe(false);
  });
});

// Mejoras (2026-11-18): lo que falló y todavía no se guardó bien ni se descartó. Es lo que la barra dice ("No se
// guardó…", "Sin conexión: no se guardó…", "Sin guardar: …") y lo que hace preguntar al cerrar la pestaña.
describe('haySinGuardar (lo que falló y todavía no se guardó)', () => {
  const generico = () => Object.assign(
    falla('Vuelve a intentar; si sigue pasando, avísale a un admin (código XX000).', 'base'), { generico: true });

  test('sin fallas, no hay nada sin guardar', async () => {
    const ind = crearIndicador(pantalla());
    expect(ind.haySinGuardar()).toBe(false);
    await ind.seguir(Promise.resolve(1), 'la propuesta');
    expect(ind.haySinGuardar()).toBe(false);
  });

  test('sin red, por el tope de tiempo, por un 5xx o por un error sin tipo, queda sin guardar', async () => {
    for (const e of [falla('No hay conexión.', 'red'), generico(), new Error('esas publicaciones ya no están')]) {
      const ind = crearIndicador(pantalla());
      await ind.seguir(Promise.reject(e), 'la propuesta');
      expect(ind.haySinGuardar()).toBe(true);
    }
  });

  test('cuando eso mismo se guarda bien (el reintento), deja de estar sin guardar y la barra dice "Guardado"', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(generico()), 'la propuesta');
    expect(p.ultimo()[0]).toBe('error');
    await ind.seguir(Promise.resolve({ version: 3 }), 'la propuesta');
    expect(ind.haySinGuardar()).toBe(false);
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('si el reintento también falla, sigue sin guardar', async () => {
    const ind = crearIndicador(pantalla());
    await ind.seguir(Promise.reject(generico()), 'la propuesta');
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta');
    expect(ind.haySinGuardar()).toBe(true);
  });

  test('otra cosa que se guarda bien no lo borra: sigue sin guardar y la barra lo sigue diciendo', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(generico()), 'la propuesta');
    await ind.seguir(Promise.resolve(), 'la tarea');
    expect(ind.haySinGuardar()).toBe(true);
    expect(p.ultimo()[1]).toMatch(/^No se guardó la propuesta\./);
  });

  test('con dos cosas sin guardar, guardar bien la última deja a la vista la otra', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(generico()), 'la propuesta');
    await ind.seguir(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la campaña');
    expect(p.ultimo()).toEqual(['error', 'No se guardó la campaña: La base no aceptó el cambio.']);
    await ind.seguir(Promise.resolve(), 'la campaña');
    expect(ind.haySinGuardar()).toBe(true);
    expect(p.ultimo()[1]).toMatch(/^No se guardó la propuesta\./);
    await ind.seguir(Promise.resolve(), 'la propuesta');
    expect(ind.haySinGuardar()).toBe(false);
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('cerrar el error de la barra lo descarta: ya no queda nada sin guardar', async () => {
    const ind = crearIndicador(pantalla());
    await ind.seguir(Promise.reject(generico()), 'la propuesta');
    ind.olvidarError();
    expect(ind.haySinGuardar()).toBe(false);
  });

  test('yaNoFalta(que): quedó igual que en la base (la persona lo deshizo) y la barra vuelve a "Guardado"', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(generico()), 'la propuesta');
    ind.yaNoFalta('la propuesta');
    expect(ind.haySinGuardar()).toBe(false);
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
    ind.yaNoFalta('nada que ver');   // sin falla de eso, no hace nada
    expect(p.visto.filter(([e]) => e === 'guardado')).toHaveLength(1);
  });

  test('sin red, al volver la red y con el guardado que sale bien después (S63): igual que la barra', async () => {
    const { ind } = armar();
    ind.sinRed();
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta');
    ind.alVolverRed();
    expect(ind.haySinGuardar()).toBe(true);
    await ind.seguir(Promise.resolve(), 'la propuesta');
    expect(ind.haySinGuardar()).toBe(false);
  });

  test('un conflicto, la falta de permiso o un repetido se ven en la barra pero no cuentan: reintentar no los guarda', async () => {
    for (const tipo of ['conflicto', 'permiso', 'repetido']) {
      const { p, ind } = armar();
      await ind.seguir(Promise.reject(falla('No se pudo.', tipo)), 'la propuesta');
      expect(p.ultimo()).toEqual(['error', 'No se guardó la propuesta: No se pudo.']);
      expect(ind.haySinGuardar()).toBe(false);
    }
  });
});

// Cada falla es de `que` y, si quien guarda lo tiene, del registro (`id`): el estado de dos creadores son dos fallas.
// Guardar bien uno, deshacerlo o cerrar su error saca solo esa.
describe('cada falla, por qué y por registro', () => {
  const generico = () => Object.assign(
    falla('Vuelve a intentar; si sigue pasando, avísale a un admin (código XX000).', 'base'), { generico: true });

  test('el estado de dos creadores falla; guardar bien uno deja al otro sin guardar y a la vista', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'el estado', { id: 'c1/p1' });
    await ind.seguir(Promise.reject(generico()), 'el estado', { id: 'c1/p2' });
    await ind.seguir(Promise.resolve(), 'el estado', { id: 'c1/p2' });
    expect(ind.haySinGuardar()).toBe(true);
    expect(p.ultimo()).toEqual(['error', 'No se guardó el estado: La base no aceptó el cambio.']);
    await ind.seguir(Promise.resolve(), 'el estado', { id: 'c1/p1' });
    expect(ind.haySinGuardar()).toBe(false);
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('yaNoFalta(que, id) saca solo la de ese registro', async () => {
    const ind = crearIndicador(pantalla());
    await ind.seguir(Promise.reject(generico()), 'la propuesta', { id: 1 });
    await ind.seguir(Promise.reject(generico()), 'la propuesta', { id: 2 });
    ind.yaNoFalta('la propuesta', 2);
    expect(ind.haySinGuardar()).toBe(true);
    ind.yaNoFalta('la propuesta');     // sin id es otra: no toca la de la propuesta 1
    expect(ind.haySinGuardar()).toBe(true);
    ind.yaNoFalta('la propuesta', 1);
    expect(ind.haySinGuardar()).toBe(false);
  });

  test('cerrar el error de la barra saca solo el que se ve; queda a la vista el anterior', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(generico()), 'la propuesta', { id: 1 });
    await ind.seguir(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la campaña', { id: 'c1' });
    ind.olvidarError();
    expect(p.ultimo()[1]).toMatch(/^No se guardó la propuesta\./);
    expect(ind.haySinGuardar()).toBe(true);
    ind.olvidarError();
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
    expect(ind.haySinGuardar()).toBe(false);
  });

  test('una falla sin id es solo de `que`, como siempre: la saca el guardado bueno de lo mismo sin id', async () => {
    const ind = crearIndicador(pantalla());
    await ind.seguir(Promise.reject(generico()), 'la campaña');
    await ind.seguir(Promise.resolve(), 'la campaña', { id: 'c9' });   // otra campaña: la que falló sigue sin guardar
    expect(ind.haySinGuardar()).toBe(true);
    await ind.seguir(Promise.resolve(), 'la campaña');
    expect(ind.haySinGuardar()).toBe(false);
  });

  test('S63 sigue: una falla de red se borra con cualquier guardado bueno, aunque sea de otro registro', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'el estado', { id: 'c1/p1' });
    await ind.seguir(Promise.resolve(), 'la tarea', { id: 7 });
    expect(ind.haySinGuardar()).toBe(false);
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });
});

// Quien guarda puede darle a la barra cómo reintentar eso mismo (`reintentar`; hoy, la propuesta de Scouting). Entonces
// el error dice cómo ("Aprieta Reintentar"; S107: antes "Haz clic aquí…", sobre una barra que el lector no hallaba
// como botón; S113: antes "Toca", que es del dedo) y el botón Reintentar, al lado del estado, lo reintenta en vez de
// descartarlo.
describe('reintentar desde la barra', () => {
  const generico = () => Object.assign(
    falla('Vuelve a intentar; si sigue pasando, avísale a un admin (código XX000).', 'base'), { generico: true });

  test('con reintentar, el error dice cómo: por la base, sin red, al volver la red o sin tipo', async () => {
    const { p, ind } = armar();
    const reintentar = () => {};
    await ind.seguir(Promise.reject(generico()), 'la propuesta', { id: 1, reintentar });
    expect(p.ultimo()).toEqual(['error',
      'No se guardó la propuesta. Aprieta Reintentar; si sigue pasando, avísale a un admin (código XX000).']);
    await ind.seguir(Promise.reject(new Error('algo raro.')), 'la propuesta', { id: 1, reintentar });
    expect(p.ultimo()).toEqual(['error', 'No se guardó la propuesta: algo raro. Aprieta Reintentar']);
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta', { id: 1, reintentar });
    expect(p.ultimo()).toEqual(['sin-conexion', 'Sin conexión: no se guardó la propuesta. Aprieta Reintentar']);
    ind.alVolverRed();
    expect(p.ultimo()).toEqual(['error', 'Sin guardar: la propuesta. Aprieta Reintentar']);
  });

  test('S107 · P13: el botón de al lado dice Reintentar solo cuando se puede; un error sin reintento se cierra', async () => {
    const visto = [];
    const ind = crearIndicador({ pintar: (estado, texto, boton) => visto.push([estado, boton]) });
    let listo;
    const enCurso = ind.seguir(new Promise(res => { listo = res; }), 'la tarea');
    expect(visto.at(-1)).toEqual(['guardando', '']);
    listo(); await enCurso;
    expect(visto.at(-1)).toEqual(['guardado', '']);
    await ind.seguir(Promise.reject(generico()), 'la propuesta', { id: 1, reintentar: () => {} });
    expect(visto.at(-1)).toEqual(['error', 'reintentar']);
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta', { id: 1, reintentar: () => {} });
    expect(visto.at(-1)).toEqual(['sin-conexion', 'reintentar']);
    await ind.seguir(Promise.reject(falla('Alguien más editó esta propuesta.', 'conflicto')), 'la propuesta',
      { id: 1, reintentar: () => {} });
    expect(visto.at(-1)).toEqual(['error', 'cerrar']);
    ind.alClic();
    expect(visto.at(-1)).toEqual(['guardado', '']);
    ind.sinRed();   // sin red y sin nada perdido: no hay qué reintentar ni qué cerrar, vuelve sola
    expect(visto.at(-1)).toEqual(['sin-conexion', '']);
  });

  test('el clic en la barra lo reintenta (no lo descarta); cuando sale bien, "Guardado"', async () => {
    const { p, ind } = armar();
    let veces = 0;
    const reintentar = () => { veces++; return ind.seguir(Promise.resolve(), 'la propuesta', { id: 1, reintentar }); };
    await ind.seguir(Promise.reject(generico()), 'la propuesta', { id: 1, reintentar });
    const r = ind.alClic();
    expect(veces).toBe(1);
    expect(ind.haySinGuardar()).toBe(true);     // sigue sin guardar hasta que el reintento sale bien
    await r;
    expect(ind.haySinGuardar()).toBe(false);
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('sin reintentar, el error dice "Vuelve a intentar…" como siempre y el clic lo descarta', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(generico()), 'la campaña', { id: 'c1' });
    expect(p.ultimo()[1]).toBe('No se guardó la campaña. Vuelve a intentar; si sigue pasando, avísale a un admin (código XX000).');
    ind.alClic();
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('lo que reintentar no arregla (un conflicto) no lo ofrece: no dice "Aprieta Reintentar" y el clic lo descarta', async () => {
    const { p, ind } = armar();
    let veces = 0;
    await ind.seguir(Promise.reject(falla('Alguien más editó esta propuesta.', 'conflicto')), 'la propuesta',
      { id: 1, reintentar: () => { veces++; } });
    expect(p.ultimo()).toEqual(['error', 'No se guardó la propuesta: Alguien más editó esta propuesta.']);
    ind.alClic();
    expect(veces).toBe(0);
    expect(p.ultimo()).toEqual(['guardado', 'Guardado']);
  });

  test('el clic es para el error que se ve: descarta el más nuevo y, con el siguiente clic, reintenta el de antes', async () => {
    const { p, ind } = armar();
    let veces = 0;
    await ind.seguir(Promise.reject(generico()), 'la propuesta', { id: 1, reintentar: () => { veces++; } });
    await ind.seguir(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la tarea', { id: 7 });
    ind.alClic();
    expect(veces).toBe(0);
    expect(p.ultimo()[1]).toMatch(/^No se guardó la propuesta\. Aprieta Reintentar/);
    ind.alClic();
    expect(veces).toBe(1);
  });

  test('mientras dice "Guardando…" el clic no hace nada (no hay error a la vista)', async () => {
    const ind = crearIndicador(pantalla());
    let veces = 0;
    await ind.seguir(Promise.reject(generico()), 'la propuesta', { id: 1, reintentar: () => { veces++; } });
    let listo;
    const otro = ind.seguir(new Promise(res => { listo = res; }), 'la tarea', { id: 7 });
    ind.alClic();
    expect(veces).toBe(0);
    expect(ind.haySinGuardar()).toBe(true);
    listo(); await otro;
  });
});

// El de la página: montarGuardado engancha el aviso al cierre con lo que no se guardó del indicador y con lo que la
// vista sabe (la propuesta abierta de Scouting).
describe('montarGuardado (el aviso de la página)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  test('pregunta con un guardado de la página que falló, o con lo que diga la vista; reintentado bien, ya no', async () => {
    const oyentes = {};
    const barra = { dataset: {}, textContent: '', title: '', addEventListener: () => {} };
    vi.stubGlobal('document', { getElementById: id => (id === 'guardado' ? barra : null) });
    vi.stubGlobal('addEventListener', (tipo, f) => { oyentes[tipo] = f; });
    let vista = false;
    montarGuardado({ sinGuardar: () => vista });
    const pregunta = () => { const e = { prevented: false, preventDefault() { this.prevented = true; } }; oyentes.beforeunload(e); return e.prevented; };

    expect(pregunta()).toBe(false);
    await guardando(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta');
    expect(barra.textContent).toBe('Sin conexión: no se guardó la propuesta. Vuelve a intentarlo');
    expect(pregunta()).toBe(true);
    await guardando(Promise.resolve(), 'la propuesta');
    expect(barra.dataset.estado).toBe('guardado');
    expect(pregunta()).toBe(false);
    vista = true;
    expect(pregunta()).toBe(true);
  });

  test('el botón de al lado reintenta lo que se puede reintentar; si no, cierra el error; sin error no se ve', async () => {
    const clics = [];
    const barra = { dataset: {}, textContent: '', title: '', addEventListener: () => {} };
    const boton = { hidden: true, textContent: '', attrs: {}, dataset: {},
      setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
      addEventListener: (tipo, f) => { if (tipo === 'click') clics.push(f); } };
    vi.stubGlobal('document', { getElementById: id => ({ guardado: barra, guardadoAcc: boton })[id] ?? null });
    vi.stubGlobal('addEventListener', () => {});
    montarGuardado();
    const clic = clics.at(-1);
    let veces = 0;
    await guardando(Promise.reject(Object.assign(falla('Vuelve a intentar.', 'base'), { generico: true })), 'la propuesta',
      { id: 1, reintentar: () => { veces++; } });
    expect(barra.textContent).toBe('No se guardó la propuesta. Aprieta Reintentar.');
    expect(boton.hidden).toBe(false);
    expect(boton.textContent).toBe('Reintentar');
    expect(boton.attrs['aria-label']).toBeUndefined();
    clic();
    expect(veces).toBe(1);
    await guardando(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la tarea', { id: 7 });
    expect(boton.hidden).toBe(false);
    expect(boton.textContent).toBe('Cerrar');
    expect(boton.attrs['aria-label']).toBe('Cerrar el aviso de guardado');
    clic();
    expect(veces).toBe(1);
    expect(barra.textContent).toBe('No se guardó la propuesta. Aprieta Reintentar.');
    await guardando(Promise.resolve(), 'la propuesta', { id: 1 });
    expect(barra.dataset.estado).toBe('guardado');
    expect(boton.hidden).toBe(true);
  });

  // Revisión v5.1: Reintentar o Cerrar se ocultan al apretarlos y, con teclado, el foco caía al body (había que volver
  // a buscarlo con Tab desde arriba). Ahora pasa al estado (#guardado, tabindex="-1"), que dice "Guardando…" o
  // "Guardado". Bajo 1100 px el botón es solo ↻ o ✕: su title dice qué hace.
  test('al ocultarse con el foco encima, el foco pasa al estado; el botón lleva title', async () => {
    const enfoques = [];
    const barra = { dataset: {}, textContent: '', title: '', addEventListener: () => {},
      focus(o) { enfoques.push(['barra', o]); doc.activeElement = barra; } };
    const boton = { hidden: true, textContent: '', title: '', attrs: {}, dataset: {},
      setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
      addEventListener: (tipo, f) => { if (tipo === 'click') clics.push(f); } };
    const clics = [];
    const doc = { activeElement: null, getElementById: id => ({ guardado: barra, guardadoAcc: boton })[id] ?? null };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('addEventListener', () => {});
    montarGuardado();
    const clic = clics.at(-1);
    let listo;
    const reintentar = () => guardando(new Promise(res => { listo = res; }), 'la propuesta', { id: 1, reintentar });
    await guardando(Promise.reject(Object.assign(falla('Vuelve a intentar.', 'base'), { generico: true })), 'la propuesta',
      { id: 1, reintentar });
    expect(boton.hidden).toBe(false);
    expect(boton.title).toBe('Reintentar');
    doc.activeElement = boton;   // llegó con Tab y aprieta Enter
    const r = clic();
    expect(barra.textContent).toBe('Guardando…');
    expect(boton.hidden).toBe(true);
    expect(enfoques).toEqual([['barra', { preventScroll: true }]]);
    listo(); await r;

    // Cerrar: igual. Y si el foco está en otra parte, no se lo quita.
    await guardando(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la tarea', { id: 7 });
    expect(boton.title).toBe('Cerrar el aviso de guardado');
    doc.activeElement = boton;
    clic();
    expect(boton.hidden).toBe(true);
    expect(enfoques).toHaveLength(2);
    await guardando(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la tarea', { id: 8 });
    doc.activeElement = { otro: true };
    clic();
    expect(enfoques).toHaveLength(2);
  });

  test('en index.html el estado es un role="status" que no es botón, y el Reintentar es un <button> de verdad', () => {
    const html = readFileSync(join(import.meta.dirname, '..', '..', 'index.html'), 'utf8');
    const estado = /<(\w+)[^>]*\sid="guardado"[^>]*>/.exec(html);
    expect(estado?.[1]).not.toBe('button');
    expect(estado?.[0]).toMatch(/role="status"/);
    expect(estado?.[0]).toMatch(/tabindex="-1"/);   // recibe el foco cuando el botón de al lado se oculta
    const boton = /<(\w+)[^>]*\sid="guardadoAcc"[^>]*>/.exec(html);
    expect(boton?.[1]).toBe('button');
    expect(boton?.[0]).toMatch(/type="button"/);
    expect(boton?.[0]).toMatch(/\shidden\b/);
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

  test('programado() dice si hay algo esperando', () => {
    vi.useFakeTimers();
    const g = conPausa(() => {}, 1000);
    expect(g.programado()).toBe(false);
    g.programar(); expect(g.programado()).toBe(true);
    vi.advanceTimersByTime(1000); expect(g.programado()).toBe(false);
    g.programar(); g.ya(); expect(g.programado()).toBe(false);
  });
});

// S113 (UX-1): "Toca" es del dedo. En el escritorio el aviso dice "Aprieta Reintentar"; en el celular (o una tablet:
// puntero grueso), "Toca Reintentar". Lo decide quien arma el indicador (`verbo`); por defecto, el del escritorio.
describe('S113: el verbo del aviso', () => {
  test('por defecto (escritorio), "Aprieta Reintentar"', async () => {
    const { p, ind } = armar();
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta', { id: 1, reintentar: () => {} });
    expect(p.ultimo()).toEqual(['sin-conexion', 'Sin conexión: no se guardó la propuesta. Aprieta Reintentar']);
  });
  test('con el dedo, "Toca Reintentar", también al volver la red', async () => {
    const p = pantalla();
    const ind = crearIndicador({ ...p, verbo: () => 'Toca' });
    await ind.seguir(Promise.reject(new Error('algo raro.')), 'la propuesta', { id: 1, reintentar: () => {} });
    expect(p.ultimo()).toEqual(['error', 'No se guardó la propuesta: algo raro. Toca Reintentar']);
    await ind.seguir(Promise.reject(falla('No hay conexión.', 'red')), 'la propuesta', { id: 1, reintentar: () => {} });
    ind.alVolverRed();
    expect(p.ultimo()).toEqual(['error', 'Sin guardar: la propuesta. Toca Reintentar']);
  });
});

// S113 (UX-1): desde 1100 px el aviso con Reintentar vivía al fondo de la barra lateral, fuera de la pantalla a
// 1280×860 y 1440×900, y en el celular lo tapaba la ficha abierta: quien no lo veía cerraba la pestaña y perdía el
// cambio. Ahora un guardado que falla se ve también en una franja arriba del contenido (#guardadoFranja), con el mismo
// texto y el mismo botón (Reintentar o Cerrar). Se va al reintentar bien o al cerrarla (✕: la franja se va, el aviso
// sigue en la barra hasta que se guarde o se cierre ahí). Una falla nueva la vuelve a mostrar.
describe('S113: la franja del error, arriba del contenido', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const elemento = (doc, extra = {}) => {
    const oyentes = {};
    const el = { hidden: true, textContent: '', title: '', dataset: {}, attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
      addEventListener: (tipo, f) => { oyentes[tipo] = f; }, clic: () => oyentes.click?.(),
      focus() { doc.activeElement = el; }, contains: x => x === el, ...extra };
    return el;
  };
  const montar = () => {
    const doc = { activeElement: null };
    const els = {};
    for (const id of ['guardado', 'guardadoAcc', 'guardadoFranjaTxt', 'guardadoFranjaAcc', 'guardadoFranjaX']) {
      els[id] = elemento(doc);
    }
    els.guardadoFranja = elemento(doc, {
      contains: x => [els.guardadoFranjaTxt, els.guardadoFranjaAcc, els.guardadoFranjaX].includes(x) });
    doc.getElementById = id => els[id] ?? null;
    vi.stubGlobal('document', doc);
    vi.stubGlobal('addEventListener', () => {});
    montarGuardado();
    return { doc, ...els };
  };
  const generico = () => Object.assign(falla('Vuelve a intentar.', 'base'), { generico: true });

  test('un guardado que falla se ve en la franja con su texto y Reintentar; reintentado bien, se va', async () => {
    const f = montar();
    let veces = 0;
    const reintentar = () => { veces++; return guardando(Promise.resolve(), 'la propuesta', { id: 1, reintentar }); };
    await guardando(Promise.reject(generico()), 'la propuesta', { id: 1, reintentar });
    expect(f.guardadoFranja.hidden).toBe(false);
    expect(f.guardadoFranja.dataset.estado).toBe('error');
    expect(f.guardadoFranjaTxt.textContent).toBe('No se guardó la propuesta. Aprieta Reintentar.');
    expect(f.guardadoFranjaAcc.textContent).toBe('Reintentar');
    expect(f.guardadoFranjaX.hidden).toBe(false);
    // el aviso de la barra sigue como siempre
    expect(f.guardado.textContent).toBe('No se guardó la propuesta. Aprieta Reintentar.');
    expect(f.guardadoAcc.hidden).toBe(false);
    await f.guardadoFranjaAcc.clic();
    expect(veces).toBe(1);
    expect(f.guardadoFranja.hidden).toBe(true);
    expect(f.guardado.dataset.estado).toBe('guardado');
  });

  test('sin red y con un cambio perdido también; "Sin conexión" a secas (nada que reintentar), no', async () => {
    const f = montar();
    await guardando(Promise.reject(falla('No hay conexión.', 'red')), 'el favorito', { id: 'p1', reintentar: () => {} });
    expect(f.guardadoFranja.hidden).toBe(false);
    expect(f.guardadoFranja.dataset.estado).toBe('sin-conexion');
    await guardando(Promise.resolve(), 'el favorito', { id: 'p1' });
    expect(f.guardadoFranja.hidden).toBe(true);
    await guardando(Promise.resolve(), 'otra cosa');   // "Guardado": nada en la franja
    expect(f.guardadoFranja.hidden).toBe(true);
  });

  test('un error que solo se puede descartar: la franja dice Cerrar (sin ✕) y cerrarlo lo descarta también en la barra', async () => {
    const f = montar();
    await guardando(Promise.reject(falla('La base no aceptó el cambio.', 'base')), 'la tarea', { id: 7 });
    expect(f.guardadoFranja.hidden).toBe(false);
    expect(f.guardadoFranjaAcc.textContent).toBe('Cerrar');
    expect(f.guardadoFranjaAcc.attrs['aria-label']).toBe('Cerrar el aviso de guardado');
    expect(f.guardadoFranjaX.hidden).toBe(true);
    f.guardadoFranjaAcc.clic();
    expect(f.guardadoFranja.hidden).toBe(true);
    expect(f.guardado.dataset.estado).toBe('guardado');
  });

  test('la ✕ oculta la franja y el aviso sigue en la barra; una falla nueva la vuelve a mostrar', async () => {
    const f = montar();
    await guardando(Promise.reject(generico()), 'la propuesta', { id: 1, reintentar: () => {} });
    f.guardadoFranjaX.clic();
    expect(f.guardadoFranja.hidden).toBe(true);
    expect(f.guardado.dataset.estado).toBe('error');
    expect(f.guardadoAcc.hidden).toBe(false);
    await guardando(Promise.resolve(), 'otra cosa');   // otro guardado que sale bien: la barra vuelve al error, la franja no
    expect(f.guardado.dataset.estado).toBe('error');
    expect(f.guardadoFranja.hidden).toBe(true);
    await guardando(Promise.reject(generico()), 'la campaña', { id: 'c1', reintentar: () => {} });
    expect(f.guardadoFranja.hidden).toBe(false);
    expect(f.guardadoFranjaTxt.textContent).toBe('No se guardó la campaña. Aprieta Reintentar.');
    // (el indicador de la página es uno solo: lo que falló queda guardado bien para los tests que siguen)
    await guardando(Promise.resolve(), 'la campaña', { id: 'c1' });
    await guardando(Promise.resolve(), 'la propuesta', { id: 1 });
  });

  test('al irse con el foco adentro (Reintentar o la ✕ con teclado), el foco pasa al estado de la barra', async () => {
    const f = montar();
    await guardando(Promise.reject(generico()), 'la propuesta', { id: 1, reintentar: () => {} });
    f.doc.activeElement = f.guardadoFranjaX;
    f.guardadoFranjaX.clic();
    expect(f.doc.activeElement).toBe(f.guardado);
    await guardando(Promise.resolve(), 'la propuesta', { id: 1 });
  });
});

// S117 (lo que dejó S113): con una capa abierta (la ficha, un diálogo) la barra queda inert y su role="status" no se
// anuncia: "No se guardó…" no llegaba al lector. #guardadoVivo (un role="status" solo para lectores, hijo del body y
// en LIBRES de ui/capa.js) repite el texto mientras la barra está inert; sin capa queda vacío, para no decirlo dos veces.
describe('S117: el estado del guardado se anuncia también con una capa abierta', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const montar = () => {
    const doc = { activeElement: null, inerte: false };
    const el = (extra = {}) => ({ hidden: true, textContent: '', title: '', dataset: {}, attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
      addEventListener: () => {}, focus() {}, contains: () => false, ...extra });
    const els = { guardadoVivo: el() };
    for (const id of ['guardadoAcc', 'guardadoFranja', 'guardadoFranjaTxt', 'guardadoFranjaAcc', 'guardadoFranjaX']) els[id] = el();
    els.guardado = el({ closest: sel => (sel === '[inert]' && doc.inerte ? {} : null) });
    doc.getElementById = id => els[id] ?? null;
    vi.stubGlobal('document', doc);
    vi.stubGlobal('addEventListener', () => {});
    montarGuardado();
    return { doc, ...els };
  };
  test('con la barra inert, #guardadoVivo dice lo mismo; sin capa, queda vacío', async () => {
    const f = montar();
    f.doc.inerte = true;
    await guardando(Promise.reject(falla('No hay conexión.', 'red')), 'el favorito', { id: 'p1', reintentar: () => {} });
    expect(f.guardado.textContent).toMatch(/^Sin conexión: no se guardó el favorito/);
    expect(f.guardadoVivo.textContent).toBe(f.guardado.textContent);
    f.doc.inerte = false;
    await guardando(Promise.resolve(), 'el favorito', { id: 'p1' });
    expect(f.guardado.textContent).toBe('Guardado');
    expect(f.guardadoVivo.textContent).toBe('');
  });
});
