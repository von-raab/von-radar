// La vista de una campaña (S38, solo en B) sin navegador: el DOM es de mentira (solo lo que tocan las acciones) y
// la base, un editarCampana de mentira que contesta en el próximo tick. Todo sintético.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ acciones: {}, campanas: [], editar: [], avisos: [] }));
const el = () => ({ hidden: false, innerHTML: '', classList: { contains: () => true, add() {}, remove() {}, toggle() {} },
  addEventListener() {}, setAttribute() {}, focus() {}, querySelector: () => null, querySelectorAll: () => [] });
vi.mock('../ui/dom.js', () => ({ $: () => el() }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/navegacion.js', () => ({ irA: async () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/version.js', () => ({ esB: () => true }));
vi.mock('../ui/copiar.js', () => ({ copiarBtn: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../ui/esqueleto.js', () => ({ barra: () => '', esqueleto: () => '', errorBloque: () => '' }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../estado.js', () => ({
  P: [], todasCampanas: () => h.campanas,
  cpsCambiar: c => { const x = h.campanas.find(y => y.id === c.id); if (x) Object.assign(x, c); },
}));
vi.mock('../datos/trabajo.js', () => ({
  guardarEstadoCreador: async () => [], marcarPaso: async () => ({}),
  // Como la base: exige la versión leída; si no calza, conflicto.
  editarCampana: (id, cambios, version) => {
    h.editar.push({ id, cambios, version });
    return new Promise((ok, mal) => setTimeout(() => {
      const c = h.campanas.find(x => x.id === id);
      if (c.version !== version) mal(Object.assign(new Error('Alguien más editó esta campaña.'), { tipo: 'conflicto' }));
      else ok({ ...c, ...cambios, version: version + 1 });
    }, 0));
  },
}));
vi.mock('./alertas.js', () => ({ pasosLeidos: () => [], repintarAlertas: () => {}, estadoPasos: () => 'ok' }));
vi.mock('./publicaciones.js', () => ({ publicacionesHTML: () => '', montarPublicaciones: () => {}, releerPiezas: () => {} }));
vi.mock('./formulario-creador.js', () => ({ abrirFormularioCreador: async () => {}, montarFormularioCreador: () => {},
  cerrarFormularioCreador: () => {} }));
vi.mock('./campanas.js', () => ({ briefDeCampana: () => '', editarCampanaB: async () => {} }));
vi.mock('./creadores.js', () => ({ armarEnCampana: async () => {} }));
vi.mock('./responsables.js', () => ({ responsablesHTML: () => '' }));

let V;
beforeAll(async () => {
  vi.stubGlobal('document', { addEventListener() {}, activeElement: null });
  vi.stubGlobal('requestAnimationFrame', f => setTimeout(f, 0));
  V = await import('./campana.js');
  V.montarCampana();
});
beforeEach(() => {
  h.campanas.length = 0; h.editar.length = 0; h.avisos.length = 0;
  h.campanas.push({ id: 'c1', nombre: 'Campaña sintética', tipo: 'campana', origen: 'radar', version: 1, archivada_en: null });
});
const esperar = () => new Promise(r => setTimeout(r, 5));

describe('Archivar (S68)', () => {
  it('un doble toque en "Archivar" de la confirmación guarda una sola vez y no avisa un conflicto', async () => {
    await V.abrirCampanaVista('c1');
    h.acciones['cv-archivar-si']();
    h.acciones['cv-archivar-si']();          // el segundo toque, mientras el primero se guarda
    await esperar();
    expect(h.editar).toHaveLength(1);
    expect(h.campanas[0].archivada_en).toBeTruthy();
    expect(h.avisos.map(a => a.t)).toEqual(['Campaña archivada: Campaña sintética']);
  });
  it('terminado el guardado, Deshacer sí desarchiva', async () => {
    await V.abrirCampanaVista('c1');
    h.acciones['cv-archivar-si']();
    await esperar();
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.editar).toHaveLength(2);
    expect(h.campanas[0].archivada_en).toBeNull();
  });
});
