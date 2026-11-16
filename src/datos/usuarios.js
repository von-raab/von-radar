// S59: la gestión de usuarios del admin (solo en B). Todo pasa por la Edge Function `admin-usuarios`
// (supabase/functions/admin-usuarios/): crear una cuenta o cambiar una clave necesita la clave secreta, que vive solo
// en la función. El frontend manda el JWT de la sesión (supabase-js lo pone solo) y la función exige rol admin.
// Lanza ErrorUsuarios con el mensaje que devolvió la función (ya dicho para el equipo) y su status.
import { supabase } from './cliente.js';

export class ErrorUsuarios extends Error {
  /** @param {string} mensaje @param {number} status */
  constructor(mensaje, status) { super(mensaje); this.name = 'ErrorUsuarios'; this.status = status; }
}

/**
 * @param {Record<string, unknown>} cuerpo
 * @returns {Promise<any>}
 */
const llamar = async (cuerpo) => {
  if (!supabase) throw new ErrorUsuarios('El Radar no tiene configurado Supabase.', 0);
  let r;
  try {
    r = await supabase.functions.invoke('admin-usuarios', { body: cuerpo });
  } catch {
    throw new ErrorUsuarios('No pudimos conectar con el servidor. Revisa tu conexión y vuelve a intentar.', 0);
  }
  if (!r.error) return r.data;
  const respuesta = r.error.context;
  const status = respuesta && typeof respuesta.status === 'number' ? respuesta.status : 0;
  let mensaje = '';
  try { mensaje = (await respuesta.json())?.error || ''; } catch { /* no era JSON */ }
  if (!mensaje) {
    mensaje = status === 404 ? 'La función de usuarios todavía no está publicada en Supabase. Avísale a quien la administra.'
      : status ? 'No se pudo completar. Vuelve a intentar en un momento.'
        : 'No pudimos conectar con el servidor. Revisa tu conexión y vuelve a intentar.';
  }
  throw new ErrorUsuarios(mensaje, status);
};

/**
 * @typedef {{email: string, usuario: string, nombre: string | null, rol: 'equipo' | 'admin', con_cuenta: boolean,
 *   ultimo_acceso: string | null, con_codigo?: boolean, creado: string | null, yo: boolean}} Usuario
 */

/** @returns {Promise<Usuario[]>} */
export const listarUsuarios = async () => (await llamar({ accion: 'listar' }))?.usuarios || [];

/** @param {{usuario: string, clave: string, nombre: string, rol: string}} alta @returns {Promise<Usuario>} */
export const crearUsuario = async ({ usuario, clave, nombre, rol }) =>
  (await llamar({ accion: 'crear', usuario, clave, nombre, rol }))?.usuario;

/** @param {string} usuario @param {string} clave */
export const cambiarClaveDe = (usuario, clave) => llamar({ accion: 'cambiar_clave', usuario, clave });

/** @param {string} usuario @param {'equipo' | 'admin'} rol */
export const cambiarRolDe = (usuario, rol) => llamar({ accion: 'cambiar_rol', usuario, rol });

/** @param {string} usuario */
export const eliminarUsuario = (usuario) => llamar({ accion: 'eliminar', usuario });

/** S76: le quita el código de verificación a alguien que perdió el teléfono (cierra sus sesiones). @param {string} usuario */
export const quitarCodigoDe = (usuario) => llamar({ accion: 'quitar_factor', usuario });
