// Guardar la configuración del equipo (S20): valores (CFG), fórmulas, noticias y la lista descriptiva del equipo,
// en la fila única de `config_equipo`. Lo que antes vivía en cada navegador ahora es uno para todos: lo lee
// cualquier miembro y solo un admin lo guarda (RLS).
//
// - Guardar exige la versión leída: si alguien guardó antes, la base no cambia ninguna fila y acá se lanza un
//   conflicto. Nunca se pisa en silencio.
// - 0 filas también puede ser la RLS: un admin que encendió "Exigir código" sin haber entrado con su código cuenta como
//   equipo para la base (S76) y no puede guardar. Por eso, ante 0 filas se vuelve a leer la versión: si es la misma,
//   nadie guardó y lo que falta es el permiso.
// - Quién guardó lo pone la base (updated_by), igual que la versión nueva.
import { supabase } from './cliente.js';
import { ErrorGuardado, errorGenerico } from './trabajo.js';
import { esFallaDeRed } from '../calculo/red.js';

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
    // S106 (R2): falta de red, también la de Safari ("Load failed"), con calculo/red.js
    if (!navigator.onLine || esFallaDeRed({ message: texto, code: r.error.code, status: r.status }))
      throw new ErrorGuardado('No hay conexión con la base.', 'red');
    if (String(r.error.code) === '42501' || /row-level security|permission denied/i.test(texto))
      throw new ErrorGuardado('Solo un admin puede cambiar la configuración del equipo.', 'permiso');
    throw errorGenerico(r.error.code);
  }
  if (!r.data?.length) throw await sinFilas(version);
  return r.data[0];
};

/** Por qué un guardado no cambió ninguna fila. @param {number | null} version la leída */
const sinFilas = async (version) => {
  const conflicto = new ErrorGuardado('Alguien más guardó la configuración. Recarga para ver la última.', 'conflicto');
  let r;
  try { r = await supabase.from('config_equipo').select('version, exigir_codigo_admins').eq('id', true).maybeSingle(); }
  catch { return conflicto; }
  // Otra versión en la base: otro guardó antes. Sin poder leerla, también se asume eso.
  if (r.error || !r.data || (version != null && r.data.version !== version)) return conflicto;
  return r.data.exigir_codigo_admins
    ? new ErrorGuardado('Para cambiar la configuración tienes que entrar con tu código de verificación. Sal y vuelve a '
      + 'entrar: si todavía no tienes uno, el Radar te pide activarlo.', 'permiso')
    : new ErrorGuardado('Solo un admin puede cambiar la configuración del equipo.', 'permiso');
};
