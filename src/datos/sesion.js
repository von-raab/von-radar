// La sesión del Radar (S18): entrar con email y contraseña, salir y saber quién es y qué rol tiene. No hay registro:
// las cuentas las crea un admin (docs/supabase.md).
//
// S65: la pantalla de acceso no tiene "¿Olvidaste tu contraseña?". S80: si alguien la olvida, un admin le manda el
// enlace para crear una nueva (Ajustes → Usuarios → Enviar enlace; la página es /crear-clave, datos/crear-clave.js) o
// se la cambia a mano, y eso cierra sus sesiones abiertas. Cada uno cambia la suya
// con cambiarMiClave ("Cambiar mi contraseña", en el menú Más).
//
// El rol se lee de `miembros` (nunca de user_metadata, que el propio usuario puede cambiar). La UI lo
// usa solo para ocultar lo que el rol no permite; la seguridad de verdad la pone la RLS de la base.
import { supabase, clienteDesechable, olvidarSesion } from './cliente.js';
import { emailDeUsuario } from '../calculo/usuario.js';
import { opcionesCaptcha } from '../calculo/captcha.js';
import { MSJ_SIN_RESPUESTA } from '../calculo/carga.js';

const enLinea = () => globalThis.navigator?.onLine === true;

/**
 * Lo mismo que exige Supabase Auth (config.toml y dashboard): 6 caracteres o más, el mínimo que permite Supabase, sin
 * caracteres obligatorios (S59: decisión del equipo, es una herramienta interna). La función admin-usuarios usa el
 * mismo número (supabase/functions/admin-usuarios/reglas.js).
 */
export const CLAVE_MINIMA = 6;
/**
 * Qué le falta a una contraseña nueva para cumplir la política, en palabras, o '' si la cumple. Solo el largo.
 * @param {string} clave
 * @returns {string}
 */
export const faltaEnClave = clave =>
  (clave || '').length < CLAVE_MINIMA ? `Le falta: ${CLAVE_MINIMA} caracteres como mínimo.` : '';

// Los errores de Auth, dichos para el equipo. Nunca se muestra el mensaje técnico tal cual.
const mensajeDe = (error, contexto) => {
  const codigo = error?.code || '';
  const estado = error?.status || 0;
  // S71: Auth rechazó el token de Turnstile (vencido, ya usado o falso). También es un 400: va antes.
  if (codigo === 'captcha_failed') return 'No pudimos completar la verificación. Márcala otra vez y vuelve a entrar.';
  if (codigo === 'invalid_credentials' || (contexto === 'entrar' && estado === 400))
    return 'El usuario o la contraseña no coinciden.';   // el campo dice "Usuario o correo" (2026-11-17)
  if (codigo === 'email_not_confirmed') return 'Todavía no creaste tu contraseña. Abre el enlace del correo de bienvenida, o pídele a un admin que te lo reenvíe.';
  if (codigo === 'weak_password') return `Esa contraseña no cumple la política: ${CLAVE_MINIMA} caracteres o más.`;
  if (codigo === 'same_password') return 'La contraseña nueva tiene que ser distinta de la anterior.';
  if (estado === 429 || codigo === 'over_request_rate_limit' || codigo === 'over_email_send_rate_limit')
    return 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.';
  // S106 (R1): sin respuesta (status 0) o 540 (proyecto en pausa) con el aparato en línea no es la conexión de quien
  // entra: puede que la base esté en pausa. Sin red en el aparato, sí.
  if (!estado || estado === 540 || error?.name === 'AuthRetryableFetchError') {
    return enLinea() ? MSJ_SIN_RESPUESTA
      : 'No pudimos conectar con el servidor. Revisa tu conexión y vuelve a intentar.';
  }
  return 'No se pudo completar. Vuelve a intentar en un momento.';
};

// S65: Auth ya no tiene esa sesión (la cerró un cambio de clave), la cuenta no existe o el token no sirve. Un error de
// red (status 0) no cuenta: sin conexión no se bota a nadie.
const sesionMuerta = error => {
  if (!error) return false;
  if (error.name === 'AuthSessionMissingError' || error.code === 'session_not_found') return true;
  return error.status === 401 || error.status === 403;
};

