// Scouting sin navegador: el DOM es de mentira (todo nodo acepta lo que la vista le escribe) y la base, funciones de
// mentira con versión, como la de verdad. Creadores y propuestas sintéticos.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ P: [], PID: new Map(), T: { propuestas: [] }, clic: null, avisos: [], guardados: [], base: new Map() }));
const nodo = () => new Proxy({ value: '', checked: false, dataset: {}, classList: { add() {}, remove() {}, toggle() {} } }, {
  get: (t, k) => (k in t ? t[k] : () => null),
});
vi.mock('../ui/dom.js', () => ({ $: () => nodo() }));
vi.mock('../ui/copiar.js', () => ({ copiarBtn: async () => {} }));
vi.mock('../ui/fotos.js', () => ({ imgFoto: () => '' }));
vi.mock('../ui/guardado.js', () => ({
  guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })),
  conPausa: (f, ms) => {
    let reloj = null, args = null;
    const correr = () => { reloj = null; const a = args; args = null; return f(...a); };
    return { programar: (...a) => { args = a; clearTimeout(reloj); reloj = setTimeout(correr, ms); },
      ya: () => { if (!reloj) return undefined; clearTimeout(reloj); return correr(); } };
  },
}));
vi.mock('../ui/modal.js', () => ({ cabeceraModal: () => '' }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/version.js', () => ({ esB: () => true }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../datos/trabajo.js', () => ({
  crearPropuestas: async () => [], leerPropuesta: async () => ({}),
  // Como la base: exige la versión leída y devuelve la fila con la versión siguiente.
  guardarPropuesta: async (id, version, cambios) => {
    h.guardados.push({ id, version, cambios });
    const x = h.base.get(id);
    if (x.version !== version) throw Object.assign(new Error('Alguien más editó esta propuesta.'), { tipo: 'conflicto' });
    Object.assign(x, cambios, { version: version + 1 });
    return { ...x };
  },
}));
vi.mock('../estado.js', () => ({ get P() { return h.P; }, get PID() { return h.PID; }, CFG: { emv_imp: 1 },
  get T() { return h.T; }, YO: { id: 'u-yo' }, alcEsp: () => 0, fundirPorId: () => {}, esAdmin: () => false }));
vi.mock('./duelo.js', () => ({ cerrarDuelo: () => {} }));
vi.mock('./alta-editor.js', () => ({ persDe: () => [] }));
vi.mock('./lista-cliente.js', () => ({ pintarListaCliente: () => {} }));
vi.mock('./responsables.js', () => ({ pintarResponsables: () => {} }));

const persona = id => ({ id, u: `ficticia_${id}`, ini: 'FI', seg: 1000, tramo: 'Nano', tier: 'bronce', redes: ['INSTA'] });
const propuesta = (id, seleccion) => ({ id, version: 1, nombre: `Cliente ${id}`, brief: { cli: `Cliente ${id}` }, seleccion });
/** Abre una propuesta como lo haría la lista (una copia en memoria; la "base" guarda la suya). */
const abrir = x => { h.base.set(x.id, { ...x, seleccion: [...x.seleccion] }); V.scAbrirPropuesta(x); return x; };
/** El "−" de la fila de un creador en la propuesta abierta. */
const sacar = id => h.clic({ target: { closest: s => (s === '[data-scq]' ? { dataset: { scq: id } } : null) } });

let V;
beforeAll(async () => {
  vi.stubGlobal('document', {
    addEventListener() {}, querySelectorAll: () => [],
    body: { addEventListener: (tipo, f) => { if (tipo === 'click') h.clic = f; } },
  });
  vi.stubGlobal('window', { print() {} });
  V = await import('./scouting.js');
  V.montarScouting();
});
beforeEach(async () => {
  await V.scGuardarYa();                       // lo que quedó programado del test anterior
  h.avisos.length = 0; h.guardados.length = 0; h.base.clear();
  h.P = ['p1', 'p2', 'p3'].map(persona); h.PID = new Map(h.P.map(p => [p.id, p]));
});

describe('"Deshacer" de sacar de la propuesta (bug #15)', () => {
  it('con la misma propuesta abierta, vuelve a ponerlo en su lugar', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    sacar('p1');
    expect(V.SC_SEL).toEqual(['p2']);
    expect(await h.avisos.at(-1).o.deshacer()).not.toBe(false);
    expect(V.SC_SEL).toEqual(['p1', 'p2']);
  });

  it('con otra propuesta abierta, vuelve a la de origen y no entra a la que está a la vista', async () => {
    const a = abrir(propuesta(1, ['p1', 'p2']));
    sacar('p1');
    abrir(propuesta(2, ['p3']));               // abrir otra guarda la primera ya (sin p1)
    await V.scGuardarYa();
    expect(h.base.get(1).seleccion).toEqual(['p2']);
    expect(await h.avisos.at(-1).o.deshacer()).toBe(true);
    await V.scGuardarYa();
    expect(V.SC_SEL).toEqual(['p3']);
    expect(h.base.get(2).seleccion).toEqual(['p3']);
    expect(h.base.get(1).seleccion).toEqual(['p1', 'p2']);
    expect(a.seleccion).toEqual(['p1', 'p2']);   // la de memoria queda con la versión nueva, sin chocar después
    expect(a.version).toBe(h.base.get(1).version);
  });
});
