// Los filtros guardados de Creadores (S42, solo en B): leer, guardar, renombrar y borrar los de quien entró.
// La tabla es `filtros_guardados` y la RLS deja a cada miembro solo los suyos (el dueño lo pone la base con
// auth.uid(): acá nunca se manda). Lo que se guarda en `filtros` lo arma calculo/filtros.js.
// Las fallas se lanzan como ErrorGuardado (datos/trabajo.js), para mostrarlas con ui/guardado.js.
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';

/** @typedef {{id: number, nombre: string, filtros: Record<string, any>, updated_at?: string}} FiltroGuardado */

const COLUMNAS = 'id, nombre, filtros, updated_at';

/** Los filtros de quien entró, por nombre. @returns {Promise<FiltroGuardado[]>} */
export const leerFiltrosGuardados = async () =>
  (await pedir(supabase.from('filtros_guardados').select(COLUMNAS).order('nombre', { ascending: true }))) || [];

/**
 * Guarda unos filtros con un nombre y devuelve la fila guardada.
 * @param {string} nombre ya normalizado
 * @param {Record<string, any>} filtros lo de serializarFiltros
 * @returns {Promise<FiltroGuardado>}
 */
export const guardarFiltro = async (nombre, filtros) =>
  alMenosUna(await pedir(supabase.from('filtros_guardados').insert({ nombre, filtros }).select(COLUMNAS)))[0];

/** @param {number} id @param {string} nombre @returns {Promise<FiltroGuardado>} */
export const renombrarFiltro = async (id, nombre) =>
  alMenosUna(await pedir(supabase.from('filtros_guardados').update({ nombre }).eq('id', id).select(COLUMNAS)))[0];

/** @param {number} id */
export const borrarFiltro = async id => {
  alMenosUna(await pedir(supabase.from('filtros_guardados').delete().eq('id', id).select('id')));
};
