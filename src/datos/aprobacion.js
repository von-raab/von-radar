// S96: la aprobación de contenido de las piezas comprometidas desde el Radar. Quién puede qué lo decide la base (RLS
// de S81: quien ve la campaña) y también qué transición vale (cambiar_estado_pieza, migración aprobacion_piezas): acá
// solo se pide. Lo que la base no deja llega como un ErrorGuardado de conflicto con su motivo (VR014, datos/trabajo.js).
//
// - El link del borrador es una columna de piezas_plan que el cliente escribe; el estado, solo con las RPC.
// - Las filas de piezas_plan que vuelven quedan en memoria (anotarFilas), como en datos/plan.js. Los comentarios no van
//   a la carga: el panel de la pieza los pide al abrirse.
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { anotarFilas } from './memoria.js';

/** Las columnas de un comentario que pide el Radar. */
export const COLUMNAS_COMENTARIO = 'id, pieza_plan_id, campana_id, autor, origen, interno, texto, accion, creado';

/**
 * Pone (o quita, con vacío) el link del borrador. Devuelve la fila como quedó.
 * @param {number} id @param {string | null} link
 */
export const ponerBorrador = async (id, link) => {
  const valor = String(link ?? '').trim() || null;
  const filas = alMenosUna(await pedir(supabase.from('piezas_plan').update({ borrador_link: valor }).eq('id', id)
    .select(COLUMNAS_CARGA.piezas_plan)));
  anotarFilas('piezas_plan', filas);
  return filas[0];
};

/**
 * Cambia el estado de aprobación (cambiar_estado_pieza), con el comentario que lo acompaña. Devuelve la pieza como
 * quedó y el comentario creado (o null).
 * @param {number} id @param {string} estado @param {string | null} comentario @param {boolean} interno
 * @returns {Promise<{pieza: any, comentario: any}>}
 */
export const cambiarEstadoPieza = async (id, estado, comentario, interno) => {
  const r = await pedir(supabase.rpc('cambiar_estado_pieza',
    { p_id: id, p_estado: estado, p_comentario: comentario || null, p_interno: !!interno }));
  if (!r?.pieza) return alMenosUna([])[0];
  anotarFilas('piezas_plan', [r.pieza]);
  return { pieza: r.pieza, comentario: r.comentario ?? null };
};

/**
 * Deshacer un cambio de estado (volver_estado_pieza): vuelve de `desde` a `hacia` si nadie la movió después, y borra
 * el comentario que trajo. Devuelve la pieza como quedó.
 * @param {number} id @param {string} desde @param {string} hacia @param {number | null} comentarioId
 */
export const volverEstadoPieza = async (id, desde, hacia, comentarioId) => {
  const r = await pedir(supabase.rpc('volver_estado_pieza',
    { p_id: id, p_desde: desde, p_hacia: hacia, p_comentario_id: comentarioId ?? null }));
  if (!r?.pieza) return alMenosUna([])[0];
  anotarFilas('piezas_plan', [r.pieza]);
  return r.pieza;
};

/**
 * Los comentarios de una pieza, del más viejo al más nuevo.
 * @param {number} planId
 */
export const leerComentarios = async planId => await pedir(supabase.from('pieza_comentarios').select(COLUMNAS_COMENTARIO)
  .eq('pieza_plan_id', planId).order('creado', { ascending: true }).order('id', { ascending: true })) || [];

/**
 * Un comentario suelto del equipo (sin cambiar el estado). El autor y la campaña los pone la base.
 * @param {number} planId @param {string} texto @param {boolean} interno
 */
export const comentar = async (planId, texto, interno) => alMenosUna(await pedir(supabase.from('pieza_comentarios')
  .insert({ pieza_plan_id: planId, texto: String(texto ?? '').trim(), interno: !!interno }).select(COLUMNAS_COMENTARIO)))[0];

/**
 * Borra un comentario propio. Si la base no borra nada (no es tuyo o ya no está), es una falla de permiso.
 * @param {number} id
 */
export const borrarComentario = async id => {
  alMenosUna(await pedir(supabase.from('pieza_comentarios').delete().eq('id', id).select('id')));
  return true;
};
