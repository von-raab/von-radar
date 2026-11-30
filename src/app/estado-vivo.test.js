// 2026-11-17: un cambio en vivo de otra persona (S47) ya no rearma las 6.504 personas. `actualizarVivo` aplica sobre
// los mismos objetos lo que trae `adaptarVivo` (el historial de las personas tocadas, lo de meta que sale de las
// campañas y el trabajo del equipo), y lo que queda tiene que ser lo mismo que dejaría la carga completa
// (`reemplazarDatos(adaptar(filas))`). Sin red ni DOM; filas sintéticas, sin datos de creadores.
import { describe, it, expect, vi, beforeAll } from 'vitest';

vi.mock('../datos/trabajo.js', () => ({ crearCampanas: async () => [] }));
vi.mock('../datos/config.js', () => ({ guardarConfig: async () => ({}) }));
vi.mock('../ui/guardado.js', () => ({
  guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })),
}));

import { fijarDatos, fijarFilas } from '../datos/memoria.js';
import { adaptar, adaptarVivo } from '../datos/adaptador.js';
import { aplicarCambio, personasDeCambios, columnasDeSelect } from '../calculo/vivo.js';
import { COLUMNAS_CARGA } from '../datos/cargar.js';

const BENCH = { emv_imp: 10, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5, campana_base: 'Importada' };
const persona = (id, usuario, seg, o = {}) => ({ id, usuario, nombre: null, tramo: 'Nano', seg, er: 0.05, origen: 'import',
  personalidad: [], foto: null, extra: {}, updated_at: '2026-11-01T00:00:00Z', ...o });
const cuenta = (id, persona_id, red, usuario, seg) => ({ id, persona_id, red, usuario, seg, extra: {} });
const cc = (campana_id, persona_id, o = {}) => ({ campana_id, persona_id, piezas: 1, activado: false, publico: false,
  impresiones: null, emv: null, extra: { estado: 'invitado' }, ...o });
const campana = (id, nombre, origen, o = {}) => ({ id, nombre, tipo: 'campana', cliente: 'Cliente Ficticio', desde: '2026-10-01',
  hasta: '2026-12-31', origen, version: 1, updated_at: '2026-11-01T00:00:00Z', created_by: 'u-otro', updated_by: 'u-otro',
  archivo: origen === 'import' ? 'export-ficticio.xlsx' : null, extra: {}, ...o });
