// La sesión del Radar (S18): entrar con email y contraseña, recuperar la contraseña, salir y saber
// quién es y qué rol tiene. No hay registro: las cuentas las crea un admin (docs/supabase.md).
//
// El rol se lee de `miembros` (nunca de user_metadata, que el propio usuario puede cambiar). La UI lo
// usa solo para ocultar lo que el rol no permite; la seguridad de verdad la pone la RLS de la base.
import { supabase } from './cliente.js';
import { emailDeUsuario } from '../calculo/usuario.js';

/** Lo mismo que exige Supabase Auth (config.toml y dashboard): 10 o más, con minúsculas, mayúsculas y dígitos. */
export const CLAVE_MINIMA = 10;
/**
 * Qué le falta a una contraseña nueva para cumplir la política, en palabras, o '' si la cumple.
 * @param {string} clave
 * @returns {string}
 */
export const faltaEnClave = clave => {
  const falta = [];
  if ((clave || '').length < CLAVE_MINIMA) falta.push(`${CLAVE_MINIMA} caracteres como mínimo`);
  if (!/[a-z]/.test(clave || '')) falta.push('una minúscula');
  if (!/[A-Z]/.test(clave || '')) falta.push('una mayúscula');
  if (!/[0-9]/.test(clave || '')) falta.push('un número');
  return falta.length ? 'Le falta: ' + falta.join(', ') + '.' : '';
};

// Los errores de Auth, dichos para el equipo. Nunca se muestra el mensaje técnico tal cual.
const mensajeDe = (error, contexto) => {
  const codigo = error?.code || '';
  const estado = error?.status || 0;
  if (codigo === 'invalid_credentials' || (contexto === 'entrar' && estado === 400))
    return 'El correo o la contraseña no coinciden.';
  if (codigo === 'email_not_confirmed') return 'Esta cuenta todavía no está confirmada. Pídele al admin que la revise.';
  if (codigo === 'weak_password') return 'Esa contraseña no cumple la política: 10 caracteres o más, con minúsculas, mayúsculas y números, y que no esté filtrada en internet.';
  if (codigo === 'same_password') return 'La contraseña nueva tiene que ser distinta de la anterior.';
  if (estado === 429 || codigo === 'over_request_rate_limit' || codigo === 'over_email_send_rate_limit')
    return 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.';
  if (!estado || error?.name === 'AuthRetryableFetchError')
    return 'No pudimos conectar con el servidor. Revisa tu conexión y vuelve a intentar.';
  return 'No se pudo completar. Vuelve a intentar en un momento.';
};

/** La sesión guardada en este navegador, o null. */
export const sesionActual = async () => {
  const { data } = await supabase.auth.getSession();
  return data.session || null;
};

/**
 * Entra con email y contraseña.
 * @param {string} email
 * @param {string} clave
 * @returns {Promise<{ok: true, sesion: any} | {ok: false, mensaje: string}>}
 */
export const entrar = async (email, clave) => {
  const { data, error } = await supabase.auth.signInWithPassword({ email: emailDeUsuario(email), password: clave });
  if (error || !data.session) return { ok: false, mensaje: mensajeDe(error, 'entrar') };
  return { ok: true, sesion: data.session };
};

/**
 * Manda el correo de "¿Olvidaste tu contraseña?". El enlace vuelve a esta misma página. Por seguridad,
 * la respuesta no dice si el correo tiene cuenta.
 * @param {string} email
 */
export const pedirRestablecer = async email => {
  const { error } = await supabase.auth.resetPasswordForEmail(emailDeUsuario(email), {
    redirectTo: location.origin + location.pathname,
  });
  return error ? { ok: false, mensaje: mensajeDe(error, 'restablecer') } : { ok: true };
};

/**
 * Guarda una contraseña nueva para quien tiene la sesión (la del enlace de recuperación).
 * @param {string} clave
 */
export const cambiarClave = async clave => {
  const { error } = await supabase.auth.updateUser({ password: clave });
  return error ? { ok: false, mensaje: mensajeDe(error, 'cambiar') } : { ok: true };
};

/** Avisa cuando la página se abrió desde el enlace de recuperación de contraseña. */
export const alRecuperarClave = f => supabase.auth.onAuthStateChange(evento => {
  if (evento === 'PASSWORD_RECOVERY') f();
});

/** Avisa cuando la sesión se cierra (también si se cerró en otra pestaña). */
export const alSalir = f => supabase.auth.onAuthStateChange(evento => {
  if (evento === 'SIGNED_OUT') f();
});

/** Cierra la sesión de este navegador (y la invalida en el servidor). */
export const salir = async () => {
  await supabase.auth.signOut({ scope: 'local' });
};

/**
 * La fila de `miembros` de quien tiene la sesión, o null si no es miembro. La RLS solo le deja ver la
 * suya, así que alguien sin membresía recibe 0 filas.
 * @param {string} userId
 * @returns {Promise<{email: string, rol: 'equipo' | 'admin', nombre: string | null} | null>}
 */
export const miMembresia = async userId => {
  const { data, error } = await supabase.from('miembros')
    .select('email, rol, nombre').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('No se pudo leer la membresía');
  return data || null;
};
