// Despacho (vistas/mas.js) pinta lo que hay en M.despachos al momento de pintar, no lo que había cuando se importó el
// módulo. 2026-11-18: un admin en B abre con la copia local (que nunca trae despachos, calculo/cache.js) y los recibe
// con la carga de fondo, que reemplaza M.despachos (reemplazarDatos de estado.js); si Despacho ya se había cargado (la
// precarga en reposo lo trae), quedaba vacío hasta recargar. Sin navegador: el DOM es de mentira. Todo sintético.
import { describe, test, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ els: new Map(), M: { despachos: { filas: [], n: 0 } } }));
const el = id => {
  if (!h.els.has(id)) {
    h.els.set(id, { id, innerHTML: '', value: '', dataset: {}, addEventListener() {} });
  }
  return h.els.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => el(id) }));
vi.mock('../ui/store.js', () => ({ store: { get: () => null, set() {}, claves: () => [] } }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../estado.js', () => ({ M: h.M, B: {}, P: [], CFG: {}, CFG_DEF: {}, T: {}, YO: {}, CONF: { equipo: [] }, esAdmin: () => true,
  configGuardar: async () => ({}), cfgGuardar: async () => ({}), cfgEnRango: () => true, cfgRestablecer: () => {},
  cfgVolverAGuardada: () => {}, recalcER: () => {}, todasCampanas: () => [] }));
vi.mock('./formulas.js', () => ({ FORM_DEF: {}, FORM: {}, formDeLaBase: () => ({}), formEval: () => 0 }));
vi.mock('../datos/trabajo.js', () => ({ filasAlta: () => [], importarTrabajo: async () => ({}) }));
vi.mock('../datos/actividad.js', () => ({ vaciarActividad: async () => {}, leerActividad: async () => [], leerMiembros: async () => [] }));
vi.mock('./audiencia.js', () => ({ invalidarCachesER: () => {} }));
vi.mock('./creadores.js', () => ({ render: () => {} }));
vi.mock('./duelo.js', () => ({ abrirModal: () => {}, cerrarDuelo: () => {} }));
vi.mock('./home.js', () => ({ pintarHome: () => {} }));
vi.mock('./alta-editor.js', () => ({ manAPersona: () => ({}) }));
vi.mock('./scouting.js', () => ({ scPropuestas: () => [] }));
vi.mock('./usuarios.js', () => ({ pintarUsuarios: () => {} }));
vi.mock('./seguridad.js', () => ({ pintarSeguridad: () => {} }));

const fila = i => ({ nombre: `Persona ${i}`, comuna: 'Comuna A', producto: 'Caja', bultos: 1, hoja: 'H1', lote: null,
  metaid: null, handle: null });

describe('Despacho: pinta los despachos que hay al pintar', () => {
  test('con el módulo ya cargado y los despachos llegados después, la tabla los muestra', async () => {
    const { pintarDesp } = await import('./mas.js');
    // llega la carga de fondo: M.despachos es otro objeto (vaciarEn de reemplazarDatos)
    const filas = [fila(1), fila(2), fila(3)];
    h.M.despachos = { filas, n: 3, bultos: 3, cruzados: 0, rut_malos: 0, por_comuna: [['Comuna A', 3]],
      por_planilla: [['H1', 3]], por_producto: [['Caja', 3]], archivos: ['planilla.xlsx'] };
    pintarDesp();
    expect(el('despDe').innerHTML).toContain('3 filas de 1 planillas');
    expect((el('despBody').innerHTML.match(/<tr/g) || []).length).toBe(3);
  });

  test('pintada primero vacía (la copia local) y después con los despachos: encabezado y filtros al día', async () => {
    const { pintarDesp } = await import('./mas.js');
    ['despDe', 'despHoja', 'despComuna'].forEach(id => { el(id).dataset = {}; el(id).innerHTML = ''; });
    h.M.despachos = { filas: [], n: 0, archivos: [] };
    pintarDesp();
    expect(el('despDe').innerHTML).toContain('0 filas de 0 planillas');
    h.M.despachos = { filas: [fila(1), fila(2)], n: 2, bultos: 2, cruzados: 0, rut_malos: 0,
      por_comuna: [['Comuna A', 2]], por_planilla: [['H1', 2]], por_producto: [['Caja', 2]], archivos: ['planilla.xlsx'] };
    pintarDesp();
    expect(el('despDe').innerHTML).toContain('2 filas de 1 planillas');
    expect(el('despHoja').innerHTML).toContain('<option>H1</option>');
    expect(el('despComuna').innerHTML).toContain('<option>Comuna A</option>');
  });

  test('sin despachos (el equipo no los carga) pinta en cero sin romperse', async () => {
    const { pintarDesp } = await import('./mas.js');
    h.M.despachos = undefined;
    el('despDe').dataset = {};
    expect(() => pintarDesp()).not.toThrow();
    expect(el('despDe').innerHTML).toContain('0 filas de 0 planillas');
    expect(el('despBody').innerHTML).toBe('');
  });
});
