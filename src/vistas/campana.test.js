// La vista de una campaña (S38, solo en B) sin navegador: el DOM es de mentira (solo lo que tocan las acciones) y
// la base, un editarCampana de mentira que contesta en el próximo tick. Todo sintético.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ acciones: {}, campanas: [], editar: [], avisos: [], fallar: false, P: [], guardados: [], pub: null,
  sonidos: [], foco: [], aLaVista: false }));
// la vista de la campaña está oculta salvo que el test diga que se ve (h.aLaVista); el foco anota a quién va
const el = id => ({ hidden: false, innerHTML: '', classList: { contains: c => !(c === 'oculto' && h.aLaVista), add() {}, remove() {},
  toggle() {} }, addEventListener() {}, setAttribute() {}, focus() { h.foco.push(id); }, querySelector: () => null,
  querySelectorAll: () => [] });
vi.mock('../ui/dom.js', () => ({ $: id => el(id) }));
vi.mock('../ui/sonido.js', () => ({ sfx: s => { h.sonidos.push(s); } }));
vi.mock('../ui/navegacion.js', () => ({ irA: async () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/copiar.js', () => ({ copiarBtn: () => {} }));
// anota qué se guardó y de qué registro (`id`): con él, el indicador cuenta aparte la falla de cada uno
vi.mock('../ui/guardado.js', () => ({ guardando: (p, que, o) => {
  h.guardados.push({ que, id: o?.id });
  return p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error }));
} }));
vi.mock('../ui/esqueleto.js', () => ({ barra: () => '', esqueleto: () => '', errorBloque: () => '' }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../app/estado.js', () => ({
  P: h.P, T: { plan: [] }, todasCampanas: () => h.campanas,
  cpsCambiar: c => { const x = h.campanas.find(y => y.id === c.id); if (x) Object.assign(x, c); },
}));
vi.mock('../datos/trabajo.js', () => ({
  guardarEstadoCreador: async () => [], marcarPaso: async () => ({}),
  // Como la base: exige la versión leída; si no calza, conflicto.
  editarCampana: (id, cambios, version) => {
    h.editar.push({ id, cambios, version });
    return new Promise((ok, mal) => setTimeout(() => {
      const c = h.campanas.find(x => x.id === id);
      if (h.fallar || c.version !== version) mal(Object.assign(new Error('Alguien más editó esta campaña.'), { tipo: 'conflicto' }));
      else ok({ ...c, ...cambios, version: version + 1 });
    }, 0));
  },
}));
vi.mock('./alertas.js', () => ({ pasosLeidos: () => [], repintarAlertas: () => {}, estadoPasos: () => 'ok' }));
vi.mock('./publicaciones.js', () => ({ publicacionesHTML: () => '', montarPublicaciones: o => { h.pub = o; }, releerPiezas: () => {} }));
vi.mock('./formulario-creador.js', () => ({ abrirFormularioCreador: async () => {}, montarFormularioCreador: () => {} }));
vi.mock('./campanas.js', () => ({ briefDeCampana: () => '', editarCampanaB: async () => {} }));
// S95: "Descargar envíos" tiene su propio módulo (vistas/envios.test.js); acá, que el botón lo llame y avise
vi.mock('./envios.js', () => ({ descargarEnvios: async c => { h.envios = (h.envios || 0) + 1; return h.envios > 1
  ? { ok: false, texto: 'Nadie ha aceptado con sus datos todavía: no hay envíos que descargar.' }
  : { ok: true, n: 2, texto: `Envíos descargados: 2 creadores (${c.id}).` }; } }));
