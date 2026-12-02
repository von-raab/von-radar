// S81: los responsables de campañas y propuestas desde el Radar. Quién puede qué lo decide la base (RLS de
// `responsables`: asigna y quita quien creó el recurso o un admin, y solo a gente del equipo); acá solo se pide.
//
// - `leerEquipo`: la lista para el selector, por la RPC `equipo_asignable` (id y nombre para mostrar; un miembro
//   equipo no puede leer las filas ajenas de `miembros`). Se pide una vez por sesión; `equipoYaLeido` la da sin
//   pedirla, si ya llegó.
// - Agregar y quitar dejan las filas crudas en memoria al día (S62: anotarFilas / quitarFilas), para que un rearmado
//   por un cambio en vivo no deshaga lo recién hecho y la copia local quede igual.
// - Quién asignó y cuándo los pone la base: nunca se mandan.
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { anotarFilas, quitarFilas } from './memoria.js';

/** @typedef {import('../calculo/responsables.js').Responsable} Responsable */

/** @type {Promise<{user_id: string, nombre: string}[]> | null} */
let equipoPedido = null;
/** @type {{user_id: string, nombre: string}[] | null} */
let equipoListo = null;

/**
 * Las personas del equipo que se pueden asignar: `{user_id, nombre}`. Se recuerda; si falla, lanza (ErrorGuardado)
 * y la próxima vez se vuelve a pedir.
 * @returns {Promise<{user_id: string, nombre: string}[]>}
 */
export const leerEquipo = () => {
  if (!equipoPedido) {
    const pedido = pedir(supabase.rpc('equipo_asignable')).then(l => l || []);
    equipoPedido = pedido;
    pedido.then(l => { if (equipoPedido === pedido) equipoListo = l; }, () => { if (equipoPedido === pedido) equipoPedido = null; });
  }
  return equipoPedido;
};
/**
 * La lista del equipo si ya llegó (o null), sin pedirla: para poner un nombre donde no vale la pena un pedido solo
 * para eso (quién creó un enlace público, ui/enlace-publico.js).
 * @returns {{user_id: string, nombre: string}[] | null}
 */
export const equipoYaLeido = () => equipoListo;
/** Olvida la lista del equipo (alguien nuevo que no estaba: se vuelve a pedir). */
export const olvidarEquipo = () => { equipoPedido = null; equipoListo = null; };

/**
 * Deja a alguien a cargo de una campaña o de una propuesta. Devuelve la fila como quedó.
 * @param {{campanaId?: string, propuestaId?: number}} recurso @param {string} userId
 * @returns {Promise<Responsable>}
 */
export const agregarResponsable = async ({ campanaId, propuestaId }, userId) => {
  const filas = alMenosUna(await pedir(supabase.from('responsables')
    .insert({ campana_id: campanaId ?? null, propuesta_id: propuestaId ?? null, user_id: userId })
    .select(COLUMNAS_CARGA.responsables)));
  anotarFilas('responsables', filas);
  return filas[0];
};

/**
 * Quita a alguien (por el id de su fila en `responsables`). Si la base no borra nada (no es quien creó el recurso
 * ni admin), es una falla de permiso.
 * @param {number} id
 */
export const quitarResponsable = async id => {
  alMenosUna(await pedir(supabase.from('responsables').delete().eq('id', id).select('id')));
  quitarFilas('responsables', [id]);
};
