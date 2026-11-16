// "Publicaciones" de una campaña (S56) sin navegador: el DOM es de mentira (solo lo que se toca) y la base, funciones
// de mentira; las filas pasan por memoria.js y el adaptador de verdad. Personas, links y campañas sintéticos.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  P: [], PID: new Map(), base: [], acciones: {}, oyentes: {}, dom: new Map(), avisos: [], marcados: [], vueltas: [],
  campana: null, registrar: null, soltadas: [],
}));
const nodo = id => {
  if (!h.dom.has(id)) h.dom.set(id, { id, value: '', innerHTML: '', textContent: '', setAttribute() {},
    addEventListener: (tipo, f) => { h.oyentes[tipo] = f; }, querySelector: () => null });
  return h.dom.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => nodo(id) }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../ui/esqueleto.js', () => ({ barra: () => '', esqueleto: () => '', errorBloque: () => '' }));
vi.mock('../datos/fuentes/fuente.js', () => ({ fuenteActiva: () => ({ nombre: 'manual' }) }));
vi.mock('./formulas.js', () => ({ formCalc: () => 0 }));
vi.mock('../datos/piezas.js', () => ({
  leerPiezas: async cid => h.base.filter(f => f.campana_id === cid).map(f => ({ ...f })),
  crearPiezas: async () => [], registrarPiezas: (...a) => h.registrar(...a),
  soltarPiezas: async previas => { h.soltadas.push(...previas); return previas.length; },
  editarPieza: async () => ({}), borrarPiezas: async () => 0,
}));
vi.mock('../estado.js', () => ({ CFG: {}, get P() { return h.P; }, get PID() { return h.PID; }, todasCampanas: () => [] }));

import { fijarFilas, filasActuales } from '../datos/memoria.js';
import { adaptar } from '../datos/adaptador.js';

const LINK = 'https://www.tiktok.com/@ficticia_1/video/7300000000000000001';
const pieza = (campana_id, o = {}) => ({ id: 7, persona_id: 'p1', campana_id, red: 'TIK_TOK', tipo: 'video',
  fecha: '2026-11-01', link: LINK, impresiones: 1000, alcance: 800, likes: 100, comentarios: 10, compartidos: 1,
  er: 0.1, emv: 5000, extra: {}, ...o });
/** Lo que trajo la carga: la pieza 7 sin campaña (la trajo el importador). */
const cargar = () => {
  const filas = { personas: [{ id: 'p1', usuario: 'ficticia_1', tramo: 'Nano', seg: 1000, origen: 'import', extra: {} }],
    cuentas: [{ id: 1, persona_id: 'p1', red: 'TIK_TOK', usuario: 'ficticia_1', seg: 1000, extra: {} }],
    contactos: [], campanas: [], campana_creadores: [], despachos: [], ediciones: [], propuestas: [],
    config_equipo: [], piezas: [pieza(null)] };
  fijarFilas(filas);
  h.P = adaptar(filas).personas; h.PID = new Map(h.P.map(p => [p.id, p]));
};
const espera = ms => new Promise(r => setTimeout(r, ms));
/** Pega el texto en el campo de links de la campaña a la vista y espera a que se reconozca. */
const pegar = async texto => {
  const t = Object.assign(new globalThis.HTMLTextAreaElement(), { id: 'cvLinks', value: texto });
  h.oyentes.input({ target: t });
  await espera(150);
};
const vecesEnCrudas = () => filasActuales().piezas.filter(f => f.id === 7);
const vecesEnTop = () => h.PID.get('p1').top_posts.filter(t => t.link === LINK);

let V;
beforeAll(async () => {
  vi.stubGlobal('window', { setTimeout });
  vi.stubGlobal('HTMLTextAreaElement', class {});
  V = await import('./publicaciones.js');
  V.montarPublicaciones({
    campana: () => h.campana,
    creadores: () => h.P.map(p => ({ p, h: {} })),
    marcarPublico: async (...a) => { h.marcados.push(a); return { ok: true, antes: 'invitado' }; },
    volverEstado: async (...a) => { h.vueltas.push(a); },
    repintarCifras: () => {},
  });
});
beforeEach(() => {
  h.base.length = 0; h.avisos.length = 0; h.marcados.length = 0; h.vueltas.length = 0; h.soltadas.length = 0;
  h.dom.clear();
  cargar();
});

describe('una pieza que venía sin campaña (bug #14)', () => {
  it('al asignarla a la campaña queda una sola vez en las filas crudas y en p.top_posts', async () => {
    h.campana = { id: 'c14' };
    V.publicacionesHTML();                       // primera lectura: la campaña no tiene piezas
    await espera(0);
    await pegar(LINK);
    h.registrar = async () => ({ creadas: [], asignadas: [pieza('c14', { extra: { origen: 'radar' } })],
      previas: [{ id: 7, extra: {} }], enOtra: [], yaAqui: 0, ocultas: 0 });
    await h.acciones['cv-pz-guardar']();
    expect(vecesEnCrudas()).toHaveLength(1);
    expect(vecesEnCrudas()[0].campana_id).toBe('c14');
    expect(vecesEnTop().map(t => t.cid)).toEqual(['c14']);
    // y un rearmado desde las filas (un cambio en vivo) tampoco la duplica
    expect(adaptar(filasActuales()).personas[0].top_posts).toHaveLength(1);
  });

  it('"Deshacer" la deja otra vez sin campaña, una sola vez', async () => {
    h.campana = { id: 'c14b' };
    V.publicacionesHTML();
    await espera(0);
    await pegar(LINK);
    h.registrar = async () => ({ creadas: [], asignadas: [pieza('c14b', { extra: { origen: 'radar' } })],
      previas: [{ id: 7, extra: {} }], enOtra: [], yaAqui: 0, ocultas: 0 });
    await h.acciones['cv-pz-guardar']();
    expect(await h.avisos.at(-1).o.deshacer()).toBe(true);
    expect(h.soltadas).toEqual([{ id: 7, extra: {} }]);
    expect(vecesEnCrudas().map(f => f.campana_id)).toEqual([null]);
    expect(vecesEnTop().map(t => t.cid)).toEqual([null]);
  });
});

describe('lo que llega tarde va a la campaña donde se guardó (bug #15)', () => {
  it('si mientras se guarda se abre otra campaña, "Publicó" se marca en la de origen y lo pegado en la otra queda', async () => {
    h.campana = { id: 'cA' };
    V.publicacionesHTML();
    await espera(0);
    await pegar(LINK);
    let responder;
    h.registrar = () => new Promise(r => { responder = r; });
    const guardado = h.acciones['cv-pz-guardar']();
    // la red está lenta: se abre la campaña B y se pega algo ahí
    h.campana = { id: 'cB' };
    nodo('cvLinks').value = 'https://www.tiktok.com/@otra_cuenta/video/7300000000000000002';
    responder({ creadas: [pieza('cA', { extra: { origen: 'radar' } })], asignadas: [], previas: [], enOtra: [],
      yaAqui: 0, ocultas: 0 });
    await guardado;
    expect(h.marcados).toEqual([['cA', 'p1']]);
    expect(nodo('cvLinks').value).toContain('otra_cuenta');
    expect(V.piezasDeCampana('cA').map(f => f.id)).toEqual([7]);
    // "Deshacer" con la campaña B a la vista vuelve el estado en la de origen
    await h.avisos.at(-1).o.deshacer();
    expect(h.vueltas).toEqual([['cA', 'p1', 'invitado']]);
  });
});