vi.mock('./creadores.js', () => ({ armarEnCampana: async () => {} }));
vi.mock('./responsables.js', () => ({ responsablesHTML: () => '' }));
vi.mock('./favoritos.js', () => ({ botonFavorito: () => '', anotarReciente: () => {} }));   // S91
// S86: el Historial de la campaña no se prueba acá
vi.mock('./historial.js', () => ({ montarHistorial: () => {}, enfocarNota: () => {}, cuentaDe: () => 0 }));
vi.mock('./cruce.js', () => ({ cruceHTML: () => '', repintarCruce: () => {}, montarCruce: () => {} }));   // S94
vi.mock('./plan.js', () => ({ planHTML: () => '', montarPlan: () => {}, releerPlan: async () => {}, cerrarPlan: () => {}, trasPintarPlan: () => {} }));
// S84: el lote de la campaña tiene su propio módulo (con la barra de S83, que trae la ficha): acá no se prueba
vi.mock('./campana-lote.js', () => ({ montarLoteCampana: () => ({ verTodos() {} }), filasVisibles: () => [],
  soloMiosOn: () => false, celdaSel: () => '', celdaResp: () => '', herramientasHTML: () => '', sinMiosHTML: () => '',
  pintarLote: () => {}, limpiarLote: () => {}, moverLote: async () => {}, elegidosLote: () => new Set(), equipoLote: () => [] }));
// S93: el tablero tiene su propio módulo (vistas/tablero.test.js); acá se ve la tabla
vi.mock('./tablero.js', () => ({ montarTablero: () => {}, modoActual: () => 'tabla', modoTablero: () => false,
  selectorModoHTML: () => '', tableroDeCampana: () => '', repintarTablero: () => {}, trasPintarTablero: () => {},
  limpiarTablero: () => {}, pintandoCampana: pintar => pintar() }));

