// "Publicaciones" de una campaña (S56) sin navegador: el DOM es de mentira (solo lo que se toca) y la base, funciones
// de mentira; las filas pasan por memoria.js y el adaptador de verdad. Personas, links y campañas sintéticos.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  P: [], PID: new Map(), base: [], acciones: {}, oyentes: {}, dom: new Map(), avisos: [], marcados: [], vueltas: [],
  campana: null, registrar: null, soltadas: [], hs: new Map(), marcar: null, editar: null, fallas: [], captura: null,
}));
const nodo = id => {
  if (!h.dom.has(id)) h.dom.set(id, { id, value: '', innerHTML: '', textContent: '', setAttribute() {},
    addEventListener: (tipo, f) => { h.oyentes[tipo] = f; }, querySelector: () => null });
  return h.dom.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => nodo(id) }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: (p, que) => Promise.resolve(p).then(valor => ({ ok: true, valor }),
  error => { h.fallas.push({ que, error }); return { ok: false, error }; }) }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../ui/esqueleto.js', () => ({ barra: () => '', esqueleto: () => '', errorBloque: () => '' }));
// el estado de la captura: el de verdad (no configurada), salvo que el test ponga otro en h.captura
vi.mock('../datos/captura.js', async original => {
  const m = await original();
  return { ...m, estadoCapturaGuardado: () => h.captura ?? m.estadoCapturaGuardado() };
});
vi.mock('./formulas.js', () => ({ formCalc: () => 0 }));
vi.mock('../datos/piezas.js', () => ({
  leerPiezas: async cid => h.base.filter(f => f.campana_id === cid).map(f => ({ ...f })),
  crearPiezas: async () => [], registrarPiezas: (...a) => h.registrar(...a),
  soltarPiezas: async previas => { h.soltadas.push(...previas); return previas.length; },
  editarPieza: async (id, cambios) => (h.editar ? h.editar(id, cambios) : {}), borrarPiezas: async ids => ids.length,
}));
// S102: la línea de captura de la campaña (solo admin) tiene su propio test (captura-campana.test.js)
vi.mock('./captura-campana.js', () => ({ capturaCampanaHTML: () => '', repintarCapturaCampana: () => {} }));
vi.mock('../app/estado.js', () => ({ CFG: {}, get P() { return h.P; }, get PID() { return h.PID; }, todasCampanas: () => [] }));

import { fijarFilas, filasActuales } from '../datos/memoria.js';
import { adaptar } from '../datos/adaptador.js';

const LINK = 'https://www.tiktok.com/@ficticia_1/video/7300000000000000001';
const pieza = (campana_id, o = {}) => ({ id: 7, persona_id: 'p1', campana_id, red: 'TIK_TOK', tipo: 'video',
  fecha: '2026-11-01', link: LINK, impresiones: 1000, alcance: 800, likes: 100, comentarios: 10, compartidos: 1,
  er: 0.1, emv: 5000, extra: {}, ...o });
/** Lo que trajo la carga: la pieza 7 sin campaña (la trajo el importador). */
const cargar = () => {
  const filas = { personas: [{ id: 'p1', usuario: 'ficticia_1', tramo: 'Nano', seg: 1000, origen: 'import', extra: {} },
    { id: 'p2', usuario: 'ficticia_2', tramo: 'Nano', seg: 1000, origen: 'import', extra: {} }],
    cuentas: [{ id: 1, persona_id: 'p1', red: 'TIK_TOK', usuario: 'ficticia_1', seg: 1000, extra: {} },
      { id: 2, persona_id: 'p2', red: 'TIK_TOK', usuario: 'ficticia_2', seg: 1000, extra: {} }],
    contactos: [], campanas: [], campana_creadores: [], despachos: [], ediciones: [], propuestas: [],
    config_equipo: [], piezas: [pieza(null)] };
  fijarFilas(filas);
  h.P = adaptar(filas).personas; h.PID = new Map(h.P.map(p => [p.id, p]));
};
const espera = ms => new Promise(r => setTimeout(r, ms));
/** Espera (hasta 2 s) a que se cumpla algo que corre sin que nadie lo espere (importar). */
const hasta = async cond => { for (let i = 0; i < 400 && !cond(); i++) await espera(5); expect(cond()).toBe(true); };
const LINK2 = 'https://www.tiktok.com/@ficticia_2/video/7300000000000000002';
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
  vi.stubGlobal('HTMLSelectElement', class {});
  vi.stubGlobal('HTMLInputElement', class { matches() { return false; } });
  V = await import('./publicaciones.js');
  V.montarPublicaciones({
    campana: () => h.campana,
    creadores: () => h.P.map(p => { if (!h.hs.has(p.id)) h.hs.set(p.id, {}); return { p, h: h.hs.get(p.id) }; }),
    marcarPublico: async (...a) => { h.marcados.push(a); return h.marcar ? h.marcar(...a) : { ok: true, antes: 'invitado' }; },
    volverEstado: async (...a) => { h.vueltas.push(a); },
    repintarCifras: () => {},
  });
});
beforeEach(() => {
  h.base.length = 0; h.avisos.length = 0; h.marcados.length = 0; h.vueltas.length = 0; h.soltadas.length = 0;
  h.fallas.length = 0; h.dom.clear(); h.hs.clear(); h.marcar = null; h.editar = null; h.captura = null;
  cargar();
});

