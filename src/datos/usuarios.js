// S59: la gestión de usuarios del admin (solo en B). Todo pasa por la Edge Function `admin-usuarios`
// (supabase/functions/admin-usuarios/): crear una cuenta o cambiar una clave necesita la clave secreta, que vive solo
// en la función. El frontend manda el JWT de la sesión (supabase-js lo pone solo) y la función exige rol admin.
// Lanza ErrorUsuarios con el mensaje que devolvió la función (ya dicho para el equipo), su status y, si lo trae, su
// código (S80: 'correo_sin_configurar', 'correo_no_enviado', 'tope_de_enlaces': la pantalla ofrece la clave a mano).
import { supabase } from './cliente.js';

export class ErrorUsuarios extends Error {
  /** @param {string} mensaje @param {number} status @param {string} [codigo] */
  constructor(mensaje, status, codigo = '') { super(mensaje); this.name = 'ErrorUsuarios'; this.status = status; this.codigo = codigo; }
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
  let mensaje = '', codigo = '';
  try { const c = await respuesta.json(); mensaje = c?.error || ''; codigo = c?.codigo || ''; } catch { /* no era JSON */ }
  if (!mensaje) {
    mensaje = status === 404 ? 'La función de usuarios todavía no está publicada en Supabase. Avísale a quien la administra.'
      : status ? 'No se pudo completar. Vuelve a intentar en un momento.'
        : 'No pudimos conectar con el servidor. Revisa tu conexión y vuelve a intentar.';
  }
  throw new ErrorUsuarios(mensaje, status, codigo);
};

/**
 * @typedef {{email: string, usuario: string, nombre: string | null, rol: 'equipo' | 'admin', con_cuenta: boolean,
 *   ultimo_acceso: string | null, con_codigo?: boolean, creado: string | null, yo: boolean}} Usuario
 */

/** @returns {Promise<Usuario[]>} */
export const listarUsuarios = async () => (await llamar({ accion: 'listar' }))?.usuarios || [];

/**
 * S80: sin `clave`, Auth le manda a la persona el correo para que cree su contraseña; con `clave`, se crea sin correo.
 * @param {{usuario: string, clave?: string, nombre: string, rol: string}} alta @returns {Promise<Usuario>}
 */
export const crearUsuario = async ({ usuario, clave, nombre, rol }) =>
  (await llamar({ accion: 'crear', usuario, nombre, rol, ...(clave ? { clave } : {}) }))?.usuario;

/** S80: le manda (de nuevo) el correo con el enlace para crear su contraseña. Tope: 5 por hora. @param {string} usuario */
export const enviarEnlaceA = (usuario) => llamar({ accion: 'enviar_enlace', usuario });

/** @param {string} usuario @param {string} clave */
export const cambiarClaveDe = (usuario, clave) => llamar({ accion: 'cambiar_clave', usuario, clave });

/** @param {string} usuario @param {'equipo' | 'admin'} rol */
export const cambiarRolDe = (usuario, rol) => llamar({ accion: 'cambiar_rol', usuario, rol });

/** @param {string} usuario */
export const eliminarUsuario = (usuario) => llamar({ accion: 'eliminar', usuario });

/** S76: le quita el código de verificación a alguien que perdió el teléfono (cierra sus sesiones). @param {string} usuario */
export const quitarCodigoDe = (usuario) => llamar({ accion: 'quitar_factor', usuario });