const propuesta = (id, o = {}) => ({ id, owner: 'u-otro', nombre: `Propuesta ${id}`, estado: 'borrador', brief: {}, seleccion: [],
  version: 1, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', updated_by: 'u-otro', ...o });

// p2a y p2b son la misma persona (el mismo usuario en dos redes): el Radar las funde en una.
const filasBase = () => ({
  personas: [persona('p1', 'ficticia_uno', 1000), persona('p2a', 'ficticia_dos', 5000), persona('p2b', 'Ficticia_Dos', 3000),
    persona('p3', 'ficticia_tres', 2000)],
  cuentas: [cuenta(1, 'p1', 'INSTA', 'ficticia_uno', 1000), cuenta(2, 'p2a', 'INSTA', 'ficticia_dos', 5000),
    cuenta(3, 'p2b', 'TIK_TOK', 'ficticia_dos', 3000), cuenta(4, 'p3', 'INSTA', 'ficticia_tres', 2000)],
  contactos: [], piezas: [], despachos: [], ediciones: [],
  campanas: [campana('c-imp', 'Importada', 'import'), campana('c-rad', 'Del Radar', 'radar')],
  campana_creadores: [cc('c-imp', 'p1', { publico: true }), cc('c-imp', 'p2a'), cc('c-rad', 'p1'), cc('c-rad', 'p2b')],
  propuestas: [propuesta(1), propuesta(2)],
  responsables: [],
  config_equipo: [{ bench: BENCH, cfg: {}, formulas: {}, noticias: [], equipo: [], version: 1 }],
});

let E;
beforeAll(async () => {
  const f = filasBase();
  fijarDatos(adaptar(f), { email: 'equipo@ejemplo.cl', rol: 'admin', nombre: null, id: 'u-yo' });
  fijarFilas(f);
  E = await import('./estado.js');
});

const META = ['campanas', 'eficiencia', 'sin_publicar', 'fuentes', 'generado'];
const foto = () => JSON.parse(JSON.stringify({
  p: E.P.map(p => ({ id: p.id, hist: p.hist, n_camp: p.n_camp })),
  m: Object.fromEntries(META.map(k => [k, E.M[k]])),
  t: { campanas: E.T.campanas, propuestas: E.T.propuestas, responsables: E.T.responsables },
  cps: E.cpsLeer(),
}));
/** Parte de `filas`, aplica los cambios como vistas/vivo.js y devuelve lo de las dos maneras. */
const comparar = (filas, cambios) => {
  E.reemplazarDatos(adaptar(filas));
  const antes = [...E.P];
  let nuevas = filas;
  cambios.forEach(c => {
    nuevas = { ...nuevas, [c.tabla]: aplicarCambio(nuevas[c.tabla], c, columnasDeSelect(COLUMNAS_CARGA[c.tabla])) };
  });
  const tablas = [...new Set(cambios.map(c => c.tabla))];
  const tocadas = E.actualizarVivo(adaptarVivo(nuevas, { tablas, ids: personasDeCambios(cambios, nuevas.campana_creadores) }));
  const enVivo = foto();
  const mismas = E.P.length === antes.length && E.P.every((p, i) => p === antes[i]);
  E.reemplazarDatos(adaptar(nuevas));
  return { enVivo, completo: foto(), mismas, tocadas };
};
const upd = (tabla, nueva) => ({ tabla, tipo: 'UPDATE', nueva: { updated_by: 'u-otro', ...nueva }, vieja: null });

describe('actualizarVivo: lo mismo que la carga completa, sin rearmar las personas', () => {
  it('el estado de un creador en una campaña', () => {
    const r = comparar(filasBase(), [upd('campana_creadores', cc('c-rad', 'p1', { extra: { estado: 'acepto' } }))]);
    expect(r.enVivo).toEqual(r.completo);
    expect(r.mismas).toBe(true);
    expect([...r.tocadas]).toEqual(['p1']);
    expect(r.enVivo.p.find(p => p.id === 'p1').hist.find(h => h.cid === 'c-rad').estado).toBe('acepto');
  });
  it('una persona fundida que entra a una campaña con su otra cuenta', () => {
    const r = comparar(filasBase(), [{ tabla: 'campana_creadores', tipo: 'INSERT',
      nueva: cc('c-imp', 'p2b', { activado: true, piezas: 2 }), vieja: null }]);
    expect(r.enVivo).toEqual(r.completo);
    expect(r.mismas).toBe(true);
    expect([...r.tocadas]).toEqual(['p2a']);   // la fundida lleva el id de su plantilla base
  });
  it('una participación que se borra', () => {
    const r = comparar(filasBase(), [{ tabla: 'campana_creadores', tipo: 'DELETE', nueva: null,
      vieja: { campana_id: 'c-imp', persona_id: 'p1' } }]);
    expect(r.enVivo).toEqual(r.completo);
    expect(r.enVivo.m.sin_publicar).toBe(r.completo.m.sin_publicar);
  });
  it('una campaña del Radar que cambia de nombre: el historial de sus creadores y la lista de campañas', () => {
    const r = comparar(filasBase(), [upd('campanas', campana('c-rad', 'Nombre nuevo', 'radar', { version: 2 }))]);
    expect(r.enVivo).toEqual(r.completo);
    expect(r.mismas).toBe(true);
    expect([...r.tocadas].sort()).toEqual(['p1', 'p2a']);
    expect(r.enVivo.cps.find(c => c.id === 'c-rad').nombre).toBe('Nombre nuevo');
  });
  it('una campaña importada que se borra: sale del historial y de meta', () => {
    const r = comparar(filasBase(), [{ tabla: 'campanas', tipo: 'DELETE', nueva: null, vieja: { id: 'c-imp' } }]);
    expect(r.enVivo).toEqual(r.completo);
    expect(r.enVivo.m.campanas).toEqual([]);
  });
  it('una campaña nueva y sus creadores en el mismo lote', () => {
    const r = comparar(filasBase(), [
      { tabla: 'campanas', tipo: 'INSERT', nueva: campana('c-nueva', 'Nueva', 'radar'), vieja: null },
      { tabla: 'campana_creadores', tipo: 'INSERT', nueva: cc('c-nueva', 'p3'), vieja: null },
    ]);
    expect(r.enVivo).toEqual(r.completo);
    expect(r.enVivo.p.find(p => p.id === 'p3').hist.map(h => h.c)).toEqual(['Nueva']);
  });
  it('una propuesta: las personas no se tocan y la abierta no se pisa', () => {
    const f = filasBase();
    E.reemplazarDatos(adaptar(f));
    const hist = E.P.map(p => p.hist);
    const abierta = E.T.propuestas.find(x => x.id === 2);
    const nuevas = { ...f, propuestas: [propuesta(1, { nombre: 'Cambiada', version: 2 }), propuesta(2, { nombre: 'De otro', version: 2 })] };
    const tocadas = E.actualizarVivo(adaptarVivo(nuevas, { tablas: ['propuestas'] }), new Set([abierta]));
    expect(tocadas.size).toBe(0);
    expect(E.P.map(p => p.hist).every((h, i) => h === hist[i])).toBe(true);
    expect(E.T.propuestas.find(x => x.id === 1).nombre).toBe('Cambiada');
    expect(abierta.nombre).toBe('Propuesta 2');
  });
});
