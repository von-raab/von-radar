// S87: las piezas comprometidas (`piezas_plan`) desde el Radar. Quién puede qué lo decide la base (RLS de S81: quien
// ve la campaña) y el estado y el vínculo con la publicación también (migración piezas_plan): acá solo se pide.
//
// - Cada guardado pide de vuelta las filas con las columnas de la carga y las deja en memoria (S62: anotarFilas /
//   quitarFilas), para que un rearmado por un cambio en vivo no deshaga lo recién hecho y la copia local quede igual.
// - Solo se mandan las columnas que el cliente escribe: el estado, la publicación y las firmas los pone la base.
import { supabase } from './cliente.js';
import { pedir, alMenosUna, solo, restaurarPiezasPlan } from './trabajo.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { anotarFilas, quitarFilas, filasActuales } from './memoria.js';

/** @typedef {import('../calculo/plan.js').FilaPlan} FilaPlan */

const AL_CREAR = /** @type {const} */ (['campana_id', 'persona_id', 'red', 'formato', 'fecha', 'orden']);
const AL_EDITAR = /** @type {const} */ (['red', 'formato', 'fecha', 'orden']);

/**
 * Las piezas comprometidas de una campaña, como están en la base. En memoria reemplazan a las de esa campaña (lo que
 * ya no está, sale): así se ve lo que la base vinculó al registrar o borrar una publicación.
 * @param {string} campanaId
 * @returns {Promise<FilaPlan[]>}
 */
export const leerPlan = async campanaId => {
  const filas = await pedir(supabase.from('piezas_plan').select(COLUMNAS_CARGA.piezas_plan)
    .eq('campana_id', campanaId).order('id', { ascending: true })) || [];
  const vienen = new Set(filas.map(f => f.id));
  const fuera = (filasActuales()?.piezas_plan || []).filter(f => f.campana_id === campanaId && !vienen.has(f.id)).map(f => f.id);
  quitarFilas('piezas_plan', fuera);
  return anotarFilas('piezas_plan', filas);
};

/**
 * Crea piezas comprometidas (todas en un solo pedido: una sola falla o un solo éxito). Devuelve las filas como quedaron
 * (con su estado: la base vincula la que ya tiene su publicación registrada).
 * @param {readonly Partial<FilaPlan>[]} filas
 * @returns {Promise<FilaPlan[]>}
 */
export const crearPlan = async filas => {
  if (!filas.length) return [];
  return anotarFilas('piezas_plan', alMenosUna(await pedir(supabase.from('piezas_plan')
    .insert(filas.map(f => solo(f, AL_CREAR))).select(COLUMNAS_CARGA.piezas_plan))));
};

/**
 * Cambia una pieza comprometida (la fecha, el formato, la red o el orden). Devuelve la fila como quedó.
 * @param {number} id @param {Partial<FilaPlan>} cambios
 * @returns {Promise<FilaPlan>}
 */
export const editarPlan = async (id, cambios) => {
  return anotarFilas('piezas_plan', alMenosUna(await pedir(supabase.from('piezas_plan')
    .update(solo(cambios, AL_EDITAR)).eq('id', id).select(COLUMNAS_CARGA.piezas_plan))))[0];
};

/**
 * Quita piezas comprometidas por id (en un solo pedido, RPC `quitar_piezas_plan`). S103: la base las guarda antes en
 * su papelera, enteras y con sus comentarios, y devuelve sus ids de papelera para que Deshacer las devuelva idénticas
 * (restaurarPlan). Si la base no quita ninguna, es una falla de permiso.
 * @param {readonly number[]} ids
 * @returns {Promise<{ids: number[], papelera: number[]}>} las que quitó y sus ids de papelera
 */
export const borrarPlan = async ids => {
  if (!ids.length) return { ids: [], papelera: [] };
  const fuera = alMenosUna(await pedir(supabase.rpc('quitar_piezas_plan', { p_ids: [...ids] })) || []);
  quitarFilas('piezas_plan', fuera.map(f => f.id));
  return { ids: fuera.map(f => f.id), papelera: fuera.map(f => f.papelera) };
};

/**
 * S111 (BUG-1): el Deshacer de "Armar las piezas comprometidas" y "Agregar pieza". La RPC `quitar_piezas_creadas`
 * quita solo las que siguen como se crearon (pendientes, sin borrador, sin comentarios, sin publicación) y devuelve,
 * por cada id, `motivo`: null si salió; si no, por qué se queda (publicada, revision, comentarios, borrador) o
 * `no_esta` (ya no estaba). Las que salieron (o ya no estaban) salen también de memoria.
 * @param {readonly number[]} ids las que creó la acción
 * @returns {Promise<{id: number, motivo: string | null}[]>}
 */
export const quitarCreadas = async ids => {
  if (!ids.length) return [];
  const r = await pedir(supabase.rpc('quitar_piezas_creadas', { p_ids: [...ids] }));
  const lista = Array.isArray(r) ? r : [];
  quitarFilas('piezas_plan', lista.filter(x => x.motivo == null || x.motivo === 'no_esta').map(x => x.id));
  return lista;
};

/**
 * S103 (C1): el Deshacer de borrarPlan. Devuelve las piezas desde la papelera de la base, con su mismo id, estado,
 * borrador, revisión y comentarios (solo quien las quitó, dentro de 24 h). Devuelve las filas como quedaron.
 * @param {readonly number[]} papelera
 * @returns {Promise<FilaPlan[]>}
 */
export const restaurarPlan = papelera => /** @type {Promise<FilaPlan[]>} */ (restaurarPiezasPlan(papelera));