/**
 * La sesión guardada en este navegador, o null. Desde S65 le pregunta a Auth si sigue viva (getUser): si un admin le
 * cambió la clave, sus sesiones se borraron y acá se vuelve a pedir entrar (y se borra de este navegador).
 */
export const sesionActual = async () => {
  const { data, error: errorSesion } = await supabase.auth.getSession();
  // S106 (R1): auth-js no pudo renovar el token por la red (base en pausa, wifi a medias) y devuelve la sesión en null
  // con el error. La sesión sigue guardada: se lanza el error (de red, status 0 o 5xx) para que el arranque lo diga con
  // "Reintentar" en vez de mandar a Entrar.
  if (errorSesion?.name === 'AuthRetryableFetchError') throw errorSesion;
  const s = data.session || null;
  if (!s) return null;
  const { error } = await supabase.auth.getUser();
  if (sesionMuerta(error)) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => null);
    return null;
  }
  return s;
};

/**
 * Entra con email y contraseña. S71: con el CAPTCHA encendido, `captchaToken` es el token de Turnstile (de un solo
 * uso: después de cada intento el widget se reinicia).
 * @param {string} email
 * @param {string} clave
 * @param {string} [captchaToken]
 * @returns {Promise<{ok: true, sesion: any} | {ok: false, mensaje: string}>}
 */
export const entrar = async (email, clave, captchaToken) => {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: emailDeUsuario(email), password: clave, ...opcionesCaptcha(captchaToken) });
  if (error || !data.session) return { ok: false, mensaje: mensajeDe(error, 'entrar') };
  return { ok: true, sesion: data.session };
};

/**
 * Guarda una contraseña nueva para quien tiene la sesión. Auth conserva esta sesión y cierra las otras de la cuenta.
 * @param {string} clave
 * @returns {Promise<{ok: true} | {ok: false, mensaje: string}>}
 */
export const cambiarClave = async clave => {
  const { error } = await supabase.auth.updateUser({ password: clave });
  return error ? { ok: false, mensaje: mensajeDe(error, 'cambiar') } : { ok: true };
};

/**
 * S65 · "Cambiar mi contraseña": verifica la actual volviendo a entrar (signInWithPassword, con el correo de la
 * sesión) y recién entonces guarda la nueva con cambiarClave. La política es la de siempre: 6 o más, sin caracteres
 * obligatorios. `campo` dice qué campo marcar. Nunca se loguea ninguna de las dos.
 * S71: esa verificación es un signInWithPassword, así que con el CAPTCHA encendido en Auth también lleva el token
 * de Turnstile (`captchaToken`, del widget del diálogo). No se usa `updateUser({currentPassword})`: Auth solo lo
 * revisa si el proyecto tiene encendido "Require current password", y si no, lo ignora en silencio.
 * S76: la verificación va en un cliente desechable (clienteDesechable, sin persistencia), no en el de la pestaña:
 * así la sesión en uso no se reemplaza por una aal1 (a quien tiene código Auth le rechazaría updateUser con
 * insufficient_aal, y un admin perdería lo de admin hasta volver a entrar). La sesión de verificación se cierra al
 * tiro (signOut local: solo esa); si no se pudo, Auth igual la cierra al cambiar la clave (cierra todas menos la de
 * updateUser).
 * @param {string} actual
 * @param {string} nueva
 * @param {string} [captchaToken]
 * @returns {Promise<{ok: true} | {ok: false, mensaje: string, campo?: 'actual' | 'nueva'}>}
 */
export const cambiarMiClave = async (actual, nueva, captchaToken) => {
  if (!actual) return { ok: false, campo: 'actual', mensaje: 'Escribe tu contraseña actual.' };
  const falta = faltaEnClave(nueva);
  if (falta) return { ok: false, campo: 'nueva', mensaje: falta };
  if (actual === nueva) return { ok: false, campo: 'nueva', mensaje: 'La contraseña nueva tiene que ser distinta de la actual.' };
  const { data } = await supabase.auth.getSession();
  const email = data.session?.user?.email;
  if (!email) return { ok: false, mensaje: 'Tu sesión se cerró. Vuelve a entrar y prueba otra vez.' };
  const verificador = clienteDesechable().auth;
  const { error } = await verificador.signInWithPassword({ email, password: actual, ...opcionesCaptcha(captchaToken) });
  if (error) {
    const malActual = error.code === 'invalid_credentials' || (error.status === 400 && error.code !== 'captcha_failed');
    return { ok: false, campo: malActual ? 'actual' : undefined,
      mensaje: malActual ? 'La contraseña actual no es esa.' : mensajeDe(error, 'entrar') };
  }
  await verificador.signOut({ scope: 'local' }).catch(() => null);
  const r = await cambiarClave(nueva);
  return r.ok ? r : { ...r, campo: 'nueva' };
};

