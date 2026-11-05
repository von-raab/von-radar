// Las publicaciones (piezas) de una campaña en Supabase (S56, versión B): leer las de una campaña, registrar
// links, editar cifras y borrar. La RLS de `piezas` (migración base) deja a cualquier miembro leer, agregar,
// editar y borrar. Las fallas se lanzan como ErrorGuardado (datos/trabajo.js), igual que el resto del trabajo.
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';

export const COLUMNAS_PIEZA = 'id, persona_id, campana_id, red, tipo, fecha, link, impresiones, alcance, likes, comentarios, compartidos, er, emv, extra';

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
 * Cambia las cifras (y el ER y EMV que salen de ellas) de una pieza.
 * @param {number} id
 * @param {Record<string, number | null>} cambios
 */
export const editarPieza = async (id, cambios) =>
  alMenosUna(await pedir(supabase.from('piezas').update(cambios).eq('id', id).select(COLUMNAS_PIEZA)))[0];

/** Borra piezas por id. @param {number[]} ids */
export const borrarPiezas = async ids => {
  if (!ids.length) return 0;
  return alMenosUna(await pedir(supabase.from('piezas').delete().in('id', ids).select('id'))).length;
};
