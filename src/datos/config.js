// Guardar la configuración del equipo (S20): valores (CFG), fórmulas, noticias y la lista descriptiva del equipo,
// en la fila única de `config_equipo`. Lo que antes vivía en cada navegador ahora es uno para todos: lo lee
// cualquier miembro y solo un admin lo guarda (RLS).
//
// - Guardar exige la versión leída: si alguien guardó antes, la base no cambia ninguna fila y acá se lanza un
//   conflicto. Nunca se pisa en silencio.
// - Quién guardó lo pone la base (updated_by), igual que la versión nueva.
import { supabase } from './cliente.js';
import { ErrorGuardado } from './trabajo.js';

/**
 * @param {{cfg?: any, formulas?: any, noticias?: any[], equipo?: any[]}} cambios solo las columnas que cambian
 * @param {number | null} version la leída
 * @returns {Promise<{version: number}>} la versión nueva
 */
export const guardarConfig = async (cambios, version) => {
  let q = supabase.from('config_equipo').update(cambios).eq('id', true);
  if (version != null) q = q.eq('version', version);
  let r;
  try { r = await q.select('version'); } catch { throw new ErrorGuardado('No hay conexión con la base.', 'red'); }
  if (r.error) {
    const texto = String(r.error.message || '');
    if (!navigator.onLine || /fetch|network|abort/i.test(texto)) throw new ErrorGuardado('No hay conexión con la base.', 'red');
    if (String(r.error.code) === '42501' || /row-level security|permission denied/i.test(texto))
      throw new ErrorGuardado('Solo un admin puede cambiar la configuración del equipo.', 'permiso');
    throw new ErrorGuardado('La base no aceptó el cambio.', 'base');
  }
  // Un admin que no cambió ninguna fila es porque otro guardó antes (la versión ya no es la leída).
  if (!r.data?.length) throw new ErrorGuardado('Alguien más guardó la configuración. Recarga para ver la última.', 'conflicto');
  return r.data[0];
};
