// Mejoras (contactos a pedido): en B la carga ya no trae el teléfono, el RUT ni la dirección de nadie, así que la
// "Salud de la base" de Auditoría (vistas/mas.js) los cuenta con la base al pintarse (contarConDato: count=exact, sin
// filas), con lo editado por el equipo sumado una vez. En A, como siempre, de lo que hay en memoria. Sin navegador: el
// DOM es de mentira. Todo sintético.
import { describe, test, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ els: new Map(), b: true, llamadas: [], responder: null,
  P: [], M: { n_medidos: 0, fuentes: [] }, T: { ediciones: {} } }));
const el = id => {
  if (!h.els.has(id)) {
    h.els.set(id, { id, innerHTML: '', value: '', dataset: {}, addEventListener() {}, removeAttribute() {} });
  }
  return h.els.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => el(id) }));
vi.mock('../ui/version.js', () => ({ esB: () => h.b }));
vi.mock('../ui/store.js', () => ({ store: { get: () => null, set() {}, claves: () => [] } }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../estado.js', () => ({ get M() { return h.M; }, B: {}, get P() { return h.P; }, CFG: {}, CFG_DEF: {},
  get T() { return h.T; }, YO: { id: 'u-yo' }, CONF: { equipo: [] }, esAdmin: () => true,
  configGuardar: async () => ({}), cfgGuardar: async () => ({}), cfgEnRango: () => true, cfgRestablecer: () => {},
  cfgVolverAGuardada: () => {}, recalcER: () => {}, todasCampanas: () => [] }));
vi.mock('./formulas.js', () => ({ FORM_DEF: {}, FORM: {}, formDeLaBase: () => ({}), formEval: () => 0 }));
vi.mock('../datos/trabajo.js', () => ({ filasAlta: () => [], importarTrabajo: async () => ({}) }));
vi.mock('../datos/actividad.js', () => ({ vaciarActividad: async () => {}, leerActividad: async () => [], leerMiembros: async () => [] }));
vi.mock('../datos/contactos.js', () => ({
  contarConDato: (campos, editados) => { h.llamadas.push({ campos, editados }); return h.responder(); },
}));
vi.mock('./audiencia.js', () => ({ invalidarCachesER: () => {} }));
vi.mock('./creadores.js', () => ({ render: () => {} }));
vi.mock('./duelo.js', () => ({ abrirModal: () => {}, cerrarDuelo: () => {} }));
vi.mock('./home.js', () => ({ pintarHome: () => {} }));
vi.mock('./alta-editor.js', () => ({ manAPersona: () => ({}) }));
vi.mock('./scouting.js', () => ({ scPropuestas: () => [] }));
vi.mock('./usuarios.js', () => ({ pintarUsuarios: () => {} }));
vi.mock('./seguridad.js', () => ({ pintarSeguridad: () => {} }));

const texto = html => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const fila = (html, rotulo) => texto(html).match(new RegExp(`${rotulo} ([^A-Z]*)`))?.[1].trim();
const espera = () => new Promise(ok => setTimeout(ok, 0));

beforeEach(() => {
  h.els.clear(); h.llamadas.length = 0; h.b = true;
  // 4 creadores: en memoria solo la tarifa (lo que trae la carga de B); uno con el teléfono editado por el equipo
  h.P = [{ id: 'a', contacto: { tarifa: 1 } }, { id: 'b', contacto: {} }, { id: 'c', contacto: {} }, { id: 'd', contacto: {} }];
  h.T.ediciones = { b: { telefono: 'editado' } };
});

describe('Auditoría: la salud de la base con los contactos a pedido', () => {
  test('en B: primero "Contando…", un conteo con la base (con lo editado) y, al llegar, las barras', async () => {
    const { pintarAudit } = await import('./mas.js');
    let soltar;
    h.responder = () => new Promise(ok => { soltar = ok; });
    pintarAudit();
    expect(texto(el('audSalud').innerHTML)).toContain('Contando');
    expect(h.llamadas).toHaveLength(1);
    expect(h.llamadas[0].campos).toEqual(['telefono', 'rut', 'direccion']);
    expect(h.llamadas[0].editados.telefono).toEqual({ fuera: ['b'], suman: 1 });
    soltar({ telefono: 3, rut: 2, direccion: 1 });
    await espera();
    const html = el('audSalud').innerHTML;
    expect(texto(html)).not.toContain('Contando');
    expect(fila(html, 'Con teléfono')).toBe('3 · 75%');
    expect(fila(html, 'Con RUT')).toBe('2 · 50%');
    expect(fila(html, 'Con dirección')).toBe('1 · 25%');
  });

  test('en B, si la base no contesta, lo dice en vez de poner ceros', async () => {
    const { pintarAudit } = await import('./mas.js');
    h.responder = () => Promise.reject(new Error('sin red'));
    pintarAudit();
    await espera();
    const t = texto(el('audSalud').innerHTML);
    expect(t).toContain('No se pudo contar');
    expect(fila(el('audSalud').innerHTML, 'Con teléfono')).not.toMatch(/^0 /);
  });

  test('en A, como siempre: de lo que hay en memoria y sin pedir nada', async () => {
    const { pintarAudit } = await import('./mas.js');
    h.b = false;
    h.P = [{ id: 'a', contacto: { telefono: 'x', rut: 'y' } }, { id: 'b', contacto: { telefono: 'z' } }];
    pintarAudit();
    expect(h.llamadas).toEqual([]);
    expect(fila(el('audSalud').innerHTML, 'Con teléfono')).toBe('2 · 100%');
    expect(fila(el('audSalud').innerHTML, 'Con RUT')).toBe('1 · 50%');
  });
});
