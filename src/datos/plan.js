// S87: las piezas comprometidas (`piezas_plan`) desde el Radar. Quién puede qué lo decide la base (RLS de S81: quien
// ve la campaña) y el estado y el vínculo con la publicación también (migración piezas_plan): acá solo se pide.
//
// - Cada guardado pide de vuelta las filas con las columnas de la carga y las deja en memoria (S62: anotarFilas /
//   quitarFilas), para que un rearmado por un cambio en vivo no deshaga lo recién hecho y la copia local quede igual.
// - Solo se mandan las columnas que el cliente escribe: el estado, la publicación y las firmas los pone la base.
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { anotarFilas, quitarFilas, filasActuales } from './memoria.js';

/** @typedef {import('../calculo/plan.js').FilaPlan} FilaPlan */

const AL_CREAR = ['campana_id', 'persona_id', 'red', 'formato', 'fecha', 'orden'];
const AL_EDITAR = ['red', 'formato', 'fecha', 'orden'];
/** @param {Record<string, any>} f @param {string[]} columnas */
const solo = (f, columnas) => Object.fromEntries(columnas.filter(c => c in f).map(c => [c, f[c] ?? null]));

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
  anotarFilas('piezas_plan', filas);
  return filas;
};

/**
 * Crea piezas comprometidas (todas en un solo pedido: una sola falla o un solo éxito). Devuelve las filas como quedaron
 * (con su estado: la base vincula la que ya tiene su publicación registrada).
 * @param {readonly Partial<FilaPlan>[]} filas
 * @returns {Promise<FilaPlan[]>}
 */
export const crearPlan = async filas => {
  if (!filas.length) return [];
  const creadas = alMenosUna(await pedir(supabase.from('piezas_plan')
    .insert(filas.map(f => solo(f, AL_CREAR))).select(COLUMNAS_CARGA.piezas_plan)));
  anotarFilas('piezas_plan', creadas);
  return creadas;
};

/**
 * Cambia una pieza comprometida (la fecha, el formato, la red o el orden). Devuelve la fila como quedó.
 * @param {number} id @param {Partial<FilaPlan>} cambios
 * @returns {Promise<FilaPlan>}
 */
export const editarPlan = async (id, cambios) => {
  const filas = alMenosUna(await pedir(supabase.from('piezas_plan').update(solo(cambios, AL_EDITAR)).eq('id', id)
    .select(COLUMNAS_CARGA.piezas_plan)));
  anotarFilas('piezas_plan', filas);
  return filas[0];
};

/**
 * Borra piezas comprometidas por id (en un solo pedido). Si la base no borra ninguna, es una falla de permiso.
 * @param {readonly number[]} ids
 * @returns {Promise<number>} cuántas borró
 */
export const borrarPlan = async ids => {
  if (!ids.length) return 0;
  const fuera = alMenosUna(await pedir(supabase.from('piezas_plan').delete().in('id', [...ids]).select('id')));
  quitarFilas('piezas_plan', fuera.map(f => f.id));
  return fuera.length;
};