/**
 * S76 · "Cerrar mis otras sesiones" (Código y sesiones): cierra la sesión de la cuenta en los otros computadores y teléfonos
 * (Auth revoca sus refresh tokens; al renovar o recargar vuelven a pedir entrar) y conserva la de este aparato.
 * @returns {Promise<{ok: true} | {ok: false, mensaje: string}>}
 */
export const cerrarOtrasSesiones = async () => {
  const { error } = await supabase.auth.signOut({ scope: 'others' });
  return error ? { ok: false, mensaje: mensajeDe(error, 'cerrar') } : { ok: true };
};

/** Avisa cuando la sesión se cierra (también si se cerró en otra pestaña). */
export const alSalir = f => supabase.auth.onAuthStateChange(evento => {
  if (evento === 'SIGNED_OUT') f();
});

// Cuánto se espera a Auth al salir. Con red, cerrar la sesión tarda menos de un segundo.
const TOPE_SALIR_MS = 3000;
const conTope = (promesa, ms) => Promise.race([promesa, new Promise(listo => setTimeout(() => listo({ error: 'tope' }), ms))]);
const sinRed = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * Antes de salir: manda lo pendiente (la actividad de S20, los errores de S48) mientras todavía hay sesión, y espera
 * a que termine. Sin red no se intenta (con el token vencido, cada envío pasaría por unos 25 s de reintentos de la
 * renovación); si el navegador cree que hay red pero no llega nada, se espera unos segundos como mucho. Si algo falla,
 * se sale igual. @param {Array<() => Promise<unknown>>} tareas
 */
export const mandarPendiente = async (tareas) => {
  if (sinRed()) return;
  await conTope(Promise.all(tareas.map(t => Promise.resolve().then(t).catch(() => null))), TOPE_SALIR_MS);
};

/**
 * Cierra la sesión de este navegador (y la invalida en el servidor). Si no se puede avisar a Auth, la borra igual de
 * este navegador: sin red y con el token vencido (el computador estuvo suspendido), supabase-js intenta renovarlo
 * unos 25 s y devuelve el error sin borrar nada, y la próxima persona que abriera el Radar en este aparato entraría
 * sola con esta cuenta. Sin red no se espera; si el navegador cree que hay pero Auth no contesta, unos segundos.
 */
export const salir = async () => {
  if (!sinRed()) {
    const r = await conTope(supabase.auth.signOut({ scope: 'local' }).catch(error => ({ error })), TOPE_SALIR_MS);
    if (!r?.error) return;
  }
  olvidarSesion();
  // Ya sin sesión guardada, signOut no va a la red: solo avisa SIGNED_OUT (a esta pestaña y a las otras).
  await conTope(supabase.auth.signOut({ scope: 'local' }).catch(() => null), TOPE_SALIR_MS);
};

/**
 * La fila de `miembros` de quien tiene la sesión, o null si no es miembro. La RLS solo le deja ver la
 * suya, así que alguien sin membresía recibe 0 filas. Si la base falla, lanza un Error con `status` (0 sin respuesta).
 * @param {string} userId
 * @returns {Promise<{email: string, rol: 'equipo' | 'admin', nombre: string | null} | null>}
 */
export const miMembresia = async userId => {
  const { data, error, status } = await supabase.from('miembros')
    .select('email, rol, nombre').eq('user_id', userId).maybeSingle();
  // Con el estado HTTP y el mensaje de supabase-js (como cargar.js): el arranque distingue con errorDeAcceso la base
  // en pausa o caída (5xx, sin respuesta) de un error propio de la base. El mensaje no se muestra nunca.
  if (error) throw Object.assign(new Error(error.message || 'No se pudo leer la membresía'), { status, code: error.code });
  // rol: 'equipo' o 'admin', lo asegura el check miembros_rol_valido de la base
  return /** @type {{email: string, rol: 'equipo' | 'admin', nombre: string | null} | null} */ (data || null);
};
