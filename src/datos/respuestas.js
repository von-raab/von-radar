// S54 · Lo que respondió el cliente a la lista de una propuesta, desde el Radar (solo lectura: el cliente escribe por
// las RPC públicas de la página /p/lista/<token>). Lo usa el panel de vistas/lista-cliente.js.
//
// La RLS deja leer respuestas_cliente y confirmaciones_cliente a los miembros. Realtime: respuestas_cliente está en
// la publicación supabase_realtime (migración listas_cliente); el estado 'aprobada' llega por propuestas, que ya
// estaba (S47). Un canal por propuesta abierta, filtrado por su id.
import { supabase } from './cliente.js';
import { pedir } from './trabajo.js';

/**
 * Las respuestas de todos los enlaces de la propuesta, la confirmación más reciente y la propuesta como está ahora.
 * @param {number} propuestaId
 * @returns {Promise<{respuestas: Array<{enlace_id: number, persona_id: string, decision: string|null, comentario: string|null, updated_at: string}>,
 *   confirmada_en: string|null, propuesta: {id: number, nombre: string|null, estado: string, brief: any, seleccion: any, version: number, updated_at: string, updated_by: string|null} | null}>}
 */
export const leerRespuestasLista = async propuestaId => {
  const [respuestas, confirmaciones, propuestas] = await Promise.all([
    pedir(supabase.from('respuestas_cliente')
      .select('enlace_id, persona_id, decision, comentario, updated_at').eq('propuesta_id', propuestaId)),
    pedir(supabase.from('confirmaciones_cliente')
      .select('created_at').eq('propuesta_id', propuestaId).order('created_at', { ascending: false }).limit(1)),
    pedir(supabase.from('propuestas')
      .select('id, nombre, estado, brief, seleccion, version, updated_at, updated_by').eq('id', propuestaId)),
  ]);
  return {
    respuestas: respuestas || [],
    confirmada_en: confirmaciones?.[0]?.created_at ?? null,
    propuesta: propuestas?.[0] ?? null,
  };
};

/**
 * Avisa cuando cambian las respuestas o la propuesta (por ejemplo, el cliente confirmó). Devuelve con qué dejar de
 * escuchar. Sin Supabase configurado no hace nada.
 * @param {number} propuestaId @param {() => void} alCambio
 * @returns {() => void}
 */
export const escucharRespuestasLista = (propuestaId, alCambio) => {
  if (!supabase) return () => {};
  const canal = supabase.channel(`radar-lista-${propuestaId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'respuestas_cliente', filter: `propuesta_id=eq.${propuestaId}` }, () => alCambio())
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'propuestas', filter: `id=eq.${propuestaId}` }, () => alCambio())
    .subscribe();
  return () => { supabase.removeChannel(canal).catch(() => {}); };
};
