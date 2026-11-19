// Pulido v5 · Deshacer "Agregar a campaña…" (la barra de los elegidos de Creadores, S83) sin navegador: la base es un
// datos/trabajo.js de mentira. Deshacer quita solo a quienes siguen como se agregaron (RPC quitar_agregados) y el
// aviso dice cuántos quedan y por qué. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ quitarAgregados: [], motivos: [], campanas: [], pid: new Map() }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/avisos.js', () => ({ avisar: () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../ui/combobox.js', () => ({ combobox: () => ({}) }));
vi.mock('../ui/descargar.js', () => ({ descargar: () => {} }));
vi.mock('../datos/actividad.js', () => ({ registrar: () => {} }));
vi.mock('./alta-editor.js', () => ({ persDe: () => [], persTodas: () => [], persFijar: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../estado.js', () => ({ PID: h.pid, todasCampanas: () => h.campanas }));
vi.mock('../datos/trabajo.js', () => ({
  leerCampanaCreadores: async () => [],
  crearCampanaCreadores: async filas => filas.map(f => ({ campana_id: f.campana_id, persona_id: f.persona_id })),
  cambiarPersonalidadLote: async () => [],
  quitarCreador: async () => { throw new Error('Deshacer "Agregar a campaña…" ya no usa quitarCreador'); },
  quitarAgregados: async (cid, ids) => { h.quitarAgregados.push({ cid, ids: [...ids] }); return h.motivos; },
}));

const { loteACampana } = await import('./lote.js');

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
