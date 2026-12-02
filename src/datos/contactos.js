// Mejoras después de la v4 (contactos a pedido) y S119 (de a uno): los datos de contacto de un creador (RUT,
// teléfono, dirección, correo y `extra`) no se cargan de todos al entrar (cargar.js trae solo la tarifa) y, desde
// S119, la Data API ya no los da directo de la tabla: van por RPC, que anota quién leyó a quién y tiene un tope por hora.
//
// - leerContactos: la fila completa de una persona (las de una fundida, juntas), al abrir su ficha o su editor
//   (contacto_de, hasta 1000 ids). Los creadores de las campañas que la persona ve, sin tope; fuera de ellas, pasadas
//   2000 personas distintas en la última hora, la base contesta VR016 (ErrorGuardado con motivo 'tope-contactos').
//   Nunca va a la copia local (calculo/cache.js deja fuera contactos).
// - contarConDato: cuántos tienen teléfono, RUT o dirección (Auditoría y Kal.AI), sin bajar filas (contar_con_dato).
//   Lo que el equipo editó (tabla `ediciones`) no está en `contactos`: quien llama pasa esos ids (`fuera`, que la base
//   no cuenta) y cuántos lo tienen editado (`suman`), para no contar dos veces a nadie.
// - leerContactosVistos: Más → Auditoría (solo admin), cuántos contactos vio alguien en un período, por día.
import { supabase } from './cliente.js';
import { pedir } from './trabajo.js';

/**
 * Las filas completas de `contactos` de estos ids (sin repetir). Lanza si la base falla (ErrorGuardado).
 * @param {string[]} ids
 * @returns {Promise<any[]>}
 */
export const leerContactos = async ids => {
  const lista = [...new Set((ids || []).map(String))];
  if (!lista.length) return [];
  return (await pedir(supabase.rpc('contacto_de', { p_ids: lista }))) || [];
};

/**
 * Cuántas filas de `contactos` tienen cada campo, sin bajar ninguna. Lanza si la base falla.
 * @param {string[]} campos columnas de `contactos` (telefono, rut, direccion, email)
 * @param {Record<string, {fuera?: string[], suman?: number}>} [editados] por campo: los ids que no cuenta la base y
 *   cuántos se suman (calculo/contacto.js, editadosCon)
 * @returns {Promise<Record<string, number>>}
 */
export const contarConDato = async (campos, editados = {}) => Object.fromEntries(await Promise.all(campos.map(async campo => {
  const { fuera = [], suman = 0 } = editados[campo] || {};
  const n = await pedir(supabase.rpc('contar_con_dato', { p_campo: campo, p_fuera: fuera }));
  return [campo, Number(n ?? 0) + suman];
})));

/**
 * Cuántas personas distintas vio `userId` desde `desde` (ISO o null: todo lo guardado, 90 días): en total y por día
 * (el más reciente primero). Solo admin. Lanza si la base falla.
 * @param {string} userId @param {string | null} desde
 * @returns {Promise<{total: number, dias: [string, number][]}>}
 */
export const leerContactosVistos = async (userId, desde) => {
  /** @type {{dia: string | null, personas: number}[]} */
  const filas = (await pedir(supabase.rpc('contactos_vistos', { p_user_id: userId, p_desde: desde }))) || [];
  return { total: Number(filas.find(f => f.dia === null)?.personas ?? 0),
    dias: filas.filter(f => f.dia !== null).map(f => [String(f.dia), Number(f.personas)]) };
};
