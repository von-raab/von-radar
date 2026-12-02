// Mejoras después de la v4 (contactos a pedido): los datos de contacto de un creador (RUT, teléfono, dirección, correo
// y `extra`) ya no se cargan de todos al entrar (cargar.js trae solo la tarifa de quien la tiene). Se leen acá:
//
// - leerContactos: la fila completa de una persona (las de una fundida, juntas), al abrir su ficha o su editor. Un
//   pedido chico, como formularios.js o las fotos. Nunca va a la copia local (calculo/cache.js deja fuera contactos).
// - contarConDato: cuántos tienen teléfono, RUT o dirección (Auditoría y Kal.AI), con count=exact y sin filas (HEAD).
//   Lo que el equipo editó (tabla `ediciones`) no está en `contactos`: quien llama pasa esos ids (`fuera`, que la base
//   no cuenta) y cuántos lo tienen editado (`suman`), para no contar dos veces a nadie.
import { supabase } from './cliente.js';
import { pedir } from './trabajo.js';
import { COLUMNAS_CONTACTO } from './cargar.js';

/**
 * Las filas completas de `contactos` de estos ids (sin repetir). Lanza si la base falla (ErrorGuardado).
 * @param {string[]} ids
 * @returns {Promise<any[]>}
 */
export const leerContactos = async ids => {
  const lista = [...new Set((ids || []).map(String))];
  if (!lista.length) return [];
  return (await pedir(supabase.from('contactos').select(COLUMNAS_CONTACTO).in('persona_id', lista))) || [];
};

// Una lista de PostgREST con cada valor entre comillas (un id con coma o comillas no rompe el filtro).
const enLista = ids => `(${ids.map(id => `"${String(id).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`;

/**
 * Cuántas filas de `contactos` tienen cada campo, sin bajar ninguna. Lanza si la base falla.
 * @param {string[]} campos columnas de `contactos` (telefono, rut, direccion, email)
 * @param {Record<string, {fuera?: string[], suman?: number}>} [editados] por campo: los ids que no cuenta la base y
 *   cuántos se suman (calculo/contacto.js, editadosCon)
 * @returns {Promise<Record<string, number>>}
 */
export const contarConDato = async (campos, editados = {}) => Object.fromEntries(await Promise.all(campos.map(async campo => {
  const { fuera = [], suman = 0 } = editados[campo] || {};
  let q = supabase.from('contactos').select('persona_id', { count: 'exact', head: true }).not(campo, 'is', null);
  if (fuera.length) q = q.not('persona_id', 'in', enLista(fuera));
  const { count, error } = await q;
  if (error) throw new Error('No se pudo contar');
  return [campo, (count ?? 0) + suman];
})));
