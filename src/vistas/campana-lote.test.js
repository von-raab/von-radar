// El lote de la campaña (S84) sin navegador: la barra y la selección son de mentira; la base, un datos/trabajo.js de
// mentira. Revisión v5: Deshacer "Asignar a…" en varias llamadas (una por responsable de antes) deja la memoria como
// quedó la base aunque una llamada falle a medio camino. Todo sintético.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ barra: null, selIds: null, avisos: [], modo: 'tabla', llamadas: [], fallarCon: null, resp: new Map(), estados: [], respEstado: [],
  quitar: [], restaurar: [], planFalto: false, planFuera: [], planVuelta: [], sinRed: new Set() }));
vi.mock('./plan.js', () => ({ planFuera: ids => h.planFuera.push(...ids), planDeVuelta: filas => h.planVuelta.push(...filas) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('./tablero.js', () => ({ modoTablero: () => h.modo === 'tablero' }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../ui/seleccion.js', () => ({ casillaSel: () => '',
  montarSeleccion: (_c, o) => { h.selIds = o.ids; return { sincronizar() {}, sel: () => new Set(), tiene: () => false, limpiar() {}, fijar() {}, marcar() {} }; } }));
vi.mock('./lote.js', () => ({ montarBarraLote: (_el, cfg) => { h.barra = cfg; return { pintar() {}, cerrarPanel() {} }; } }));
vi.mock('../app/estado.js', () => ({ YO: { id: 'u-a' }, PID: new Map() }));
vi.mock('../datos/responsables.js', () => ({ leerEquipo: async () => [], equipoYaLeido: () => [] }));
vi.mock('../datos/trabajo.js', () => ({
  // pulido v5: el estado en lote anota lo que se pidió y contesta lo que el test puso en la cola
  guardarEstadoCreadores: async (_cid, grupos, estado) => { h.estados.push({ grupos, estado }); return h.respEstado.shift() || { cambios: [] }; },
  quitarCreador: async (_cid, ids) => { const q = { filas: ids.map(id => ({ campana_id: 'c1', persona_id: id })),
    plan: [{ id: 9, campana_id: 'c1', persona_id: ids[0], formato: 'Reel' }] }; h.quitar.push(q); return q; },
  restaurarCreadores: async q => {
    // BUG-5: la red se corta para los que el test diga
    if (h.sinRed.has(q.filas[0].persona_id)) throw Object.assign(new Error('sin red'), { tipo: 'red' });
    h.restaurar.push(q);
    return { filas: q.filas, plan: h.planFalto ? [] : [{ id: 19, campana_id: 'c1', persona_id: q.filas[0].persona_id, formato: 'Reel' }],
      planFalto: h.planFalto }; },
  // la base: cambia los que no tienen ya ese responsable (y, con `era`, solo los que siguen con él)
  asignarCreadores: async (_cid, ids, uid, o = {}) => {
    h.llamadas.push({ ids: [...ids], uid, era: o.era });
    if (h.fallarCon !== null && uid === h.fallarCon) throw Object.assign(new Error('sin red'), { tipo: 'red' });
    const cambios = ids.filter(id => h.resp.get(id) !== uid && (!('era' in o) || h.resp.get(id) === o.era))
      .map(id => ({ persona_id: id, antes: h.resp.get(id) ?? null }));
    cambios.forEach(x => h.resp.set(x.persona_id, uid));
    return { cambios, filas: [] };
  },
}));

const CAMP = { id: 'c1', origen: 'radar' };
/** Tres creadores: dos a cargo de u-a y uno de u-b. */
const filas = () => ['p1', 'p2', 'p3'].map((id, i) => {
  const hh = { cid: 'c1', estado: 'acepto', resp: i < 2 ? 'u-a' : 'u-b' };
  return { p: { id, u: `sint_${id}`, hist: [hh] }, h: hh };
});
let F;
let V;
beforeAll(async () => {
  vi.stubGlobal('document', { getElementById: () => null, activeElement: null });
  vi.stubGlobal('HTMLInputElement', class {});
  vi.stubGlobal('HTMLSelectElement', class {});
  V = await import('./campana-lote.js');
  V.montarLoteCampana({ campana: () => CAMP, creadores: () => F, visible: () => true, repintar: () => {} },
    { contenedor: /** @type {any} */ ({ addEventListener() {} }), barra: /** @type {any} */ ({}) });
});
beforeEach(() => {
  F = filas();
  h.llamadas.length = 0; h.fallarCon = null;
  h.resp = new Map([['p1', 'u-a'], ['p2', 'u-a'], ['p3', 'u-b']]);
  h.estados.length = 0; h.respEstado.length = 0; h.quitar.length = 0; h.restaurar.length = 0; h.planFalto = false;
  h.planFuera.length = 0; h.planVuelta.length = 0; h.avisos.length = 0; h.modo = 'tabla'; h.sinRed.clear();
});

describe('Asignar a… y su Deshacer', () => {
  it('asigna a los tres y Deshacer devuelve a cada uno su responsable de antes (una llamada por cada uno)', async () => {
    const r = await h.barra.paneles.asignar.hacer('u-z', ['p1', 'p2', 'p3']);
    expect(r).toMatchObject({ ok: true, n: 3 });
    expect(F.map(f => f.h.resp)).toEqual(['u-z', 'u-z', 'u-z']);
    expect(await r.deshacer()).toBe(true);
    expect(F.map(f => f.h.resp)).toEqual(['u-a', 'u-a', 'u-b']);
    expect(h.llamadas.slice(1).map(x => [x.uid, x.ids, x.era])).toEqual([['u-a', ['p1', 'p2'], 'u-z'], ['u-b', ['p3'], 'u-z']]);
  });
  it('si la segunda llamada falla, los que la base ya devolvió vuelven también en pantalla', async () => {
    const r = await h.barra.paneles.asignar.hacer('u-z', ['p1', 'p2', 'p3']);
    h.fallarCon = 'u-b';
    const d = await r.deshacer();
    expect(d).toMatchObject({ ok: false });
    // la base: p1 y p2 con u-a, p3 sigue con u-z; la pantalla igual
    expect([...h.resp.values()]).toEqual(['u-a', 'u-a', 'u-z']);
    expect(F.map(f => f.h.resp)).toEqual(['u-a', 'u-a', 'u-z']);
  });
});

// Pulido v5: Deshacer "Cambiar estado a…" devuelve a cada fila su estado GUARDADO (`previos`), y a "sin estado
// guardado" cuando así estaba (el estado se derivaba de lo que dice el export).
describe('Cambiar estado a… y su Deshacer', () => {
  it('Deshacer manda los previos de la base y quien no tenía estado guardado vuelve a no tenerlo', async () => {
    delete F[0].h.estado;   // p1: sin estado guardado (Invitado porque no ha publicado)
    h.respEstado.push({ cambios: [{ ids: ['p1'], antes: 'invitado', previos: { p1: null } },
      { ids: ['p2'], antes: 'acepto', previos: { p2: 'acepto' } }], filas: [] });
    const r = await h.barra.paneles.estado.hacer('rechazo', ['p1', 'p2']);
    expect(r).toMatchObject({ ok: true, n: 2 });
    expect(F.map(f => f.h.estado)).toEqual(['rechazo', 'rechazo', 'acepto']);
    h.respEstado.push({ cambios: [{ ids: ['p1'], antes: 'rechazo', previos: { p1: 'rechazo' } },
      { ids: ['p2'], antes: 'rechazo', previos: { p2: 'rechazo' } }], filas: [] });
    expect(await r.deshacer()).toBe(true);
    expect(h.estados[1].grupos).toEqual([
      { ids: ['p1'], estado: 'invitado', si: 'rechazo', previos: { p1: null } },
      { ids: ['p2'], estado: 'acepto', si: 'rechazo', previos: { p2: 'acepto' } }]);
    expect('estado' in F[0].h).toBe(false);
    expect(F[1].h.estado).toBe('acepto');
  });
});

// Pulido v5: quitar en lote se lleva las piezas comprometidas y Deshacer las devuelve con el creador.
describe('Quitar de la campaña y su Deshacer', () => {
  it('Deshacer vuelve a crear las filas y el plan que la base devolvió al quitar', async () => {
    const r = await h.barra.propias.quitar.hacer(['p1']);
    expect(r).toMatchObject({ ok: true, n: 1 });
    expect(await r.deshacer()).toBe(true);
    expect(h.restaurar[0]).toBe(h.quitar[0]);
    expect(h.restaurar[0].plan).toHaveLength(1);
    // la memoria del plan (T.plan): salen las que se llevó y entran las que volvieron
    expect(h.planFuera).toEqual([9]);
    expect(h.planVuelta.map(f => f.id)).toEqual([19]);
  });
  it('si el plan no volvió, lo dice en la nota del Deshacer', async () => {
    h.planFalto = true;
    const r = await h.barra.propias.quitar.hacer(['p2']);
    expect(await r.deshacer()).toEqual({ ok: true, nota: 'Volvió sin sus piezas comprometidas: ármalas de nuevo.' });
  });
  // BUG-5 (S117): con la red cortada a medio Deshacer, "1 no volvió." y la entrada de Deshacer se gastaba: los que no
  // volvieron quedaban fuera sin cómo traerlos. Ahora quedan en una entrada nueva (su aviso, con Deshacer).
  it('BUG-5: si la red falla a medio lote, los que no volvieron quedan en una entrada nueva de Deshacer', async () => {
    const r = await h.barra.propias.quitar.hacer(['p1', 'p2', 'p3']);
    expect(r).toMatchObject({ ok: true, n: 3 });
    h.sinRed.add('p2');
    expect(await r.deshacer()).toEqual({ ok: true, nota: '1 no volvió: falló la conexión. Deshacer lo vuelve a intentar.' });
    expect(h.restaurar.map(q => q.filas[0].persona_id)).toEqual(['p1', 'p3']);   // el resto sí se intentó
    const nueva = h.avisos.at(-1);
    expect(nueva.t).toBe('1 sigue fuera de la campaña: falló la conexión');
    expect(nueva.o.que).toBe('1 quitado de la campaña');
    expect(typeof nueva.o.deshacer).toBe('function');
    h.sinRed.clear();
    expect(await nueva.o.deshacer()).toBe(true);
    expect(h.restaurar.map(q => q.filas[0].persona_id)).toEqual(['p1', 'p3', 'p2']);
    expect(F[1].p.hist.some(x => x.cid === 'c1')).toBe(true);
  });
  it('BUG-5: si no vuelve ninguno, no se deshizo y también quedan en una entrada nueva', async () => {
    const r = await h.barra.propias.quitar.hacer(['p1', 'p2']);
    h.sinRed.add('p1'); h.sinRed.add('p2');
    expect(await r.deshacer()).toMatchObject({ ok: false });
    expect(h.avisos.at(-1).t).toBe('2 siguen fuera de la campaña: falló la conexión');
    h.sinRed.clear();
    expect(await h.avisos.at(-1).o.deshacer()).toBe(true);
    expect(h.restaurar.map(q => q.filas[0].persona_id)).toEqual(['p1', 'p2']);
  });
});

// S93: el tablero usa la misma selección y el mismo lote.
describe('el tablero (S93)', () => {
  it('con el tablero a la vista, la selección sigue su orden (columna por columna); con la tabla, el de la tabla', () => {
    F[0].h.estado = 'publico'; F[1].h.estado = 'invitado'; F[2].h.estado = 'acepto';
    expect(h.selIds()).toEqual(['p1', 'p2', 'p3']);
    h.modo = 'tablero';
    expect(h.selIds()).toEqual(['p2', 'p3', 'p1']);
  });
  it('moverLote: mueve a los elegidos en lote con un solo aviso y un solo Deshacer', async () => {
    h.respEstado.push({ cambios: [{ ids: ['p1'], antes: 'acepto' }, { ids: ['p2'], antes: 'acepto' }], filas: [] });
    await V.moverLote(CAMP, ['p1', 'p2'], 'rechazo');
    expect(h.estados[0]).toMatchObject({ grupos: [['p1'], ['p2']], estado: 'rechazo' });
    expect(F.map(f => f.h.estado)).toEqual(['rechazo', 'rechazo', 'acepto']);
    expect(h.avisos).toHaveLength(1);
    expect(h.avisos[0].t).toBe('2 pasaron a «No aceptó»');
    expect(typeof h.avisos[0].o.deshacer).toBe('function');
    h.respEstado.push({ cambios: [{ ids: ['p1'], antes: 'rechazo' }, { ids: ['p2'], antes: 'rechazo' }], filas: [] });
    await h.avisos[0].o.deshacer();
    expect(F.map(f => f.h.estado)).toEqual(['acepto', 'acepto', 'acepto']);
  });
});
