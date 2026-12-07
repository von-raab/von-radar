// El cruce con el export desde el Radar (S94, "Revisar publicaciones" en la vista de una campaña): la RPC
// cruzar_publicaciones (security invoker: la RLS de quien la llama limita lo que ve y cambia) y su Deshacer. Las fallas
// se lanzan como ErrorGuardado (datos/trabajo.js), igual que el resto del trabajo.
import { supabase } from './cliente.js';
import { pedir } from './trabajo.js';

/**
 * Cruza las publicaciones sin campaña con esta campaña y revisa sus piezas (#ad, hashtag, mención).
 * @param {string} campanaId
 * @returns {Promise<{fecha: string, gracia: number, campanas: Record<string, {asignadas: number, publicadas: number,
 *   dudosas: number, vencidas_sin_post: number, sin_divulgacion: number, sin_hashtag: number, sin_mencion: number,
 *   asignadas_ids: number[]}>}>}
 */
export const cruzarPublicaciones = async campanaId =>
  pedir(supabase.rpc('cruzar_publicaciones', { p_campana: campanaId }));

/**
 * Deshace lo que asignó "Revisar publicaciones": esas publicaciones vuelven a no tener campaña (la base deja sus piezas
 * comprometidas pendientes otra vez). Solo las que siguen en `campanaId`.
 * @param {number[]} ids @param {string} campanaId
 * @returns {Promise<number>} cuántas volvieron
 */
export const soltarAsignadas = async (ids, campanaId) => {
  if (!ids.length) return 0;
  const filas = await pedir(supabase.from('piezas').update({ campana_id: null }).in('id', ids).eq('campana_id', campanaId)
    .select('id'));
  return (filas || []).length;
};