let V;
beforeAll(async () => {
  vi.stubGlobal('document', { addEventListener() {}, activeElement: null });
  vi.stubGlobal('requestAnimationFrame', f => setTimeout(f, 0));
  vi.stubGlobal('CSS', { escape: s => s });
  V = await import('./campana.js');
  V.montarCampana();
});
beforeEach(() => {
  h.campanas.length = 0; h.editar.length = 0; h.avisos.length = 0; h.fallar = false; h.P.length = 0; h.guardados.length = 0;
  h.sonidos.length = 0; h.foco.length = 0; h.aLaVista = false;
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

describe('Archivar y cerrar con la vista abierta: el sonido y a dónde va el foco', () => {
  const tras = async (accion, campana = {}) => {
    Object.assign(h.campanas[0], campana);
    await V.abrirCampanaVista('c1');
    h.aLaVista = true; h.sonidos.length = 0; h.foco.length = 0;
    await accion();
    await esperar(); await esperar();   // el guardado y, después, el foco (va en el cuadro siguiente)
    return { sonidos: [...h.sonidos], foco: h.foco.at(-1) };
  };
  it('archivar suena "menos" y deja el foco en Desarchivar; desarchivar, "mas" y en Archivar', async () => {
    expect(await tras(() => h.acciones['cv-archivar-si']())).toEqual({ sonidos: ['menos'], foco: 'cvDesarchivar' });
    expect(await tras(() => h.avisos[0].o.deshacer())).toEqual({ sonidos: ['mas'], foco: 'cvArchivar' });
  });
  it('cerrar suena "listo" y deja el foco en Reabrir; reabrir, "mas" y en Cerrar', async () => {
    expect(await tras(() => h.acciones['cv-cerrar']())).toEqual({ sonidos: ['listo'], foco: 'cvReabrir' });
    expect(await tras(() => h.acciones['cv-reabrir'](), { cerrada: true })).toEqual({ sonidos: ['mas'], foco: 'cvCerrar' });
  });
  it('si la base no acepta, suena "nada" y no se mueve el foco', async () => {
    h.fallar = true;
    expect(await tras(() => V.cerrarCampanaConAviso('c1', true))).toEqual({ sonidos: ['nada'], foco: undefined });
    expect(await tras(() => h.acciones['cv-archivar-si']())).toEqual({ sonidos: ['nada'], foco: undefined });
  });
});

describe('Cerrar campaña (2026-11-18)', () => {
  it('cierra con extra.cerrada, avisa "Campaña cerrada" con Deshacer, y un doble toque guarda una sola vez', async () => {
    await V.abrirCampanaVista('c1');
    h.acciones['cv-cerrar']();
    h.acciones['cv-cerrar']();               // el segundo toque, mientras el primero se guarda
    await esperar();
    expect(h.editar).toEqual([{ id: 'c1', cambios: { extra: { cerrada: true } }, version: 1 }]);
    expect(h.campanas[0].extra).toEqual({ cerrada: true });
    expect(h.avisos.map(a => a.t)).toEqual(['Campaña cerrada: Campaña sintética']);
    expect(h.avisos[0].o.que).toBe('cerrar «Campaña sintética»');
  });
  it('Deshacer la reabre con la versión nueva', async () => {
    await V.abrirCampanaVista('c1');
    h.acciones['cv-cerrar']();
    await esperar();
    h.campanas[0].cerrada = true;            // lo que deja el adaptador (sube extra a la campaña)
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.editar[1]).toEqual({ id: 'c1', cambios: { extra: { cerrada: false } }, version: 2 });
  });
  it('"Reabrir" en una cerrada: avisa "Campaña reabierta" y su Deshacer la vuelve a cerrar', async () => {
    h.campanas[0].cerrada = true;
    await V.abrirCampanaVista('c1');
    h.acciones['cv-reabrir']();
    await esperar();
    expect(h.editar).toEqual([{ id: 'c1', cambios: { extra: { cerrada: false } }, version: 1 }]);
    expect(h.avisos.map(a => [a.t, a.o.que])).toEqual([['Campaña reabierta: Campaña sintética', 'reabrir «Campaña sintética»']]);
  });
  it('una importada (del export de Lefty) no se cierra a mano: se cierra sola con sus resultados', async () => {
    h.campanas[0].origen = 'base';
    expect(await V.cerrarCampanaConAviso('c1', true)).toBe(false);
    expect(h.editar).toHaveLength(0);
  });
  it('si la base no acepta (otra persona la editó), no avisa nada', async () => {
    await V.abrirCampanaVista('c1');
    h.fallar = true;
    expect(await V.cerrarCampanaConAviso('c1', true)).toBe(false);
    expect(h.editar).toHaveLength(1);
    expect(h.avisos).toHaveLength(0);
    expect(h.campanas[0].extra).toBeUndefined();
  });
});

// Mejoras (2026-11-18): el indicador de guardado cuenta cada falla por `que` y por registro. Si el estado de dos
// creadores no se guarda y después uno sí, el otro sigue sin guardar (y cerrar la pestaña sigue preguntando).
describe('el estado de cada creador, con su registro', () => {
  it('cada uno se guarda con un id propio de la campaña y el creador', async () => {
    h.P.push({ id: 'p1', u: 'uno', cuentas: [], hist: [{ cid: 'c1' }] }, { id: 'p2', u: 'dos', cuentas: [], hist: [{ cid: 'c1' }] });
    await h.pub.volverEstado('c1', 'p1', 'publico');
    await h.pub.volverEstado('c1', 'p2', 'publico');
    const ids = h.guardados.filter(g => g.que === 'el estado').map(g => g.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe('Descargar envíos (S95)', () => {
  it('baja el Excel de la campaña a la vista y avisa cuántos; sin envíos, avisa por qué', async () => {
    await V.abrirCampanaVista('c1');
    const boton = { dataset: {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, textContent: 'Descargar envíos' };
    await h.acciones['cv-envios'](boton);
    await h.acciones['cv-envios'](boton);
    expect(h.avisos.map(a => a.t)).toEqual(['Envíos descargados: 2 creadores (c1).',
      'Nadie ha aceptado con sus datos todavía: no hay envíos que descargar.']);
  });
});
