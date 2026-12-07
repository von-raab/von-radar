// S92: la bandeja de avisos (`avisos`) desde el Radar. Son de cada uno: la RLS deja ver, marcar y archivar solo los
// propios, y nadie los crea por la API (los escriben los triggers de la base). La carga trae los sin leer (T.avisos);
// el panel pide los demás con leerAvisos, de a 50. Solo se mandan las columnas que el cliente escribe (leido_en y
// archivado_en; la hora la pone la base).
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';
import { COLUMNAS_CARGA } from './cargar.js';
/** @import { CambiosDe } from './tipos-de-la-base.js' */

/** Cuántos trae el panel por vez. */
export const LIMITE_AVISOS = 50;

/** @typedef {import('../calculo/bandeja.js').Aviso} Aviso */

const columnas = () => COLUMNAS_CARGA.avisos;
// La hora la repone la base (private.marcar_aviso): lo que se manda solo dice "marcado".
const ahora = () => new Date().toISOString();

/**
 * Los avisos no archivados de quien entró (leídos y sin leer), más nuevos primero. Con `antes`, los de antes de esa
 * hora ("Ver más").
 * @param {{antes?: string | null, limite?: number}} [o]
 * @returns {Promise<Aviso[]>}
 */
export const leerAvisos = async ({ antes = null, limite = LIMITE_AVISOS } = {}) => {
  let q = supabase.from('avisos').select(columnas()).is('archivado_en', null);
  if (antes) q = q.lt('creado', antes);
  return (await pedir(q.order('creado', { ascending: false }).order('id', { ascending: false }).limit(limite))) || [];
};

/** @param {CambiosDe<'avisos'>} cambio @param {(number | string)[]} ids @returns {Promise<Aviso[]>} */
const cambiar = async (cambio, ids) => {
  if (!ids.length) return [];
  // los ids pueden llegar como texto (de la página): PostgREST los compara igual
  return alMenosUna(await pedir(supabase.from('avisos').update(cambio).in('id', /** @type {number[]} */ (ids))
    .select(columnas())));
};

/** Marca esos avisos como leídos. Devuelve cómo quedaron. @param {(number | string)[]} ids */
export const marcarLeidos = ids => cambiar({ leido_en: ahora() }, ids);
/** Deshacer "leído": los deja sin leer (si ya llegó otro del mismo grupo, la base deja este leído). @param {(number | string)[]} ids */
export const marcarSinLeer = ids => cambiar({ leido_en: null }, ids);

/** "Marcar todo como leído": todos los propios sin leer. Devuelve los que cambiaron (para Deshacer). */
export const marcarTodoLeido = async () =>
  (await pedir(supabase.from('avisos').update({ leido_en: ahora() }).is('leido_en', null).select(columnas()))) || [];

/** Archiva un aviso (sale de la bandeja y queda leído). @param {number | string} id @returns {Promise<Aviso>} */
export const archivarAviso = async id => (await cambiar({ archivado_en: ahora() }, [id]))[0];
/** Deshacer "Archivar". @param {number | string} id @returns {Promise<Aviso>} */
export const desarchivarAviso = async id => (await cambiar({ archivado_en: null }, [id]))[0];
