// Pulido v5 · Deshacer "Agregar a campaña…" (la barra de los elegidos de Creadores, S83) sin navegador: la base es un
// datos/trabajo.js de mentira. Deshacer quita solo a quienes siguen como se agregaron (RPC quitar_agregados) y el
// aviso dice cuántos quedan y por qué. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ quitarAgregados: [], motivos: [], campanas: [], pid: new Map(), etiquetas: [] }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/avisos.js', () => ({ avisar: () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../ui/combobox.js', () => ({ combobox: () => ({}) }));
vi.mock('../ui/descargar.js', () => ({ descargar: () => {} }));
vi.mock('../datos/actividad.js', () => ({ registrar: () => {} }));
vi.mock('./alta-editor.js', () => ({ persDe: () => [], persDeFila: () => [], persTodas: () => [], persFijar: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../app/estado.js', () => ({ PID: h.pid, todasCampanas: () => h.campanas }));
vi.mock('../datos/trabajo.js', () => ({
  leerCampanaCreadores: async () => [],
  crearCampanaCreadores: async filas => filas.map(f => ({ campana_id: f.campana_id, persona_id: f.persona_id })),
  // la base quita o pone la etiqueta en las filas que no la tenían como se pide: aquí, todas cambian
  cambiarPersonalidadLote: async (ids, v, poner) => { h.etiquetas.push({ ids: [...ids], v, poner });
    return { cambiados: [...ids], filas: [] }; },
  quitarCreador: async () => { throw new Error('Deshacer "Agregar a campaña…" ya no usa quitarCreador'); },
  quitarAgregados: async (cid, ids) => { h.quitarAgregados.push({ cid, ids: [...ids] }); return h.motivos; },
}));

const { loteACampana, etiquetarLote } = await import('./lote.js');

const persona = id => ({ id, u: `sint_${id}`, redes: ['INSTA'], hist: [] });
beforeEach(() => {
  h.quitarAgregados.length = 0;
  h.campanas = [{ id: 'c1', nombre: 'Campaña Sintética', cliente: 'Marca', tipo: 'campana' }];
  h.pid.clear();
  ['p1', 'p2', 'p3'].forEach(id => h.pid.set(id, persona(id)));
});

describe('Agregar a campaña… y su Deshacer', () => {
  it('Deshacer usa quitar_agregados y saca de memoria solo a los que salieron', async () => {
    const r = await loteACampana('c1', [...h.pid.values()]);
    expect(r).toMatchObject({ ok: true, n: 3 });
    expect(h.pid.get('p1').hist.map(x => x.cid)).toEqual(['c1']);
    h.motivos = [{ persona_id: 'p1', motivo: null }, { persona_id: 'p2', motivo: null }, { persona_id: 'p3', motivo: 'no_esta' }];
    expect(await r.deshacer()).toBe(true);
    expect(h.quitarAgregados).toEqual([{ cid: 'c1', ids: ['p1', 'p2', 'p3'] }]);
    expect(['p1', 'p2', 'p3'].map(id => h.pid.get(id).hist.length)).toEqual([0, 0, 0]);
  });
  it('los que ya tienen trabajo quedan, y la nota dice cuántos y por qué', async () => {
    const r = await loteACampana('c1', [...h.pid.values()]);
    h.motivos = [{ persona_id: 'p1', motivo: null }, { persona_id: 'p2', motivo: 'responsable' }, { persona_id: 'p3', motivo: 'plan' }];
    expect(await r.deshacer()).toEqual({ ok: true,
      nota: 'Quedan 2 en la campaña: 1 con piezas comprometidas y 1 con responsable.' });
    expect(['p1', 'p2', 'p3'].map(id => h.pid.get(id).hist.length)).toEqual([0, 1, 1]);
  });
  it('si no salió ninguno, no se deshizo y dice por qué', async () => {
    const r = await loteACampana('c1', [...h.pid.values()]);
    h.motivos = ['p1', 'p2', 'p3'].map(id => ({ persona_id: id, motivo: 'publicaciones' }));
    expect(await r.deshacer()).toEqual({ ok: false, motivo: 'Quedan 3 en la campaña con publicaciones.' });
    expect(['p1', 'p2', 'p3'].map(id => h.pid.get(id).hist.length)).toEqual([1, 1, 1]);
  });
});

// C3 (v5.1, S108): las etiquetas de un creador fundido viven en la fila de cada plantilla. Quitar una en lote la saca de
// todas sus filas (la ficha las junta); ponerla va solo al id de la persona.
describe('C3: etiquetar en lote a un creador fundido', () => {
  beforeEach(() => {
    h.etiquetas.length = 0;
    const f = { ...persona('f1'), ids: ['f1', 'f2'], fundida: 2 };
    h.pid.set('f1', f); h.pid.set('f2', f);
  });
  it('quitar va a todas sus filas y el aviso cuenta personas, no filas', async () => {
    const r = await etiquetarLote(['f1', 'p1'], 'Serio', false);
    expect(h.etiquetas[0].ids).toEqual(['f1', 'f2', 'p1']);
    expect(r).toMatchObject({ ok: true, n: 2 });
    await r.deshacer();
    expect(h.etiquetas[1]).toEqual({ ids: ['f1', 'f2', 'p1'], v: 'Serio', poner: true });
  });
  it('poner va solo al id de la persona', async () => {
    await etiquetarLote(['f1'], 'Serio', true);
    expect(h.etiquetas[0].ids).toEqual(['f1']);
  });
});