describe('la nota de "Importar cifras"', () => {
  const nota = () => { h.campana = { id: 'cNota' }; return V.publicacionesHTML().match(/id="cvCsvNota">([^<]*)</)[1]; };
  it('sin captura automática dice que las cifras se escriben a mano', () => {
    expect(nota()).toContain('Las cifras se escriben a mano');
  });
  it('con la captura configurada y encendida, pero sin posts, también', () => {
    h.captura = { configurado: true, encendida: true, tipos: { posts: false } };
    expect(nota()).toContain('Las cifras se escriben a mano');
  });
  it('con la captura configurada, encendida y con posts, no lo dice', () => {
    h.captura = { configurado: true, encendida: true, tipos: { posts: true } };
    expect(nota()).toBe('Columnas: link, impresiones, alcance, likes, comentarios, compartidos.');
  });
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

/** Abre la campaña `cid` (la lee de la base de mentira). */
const abrir = async cid => { h.campana = { id: cid }; V.publicacionesHTML(); await espera(0); };
const enBaseDe = (cid, id, persona_id, link, o = {}) => ({ ...pieza(cid, { id, persona_id, link, extra: { origen: 'radar' } }), ...o });

describe('registrar no deja estados falsos (hv-1)', () => {
  it('si falla a mitad de camino, relee la campaña: lo que sí quedó se ve y su creador pasa a "Publicó"', async () => {
    await abrir('cF');
    await pegar(`${LINK}\n${LINK2}`);
    // el upsert creó la de p1 y después falló el PATCH de otra: registrarPiezas lanza
    h.registrar = async () => { h.base.push(enBaseDe('cF', 20, 'p1', LINK)); throw Object.assign(new Error('500'), { tipo: 'base' }); };
    await h.acciones['cv-pz-guardar']();
    expect(V.piezasDeCampana('cF').map(f => f.id)).toEqual([20]);
    expect(h.marcados).toEqual([['cF', 'p1']]);
    // lo pegado sigue, con la que ya quedó marcada como registrada: el botón ofrece guardar solo la que falta
    expect(nodo('cvPrev').innerHTML).toContain('Ya registrada');
    expect(nodo('cvPrev').innerHTML).toContain('Guardar 1 publicación');
  });

  it('las que ya estaban en la campaña y la pantalla no conocía se agregan a la tabla y su creador pasa a "Publicó"', async () => {
    await abrir('cY');
    await pegar(`${LINK}\n${LINK2}`);
    const vieja = enBaseDe('cY', 30, 'p1', LINK);
    h.registrar = async () => ({ creadas: [enBaseDe('cY', 31, 'p2', LINK2)], asignadas: [], previas: [], enOtra: [],
      yaAqui: 1, aqui: [vieja], ocultas: 0 });
    await h.acciones['cv-pz-guardar']();
    expect(V.piezasDeCampana('cY').map(f => f.id)).toEqual([30, 31]);
    expect(h.marcados.map(m => m[1]).sort()).toEqual(['p1', 'p2']);
    expect(h.avisos.at(-1).t).toBe('1 publicación guardada (1 ya estaba registrada)');
    // "Deshacer" borra solo la creada (la que ya estaba se queda) y vuelve los dos estados
    expect(await h.avisos.at(-1).o.deshacer()).toBe(true);
    expect(V.piezasDeCampana('cY').map(f => f.id)).toEqual([30]);
    expect(h.vueltas.map(v => v[1]).sort()).toEqual(['p1', 'p2']);
  });

  it('una que ya estaba y la pantalla ya conocía no vuelve a marcar a su creador', async () => {
    await abrir('cK');
    await pegar(`${LINK}\n${LINK2}`);
    const vieja = enBaseDe('cK', 32, 'p1', LINK);
    h.base.push(vieja);
    V.releerPiezas('cK'); await espera(0);   // otra persona la registró y la pantalla ya la leyó
    h.registrar = async () => ({ creadas: [enBaseDe('cK', 33, 'p2', LINK2)], asignadas: [], previas: [], enOtra: [],
      yaAqui: 1, aqui: [vieja], ocultas: 0 });
    await h.acciones['cv-pz-guardar']();
    expect(V.piezasDeCampana('cK').map(f => f.id)).toEqual([32, 33]);
    expect(h.marcados).toEqual([['cK', 'p2']]);
  });

  it('el aviso sale sin esperar los estados (que van en paralelo) y "Deshacer" espera a que terminen', async () => {
    await abrir('cP');
    await pegar(`${LINK}\n${LINK2}`);
    const responder = [];
    h.marcar = () => new Promise(r => responder.push(r));
    h.registrar = async () => ({ creadas: [enBaseDe('cP', 41, 'p1', LINK), enBaseDe('cP', 42, 'p2', LINK2)], asignadas: [],
      previas: [], enOtra: [], yaAqui: 0, aqui: [], ocultas: 0 });
    const guardado = h.acciones['cv-pz-guardar']();
    await hasta(() => h.avisos.length === 1);
    expect(h.avisos[0].t).toBe('2 publicaciones guardadas');
    expect(h.marcados).toHaveLength(2);          // los dos a la vez, sin esperar al primero
    const deshecho = h.avisos[0].o.deshacer();
    await espera(5);
    expect(h.vueltas).toEqual([]);               // todavía no: los estados no han vuelto
    responder.forEach(r => r({ ok: true, antes: 'acepto' }));
    expect(await deshecho).toBe(true);
    await guardado;
    expect(h.vueltas.map(v => v[2])).toEqual(['acepto', 'acepto']);
  });
});

describe('importar cifras no pierde filas en silencio (hv-2)', () => {
  const N = 67;
  const linkDe = i => `https://www.youtube.com/shorts/S56imp${i}`;
  const csv = () => 'link;impresiones;likes\n' + Array.from({ length: N }, (_, i) => `${linkDe(i)};${1000 + i};${i}`).join('\n') + '\n';
  const importarCsv = async texto => {
    const t = Object.assign(new globalThis.HTMLInputElement(), { id: 'cvCsv', value: 'x', files: [{ name: 'cifras.csv', text: async () => texto }] });
    h.oyentes.change({ target: t });
    await hasta(() => nodo('cvCsvRes').textContent !== '');
  };
  const prepararCampana = async cid => {
    for (let i = 0; i < N; i++) h.base.push(enBaseDe(cid, 100 + i, 'p1', linkDe(i), { impresiones: null, likes: null, er: null, emv: null }));
    await abrir(cid);
  };

  it('5 de 67 fallan: dice cuántas no se guardaron, nunca más de 6 a la vez, y deja el indicador en error', async () => {
    await prepararCampana('cI');
    let enCurso = 0, maximo = 0;
    const malas = new Set([103, 110, 120, 130, 140]);
    h.editar = async id => {
      enCurso++; maximo = Math.max(maximo, enCurso);
      await espera(1);
      enCurso--;
      if (malas.has(id)) throw Object.assign(new Error('Failed to fetch'), { tipo: 'red' });
      return {};
    };
    await importarCsv(csv());
    const res = nodo('cvCsvRes').textContent;
    expect(res).toContain('62 publicaciones actualizadas');
    expect(res).toContain('5 no se guardaron (sin conexión o error): vuelve a importar el mismo archivo');
    expect(res).toContain('youtube.com/shorts/S56imp3');
    expect(maximo).toBeLessThanOrEqual(6);
    // las que fallaron vuelven a sus cifras de antes
    expect(V.piezasDeCampana('cI').find(f => f.id === 103).impresiones).toBeNull();
    // el indicador termina en el error de red (aunque el último PATCH haya salido bien)
    expect(h.fallas.at(-1).error.tipo).toBe('red');
    // un solo aviso, con un solo Deshacer
    expect(h.avisos).toHaveLength(1);
    expect(h.avisos[0].t).toContain('5 no se guardaron');
    expect(typeof h.avisos[0].o.deshacer).toBe('function');
  });

  it('"Deshacer" vuelve las cifras de antes, sin pisar las que otra persona editó después', async () => {
    await prepararCampana('cD');
    const pedidos = [];
    h.editar = async (id, cambios) => { pedidos.push([id, cambios]); return {}; };
    await importarCsv(csv());
    expect(nodo('cvCsvRes').textContent).toContain('67 publicaciones actualizadas');
    expect(h.avisos).toHaveLength(1);
    const otra = V.piezasDeCampana('cD').find(f => f.id === 100);
    otra.impresiones = 9999;                       // la cambió otra persona (llegó en vivo)
    h.campana = { id: 'cOtra' };                    // y se abrió otra campaña
    pedidos.length = 0;
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(pedidos).toHaveLength(N - 1);
    expect(pedidos.map(p => p[0])).not.toContain(100);
    expect(pedidos[0][1]).toMatchObject({ impresiones: null, likes: null });
    expect(V.piezasDeCampana('cD').find(f => f.id === 101).impresiones).toBeNull();
    expect(otra.impresiones).toBe(9999);
  });

  it('si la vista se repinta mientras se importa, el resultado sigue a la vista (E2E s56 con la suite en paralelo)', async () => {
    await prepararCampana('cR');
    h.editar = async () => { await espera(1); return {}; };
    const t = Object.assign(new globalThis.HTMLInputElement(), { id: 'cvCsv', value: 'x', files: [{ name: 'cifras.csv', text: async () => csv() }] });
    h.oyentes.change({ target: t });
    await espera(5);
    h.dom.delete('cvCsvRes');                        // un cambio en vivo repintó la campaña: el párrafo es otro
    await hasta(() => nodo('cvCsvRes').textContent !== '');
    expect(nodo('cvCsvRes').textContent).toContain('67 publicaciones actualizadas');
    // y el próximo repintado lo vuelve a pintar
    expect(V.publicacionesHTML()).toContain('67 publicaciones actualizadas');
  });

  it('si al deshacer alguna no se guarda, devuelve que no se pudo y cuántas', async () => {
    await prepararCampana('cE');
    h.editar = async () => ({});
    await importarCsv(csv());
    h.editar = async id => { if (id < 102) throw Object.assign(new Error('Failed to fetch'), { tipo: 'red' }); return {}; };
    const r = await h.avisos[0].o.deshacer();
    expect(r).toMatchObject({ ok: false });
    expect(r.motivo).toContain('2 de 67');
  });
});

describe('borrar la última pieza de un creador en "Publicó" (hv-5)', () => {
  it('avisa que sigue como «Publicó» y ofrece volver a «Aceptó» (no lo cambia solo)', async () => {
    h.base.push(enBaseDe('cB', 50, 'p1', LINK));
    await abrir('cB');
    h.hs.set('p1', { estado: 'publico' });
    await h.acciones['cv-pz-borrar']({ dataset: { id: '50' } });
    const a = h.avisos.at(-1);
    expect(a.t).toBe('Publicación borrada. @ficticia_1 sigue como «Publicó»');
    expect(h.vueltas).toEqual([]);
    expect(a.o.accion.texto).toBe('Volver a Aceptó');
    expect(typeof a.o.deshacer).toBe('function');
    await a.o.accion.hacer();
    expect(h.vueltas).toEqual([['cB', 'p1', 'acepto']]);
  });

  it('si le quedan otras piezas en la campaña, o no estaba en «Publicó», el aviso es el de siempre', async () => {
    h.base.push(enBaseDe('cC', 60, 'p1', LINK), enBaseDe('cC', 61, 'p1', 'https://www.tiktok.com/@ficticia_1/video/7300000000000000009'),
      enBaseDe('cC', 62, 'p2', LINK2));
    await abrir('cC');
    h.hs.set('p1', { estado: 'publico' });
    h.hs.set('p2', { estado: 'acepto' });
    await h.acciones['cv-pz-borrar']({ dataset: { id: '60' } });
    expect(h.avisos.at(-1).t).toBe('Publicación borrada');
    expect(h.avisos.at(-1).o.accion).toBeFalsy();
    await h.acciones['cv-pz-borrar']({ dataset: { id: '62' } });
    expect(h.avisos.at(-1).t).toBe('Publicación borrada');
    expect(h.avisos.at(-1).o.accion).toBeFalsy();
  });
});
