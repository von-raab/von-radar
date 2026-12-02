// S59: lo puro de la sección Usuarios de Ajustes (solo en B, solo admin). Las reglas (usuario, clave, rol) son las
// mismas que aplica la Edge Function admin-usuarios: vienen de su reglas.js, la única fuente. Acá, además, lo que
// necesita la pantalla: qué campo del alta falla primero y cómo decir el último acceso.
import { validarUsuario, validarClave, validarRol } from '../../supabase/functions/admin-usuarios/reglas.js';

export { CLAVE_MINIMA, DOMINIO, ROLES, emailDeUsuario, usuarioDeEmail, validarUsuario, validarClave, validarRol }
  from '../../supabase/functions/admin-usuarios/reglas.js';

/**
 * El primer problema del alta, en el orden del formulario, o null si se puede crear. S80: lo normal es crear por
 * correo (la persona crea su contraseña con el enlace); la contraseña solo se valida con "Sin correo: definir una
 * contraseña ahora" (`conClave`).
 * @param {{usuario: string, clave: string, rol: string, conClave: boolean}} alta
 * @returns {{campo: 'usuario' | 'clave' | 'rol', mensaje: string} | null}
 */
export const validarAlta = ({ usuario, clave, rol, conClave }) => {
  const u = validarUsuario(usuario); if (u) return { campo: 'usuario', mensaje: u };
  const c = conClave ? validarClave(clave) : ''; if (c) return { campo: 'clave', mensaje: c };
  const r = validarRol(rol); if (r) return { campo: 'rol', mensaje: r };
  return null;
};

const mismoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const hora = d => d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * "Nunca entró", "Hoy, 10:30", "Ayer, 09:05" o la fecha corta ("20 oct 2026").
 * @param {string | null} iso
 * @param {Date} ahora
 */
export const ultimoAccesoTxt = (iso, ahora) => {
  if (!iso) return 'Nunca entró';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Nunca entró';
  if (mismoDia(d, ahora)) return `Hoy, ${hora(d)}`;
  const ayer = new Date(ahora); ayer.setDate(ayer.getDate() - 1);
  if (mismoDia(d, ayer)) return `Ayer, ${hora(d)}`;
  return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
};
