// S101 · Las lecturas de seguidores de un creador (perfiles_metricas, que escribe la captura automática con Apify) para
// la ficha de B: la cifra de cada cuenta por día. Las lee cualquier miembro (RLS de S98). Nunca lanza: si la tabla no
// está o la consulta falla, la ficha se ve como antes (sin la línea de evolución).
import { supabase } from './cliente.js';

/** Cuántas lecturas se piden como mucho (8 por cuenta alcanzan para la línea; un creador tiene pocas cuentas). */
const TOPE = 64;

/**
 * @param {string[]} personas los ids de las filas de `personas` del creador (uno fundido puede tener varios)
 * @returns {Promise<{red: string, usuario: string, fecha: string, seguidores: number | null}[]>}
 */
export const leerLecturas = async personas => {
  if (!supabase || !personas.length) return [];
  try {
    const { data, error } = await supabase.from('perfiles_metricas')
      .select('fecha, seguidores, cuentas!inner(persona_id, red, usuario_norm)')
      .in('cuentas.persona_id', personas)
      .order('fecha', { ascending: false })
      .limit(TOPE);
    if (error || !Array.isArray(data)) return [];
    return data.map(f => ({ red: f.cuentas?.red, usuario: f.cuentas?.usuario_norm, fecha: f.fecha,
      seguidores: f.seguidores == null ? null : Number(f.seguidores) }));
  } catch {
    return [];
  }
};
