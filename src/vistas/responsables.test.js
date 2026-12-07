// BUG-6 (S117): "Quitar" un responsable con doble clic. El segundo clic llegaba con la fila todavía en memoria (el
// primero no había vuelto), pedía borrarla de nuevo y la base, que ya no la tenía, contestaba como una falta de
// permiso: la barra quedaba en un error falso. Con un Set de ids en curso (como QUITANDO de la campaña), el segundo
// clic no hace nada. Sin navegador: la base y el indicador de guardado son de mentira. Todo sintético.
import { describe, test, expect, vi, beforeAll } from 'vitest';

const h = vi.hoisted(() => ({ acciones: {}, borrados: [], guardados: [], avisos: [], T: { responsables: [], propuestas: [] },
  terminar: [] }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/avisos.js', () => ({ avisar: t => { h.avisos.push(t); } }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => { h.guardados.push('ok'); return { ok: true, valor }; },
  error => { h.guardados.push('error'); return { ok: false, error }; }) }));
vi.mock('../app/estado.js', () => ({ T: h.T, YO: { id: 'u-yo', rol: 'admin' }, todasCampanas: () => [] }));
vi.mock('../datos/responsables.js', () => ({
  leerEquipo: async () => [{ user_id: 'u-b', nombre: 'Persona B' }], olvidarEquipo: () => {}, agregarResponsable: async () => ({}),
  // la base: la primera vez borra cuando el test lo dice (h.terminar); la segunda, la fila ya no está y contesta como la
  // RLS, "sin permiso"
  quitarResponsable: id => { h.borrados.push(id);
    if (h.borrados.filter(x => x === id).length > 1)
      return Promise.reject(Object.assign(new Error('No tienes permiso para cambiar los responsables.'), { tipo: 'permiso' }));
    return new Promise(ok => { h.terminar.push(() => ok(null)); }); },
}));

let M;
beforeAll(async () => {
  vi.stubGlobal('document', { querySelectorAll: () => [], body: { addEventListener() {} }, activeElement: null });
  M = await import('./responsables.js');
  M.montarResponsables();
});

describe('BUG-6: doble clic en Quitar responsable', () => {
  test('el segundo clic no pide nada: un solo borrado, sin error', async () => {
    h.T.responsables.push({ id: 7, campana_id: 'c1', user_id: 'u-b' });
    const el = { dataset: { id: '7' } };
    h.acciones['resp-quitar'](el);
    h.acciones['resp-quitar'](el);
    h.terminar.splice(0).forEach(f => f());
    await vi.waitFor(() => expect(h.T.responsables).toEqual([]));
    expect(h.borrados).toEqual([7]);
    expect(h.guardados).toEqual(['ok']);
    expect(h.T.responsables).toEqual([]);
    expect(h.avisos).toHaveLength(1);
  });
  test('terminado el primero, se puede volver a quitar (otra fila)', async () => {
    h.T.responsables.push({ id: 8, campana_id: 'c1', user_id: 'u-b' });
    h.acciones['resp-quitar']({ dataset: { id: '8' } });
    h.terminar.splice(0).forEach(f => f());
    await vi.waitFor(() => expect(h.T.responsables).toEqual([]));
    expect(h.borrados).toEqual([7, 8]);
  });
});
