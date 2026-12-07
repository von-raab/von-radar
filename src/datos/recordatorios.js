// S89: los recordatorios (`recordatorios`) desde el Radar. Son de cada uno: la RLS deja ver, cambiar y borrar solo los
// propios, y crear solo sobre una ficha que se ve (S81). El dueño y las fechas de registro los pone la base.
//
// - Cada guardado pide de vuelta la fila con las columnas de la carga y la deja en memoria (S62: anotarFilas /
//   quitarFilas), para que un rearmado por un cambio en vivo no la deshaga y la copia local quede igual.
// - Solo se mandan las columnas que el cliente escribe (la migración da GRANT solo de esas).
import { supabase } from './cliente.js';
import { pedir, alMenosUna, solo } from './trabajo.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { anotarFilas, quitarFilas } from './memoria.js';
/** @import { CambiosDe } from './tipos-de-la-base.js' */

/** @typedef {import('../calculo/recordatorios.js').Recordatorio} Recordatorio */

const FICHA = /** @type {const} */ (['persona_id', 'campana_id', 'propuesta_id']);
/** El texto sin espacios de más; vacío, null. @param {unknown} t */
const textoLimpio = t => String(t ?? '').trim() || null;

/** @param {number | string} id @param {CambiosDe<'recordatorios'>} cambios @returns {Promise<Recordatorio>} */
const editar = async (id, cambios) => {
  // el id puede llegar como texto (de la página): PostgREST lo compara igual
  return anotarFilas('recordatorios', alMenosUna(await pedir(supabase.from('recordatorios').update(cambios).eq('id', /** @type {number} */ (id))
    .select(COLUMNAS_CARGA.recordatorios))))[0];
};

/**
 * Crea un recordatorio sobre una ficha (una de persona_id, campana_id o propuesta_id). Devuelve la fila como quedó.
 * @param {Partial<Recordatorio> & {para: string}} r
 * @returns {Promise<Recordatorio>}
 */
export const crearRecordatorio = async r => {
  const fila = { ...solo(r, FICHA.filter(c => r[c] != null)), texto: textoLimpio(r.texto), para: r.para };
  return anotarFilas('recordatorios', alMenosUna(await pedir(supabase.from('recordatorios').insert(fila)
    .select(COLUMNAS_CARGA.recordatorios))))[0];
};

/**
 * Pospone (o, con lo de antes, deshace el posponer): cambia `para` y `pospuesto`.
 * @param {number | string} id @param {{para: string, pospuesto: number}} cambios
 */
export const posponerRecordatorio = (id, cambios) => editar(id, solo(cambios, ['para', 'pospuesto']));

/**
 * Marca hecho (ahora) o lo vuelve a "sin hacer".
 * @param {number | string} id @param {boolean} hecho
 */
export const marcarRecordatorio = (id, hecho) => editar(id, { hecho_en: hecho ? new Date().toISOString() : null });

/**
 * Borra un recordatorio (el Deshacer de crearlo). Si la base no borra ninguno, es una falla de permiso.
 * @param {number | string} id
 */
export const borrarRecordatorio = async id => {
  const fuera = alMenosUna(await pedir(supabase.from('recordatorios').delete().eq('id', /** @type {number} */ (id)).select('id')));
  quitarFilas('recordatorios', fuera.map(f => f.id));
  return fuera.length;
};
