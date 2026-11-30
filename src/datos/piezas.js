// Las publicaciones (piezas) de una campaña en Supabase (S56, versión B): leer las de una campaña, registrar
// links, editar cifras y borrar. La RLS de `piezas` (migración base) deja a cualquier miembro leer, agregar,
// editar y borrar. Las fallas se lanzan como ErrorGuardado (datos/trabajo.js), igual que el resto del trabajo.
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';
import { repartirExistentes, sinVer } from '../calculo/piezas.js';
/** @import { CambiosDe, Fila } from './tipos-de-la-base.js' */

// S99: con updated_at, para decir de cuándo es una cifra escrita a mano o del export (calculo/captura.js: origenCifra).
export const COLUMNAS_PIEZA = 'id, persona_id, campana_id, red, tipo, fecha, link, impresiones, alcance, likes, comentarios, compartidos, er, emv, extra, updated_at';

/** Las piezas de una campaña, de la más antigua a la más nueva. @param {string} campanaId */
export const leerPiezas = async campanaId =>
  pedir(supabase.from('piezas').select(COLUMNAS_PIEZA).eq('campana_id', campanaId).order('id', { ascending: true }));

/**
 * Registra piezas nuevas. Un link que ese creador ya tenía (único por persona y link) no se duplica ni falla:
 * se salta, y no vuelve en la respuesta.
 * @param {any[]} filas las de calculo/piezas.js: filaNueva
 * @returns {Promise<any[]>} las filas creadas
 */
export const crearPiezas = async filas => {
  if (!filas.length) return [];
  return pedir(supabase.from('piezas')
    .upsert(filas, { onConflict: 'persona_id,link', ignoreDuplicates: true })
    .select(COLUMNAS_PIEZA));
};

/**
 * Registra en una campaña los links pegados (S61). Crea los que no existían (crearPiezas); de los que ya estaban
 * (mismo creador y link), a los que no tenían campaña —los trajo el importador— les asigna esta, y de los que son
 * de otra campaña devuelve cuál, sin moverlos (calculo/piezas.js: repartirExistentes). La asignación solo toca
 * filas que siguen sin campaña: si otro miembro la asignó entre medio, esa no cambia. Las que ya estaban en esta
 * campaña vuelven completas en `aqui` (yaAqui es cuántas): la vista agrega a su tabla las que no conocía.
 * No es atómico (upsert, lectura y un PATCH por pieza suelta): si algo falla a mitad, lanza y lo ya creado queda en
 * la base; la vista relee la campaña (vistas/publicaciones.js: rescatar).
 * @param {any[]} filas las de calculo/piezas.js: filaNueva, todas de `campanaId`
 * @param {string} campanaId
 * @returns {Promise<{creadas: any[], asignadas: any[], previas: {id: number, extra: any}[],
 *   enOtra: {persona_id: string, link: string, campana_id: string}[], yaAqui: number, aqui: any[], ocultas: number}>} `previas`: el extra que tenían
 *   las asignadas, para deshacer con soltarPiezas
 */
export const registrarPiezas = async (filas, campanaId) => {
  const creadas = await crearPiezas(filas);
  const nuevas = new Set(creadas.map(f => `${f.persona_id}\u001f${f.link}`));
  const saltadas = filas.filter(f => !nuevas.has(`${f.persona_id}\u001f${f.link}`));
  if (!saltadas.length) return { creadas, asignadas: [], previas: [], enOtra: [], yaAqui: 0, aqui: [], ocultas: 0 };
  // con link: se piden por link (in), así que ninguna viene sin
  const existentes = /** @type {(Fila<'piezas'> & {link: string})[]} */ (await pedir(supabase.from('piezas').select(COLUMNAS_PIEZA)
    .in('persona_id', [...new Set(saltadas.map(f => f.persona_id))])
    .in('link', [...new Set(saltadas.map(f => f.link))])));
  const r = repartirExistentes(saltadas, existentes, campanaId);
  const extraDe = new Map(existentes.map(e => [e.id, e.extra ?? {}]));
  const asignadas = [];
  for (const { id, cambios } of r.asignar) {
    asignadas.push(...await pedir(supabase.from('piezas').update(cambios).eq('id', id).is('campana_id', null)
      .select(COLUMNAS_PIEZA)));
  }
  const previas = asignadas.map(f => ({ id: f.id, extra: extraDe.get(f.id) }));
  // S81: lo que ya está en una campaña que esta persona no ve (la RLS no deja leer esa pieza): se cuenta, no se mueve
  return { creadas, asignadas, previas, enOtra: r.enOtra, yaAqui: r.yaAqui, aqui: r.aqui, ocultas: sinVer(saltadas, existentes) };
};

/**
 * Deshace una asignación de registrarPiezas: las piezas vuelven a no tener campaña, con el extra que tenían. Solo
 * las que siguen en `campanaId`.
 * @param {{id: number, extra: any}[]} previas @param {string} campanaId
 */
export const soltarPiezas = async (previas, campanaId) => {
  for (const { id, extra } of previas) {
    await pedir(supabase.from('piezas').update({ campana_id: null, extra }).eq('id', id).eq('campana_id', campanaId).select('id'));
  }
  return previas.length;
};

/**
 * Cambia las cifras (y el ER y EMV que salen de ellas) de una pieza.
 * @param {number} id
 * @param {CambiosDe<'piezas'>} cambios
 */
export const editarPieza = async (id, cambios) =>
  alMenosUna(await pedir(supabase.from('piezas').update(cambios).eq('id', id).select(COLUMNAS_PIEZA)))[0];

/** Borra piezas por id. @param {number[]} ids */
export const borrarPiezas = async ids => {
  if (!ids.length) return 0;
  return alMenosUna(await pedir(supabase.from('piezas').delete().in('id', ids).select('id'))).length;
};
