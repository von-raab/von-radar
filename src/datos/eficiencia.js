// Lo que lee Eficiencia (S33, solo admin): la actividad de todo el equipo (solo sesiones y vistas), las campañas y
// propuestas creadas en el Radar (con su autor y su fecha) y la bitácora del importador (`importaciones`). Todo
// paginado de a 1.000, como leerActividad (datos/actividad.js). La RLS deja leer actividad e importaciones solo a
// un admin: a cualquier otro le devuelve 0 filas. Nada de acá escribe: importaciones la escribe solo el importador.
import { supabase } from './cliente.js';

const POR_PAGINA = 1000;

/**
 * Trae todas las páginas de una consulta. `armar(desde, hasta)` devuelve la consulta ya ordenada y acotada.
 * @template T
 * @param {(desde: number, hasta: number) => PromiseLike<{data: T[] | null, error: any}>} armar
 * @param {string} que para el mensaje de error
 * @returns {Promise<T[]>}
 */
const paginar = async (armar, que) => {
  const filas = [];
  for (let i = 0; ; i += POR_PAGINA) {
    const { data, error } = await armar(i, i + POR_PAGINA - 1);
    if (error) throw new Error(`No se pudo leer ${que}`);
    filas.push(...(data || []));
    if (!data || data.length < POR_PAGINA) return filas;
  }
};

/**
 * Las sesiones y vistas de todo el equipo desde una fecha (o desde el principio).
 * @param {string | null} desde ISO
 * @returns {Promise<{user_id: string | null, tipo: string, creado: string}[]>}
 */
export const leerActividadEquipo = desde => paginar((a, b) => {
  let q = supabase.from('actividad').select('user_id, tipo, creado').in('tipo', ['sesion', 'vista']);
  if (desde) q = q.gte('creado', desde);
  return q.order('id', { ascending: true }).range(a, b);
}, 'la actividad');

/**
 * Las campañas creadas en el Radar (con autor) desde una fecha.
 * @param {string | null} desde ISO
 * @returns {Promise<{created_by: string | null, created_at: string}[]>}
 */
export const leerCampanasCreadas = desde => paginar((a, b) => {
  let q = supabase.from('campanas').select('created_by, created_at').not('created_by', 'is', null);
  if (desde) q = q.gte('created_at', desde);
  return q.order('created_at', { ascending: true }).order('id', { ascending: true }).range(a, b);
}, 'las campañas');

/**
 * Las propuestas de scouting creadas desde una fecha.
 * @param {string | null} desde ISO
 * @returns {Promise<{owner: string | null, created_at: string}[]>}
 */
export const leerPropuestasCreadas = desde => paginar((a, b) => {
  let q = supabase.from('propuestas').select('owner, created_at');
  if (desde) q = q.gte('created_at', desde);
  return q.order('created_at', { ascending: true }).order('id', { ascending: true }).range(a, b);
}, 'las propuestas');

/**
 * Las corridas del importador desde una fecha, de la más reciente a la más vieja.
 * @param {string | null} desde ISO
 * @returns {Promise<{id: number, fuente: string, inicio: string, fin: string, filas: number, cuentas: number, ok: boolean, detalle: any}[]>}
 */
export const leerImportaciones = desde => paginar((a, b) => {
  let q = supabase.from('importaciones').select('id, fuente, inicio, fin, filas, cuentas, ok, detalle');
  if (desde) q = q.gte('inicio', desde);
  return q.order('inicio', { ascending: false }).order('id', { ascending: false }).range(a, b);
}, 'las cargas');
