// El lote de la campaña (S84) sin navegador: la barra y la selección son de mentira; la base, un datos/trabajo.js de
// mentira. Revisión v5: Deshacer "Asignar a…" en varias llamadas (una por responsable de antes) deja la memoria como
// quedó la base aunque una llamada falle a medio camino. Todo sintético.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ barra: null, llamadas: [], fallarCon: null, resp: new Map() }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/avisos.js', () => ({ avisar: () => {} }));
vi.mock('../ui/version.js', () => ({ esB: () => true }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../ui/seleccion.js', () => ({ casillaSel: () => '',
  montarSeleccion: () => ({ sincronizar() {}, sel: () => new Set(), tiene: () => false, limpiar() {}, fijar() {}, marcar() {} }) }));
vi.mock('./lote.js', () => ({ montarBarraLote: (_el, cfg) => { h.barra = cfg; return { pintar() {}, cerrarPanel() {} }; } }));
vi.mock('../estado.js', () => ({ YO: { id: 'u-a' }, PID: new Map() }));
vi.mock('../datos/responsables.js', () => ({ leerEquipo: async () => [], equipoYaLeido: () => [] }));
vi.mock('../datos/trabajo.js', () => ({
  guardarEstadoCreadores: async () => ({ cambios: [] }), quitarCreador: async () => [], restaurarCreadores: async () => {},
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
beforeAll(async () => {
  vi.stubGlobal('document', { getElementById: () => null, activeElement: null });
  vi.stubGlobal('HTMLInputElement', class {});
  vi.stubGlobal('HTMLSelectElement', class {});
  const V = await import('./campana-lote.js');
  V.montarLoteCampana({ campana: () => CAMP, creadores: () => F, visible: () => true, repintar: () => {} },
    { contenedor: /** @type {any} */ ({ addEventListener() {} }), barra: /** @type {any} */ ({}) });
});
beforeEach(() => {
  F = filas();
  h.llamadas.length = 0; h.fallarCon = null;
  h.resp = new Map([['p1', 'u-a'], ['p2', 'u-a'], ['p3', 'u-b']]);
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
