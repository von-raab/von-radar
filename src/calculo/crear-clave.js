// S80 · Lo puro de la página /crear-clave (crear-clave.html): la persona llega desde el correo de invitación o de
// recuperación (supabase/templates/) con ?token_hash=…&type=invite|recovery, escribe su contraseña dos veces y recién
// al apretar el botón se verifica el enlace (así un antivirus que lo abre no lo gasta). Sin DOM ni red.
//
// La política de claves es la de siempre (decisión del equipo): 6 caracteres o más, sin otras reglas.
import { CLAVE_MINIMA, CLAVE_MAXIMA } from '../../supabase/functions/admin-usuarios/reglas.js';

/** Los tipos de enlace que acepta la página: los dos que manda admin-usuarios. Ningún otro (magiclink, email_change…). */
export const TIPOS_DE_ENLACE = Object.freeze(['invite', 'recovery']);

/**
 * @param {string} busqueda `location.search`
 * @returns {{token_hash: string, type: 'invite' | 'recovery'} | null} null: el enlace está incompleto o no es de estos
 */
export const leerEnlace = (busqueda) => {
  const q = new URLSearchParams(String(busqueda || ''));
  const token_hash = q.get('token_hash') || '';
  const type = q.get('type') || '';
  if (!TIPOS_DE_ENLACE.includes(type) || !/^[A-Za-z0-9_-]{20,200}$/.test(token_hash)) return null;
  return { token_hash, type: /** @type {'invite' | 'recovery'} */ (type) };
};

/**
 * @param {string} clave @param {string} repetida
 * @returns {{campo: 'clave' | 'repetir', mensaje: string} | null}
 */
export const validarClaves = (clave, repetida) => {
  const c = typeof clave === 'string' ? clave : '';
  if (!c) return { campo: 'clave', mensaje: 'Escribe tu contraseña.' };
  if (c.length < CLAVE_MINIMA) return { campo: 'clave', mensaje: `La contraseña tiene que tener al menos ${CLAVE_MINIMA} caracteres.` };
  if (c.length > CLAVE_MAXIMA) return { campo: 'clave', mensaje: `La contraseña puede tener hasta ${CLAVE_MAXIMA} caracteres.` };
  if (!repetida) return { campo: 'repetir', mensaje: 'Escribe la contraseña otra vez.' };
  if (repetida !== c) return { campo: 'repetir', mensaje: 'Las dos contraseñas no coinciden.' };
  return null;
};

/** Lo que dice la página en cada caso. */
export const TEXTOS = Object.freeze({
  red: 'No pudimos conectar. Revisa tu conexión y vuelve a intentar: el enlace sigue sirviendo.',
  espera: 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.',
  vencido: Object.freeze({ titulo: 'Este enlace ya no sirve',
    texto: 'Venció o ya se usó: dura 24 horas y sirve una sola vez. Pídele a un admin que te lo reenvíe (Ajustes → Usuarios del Radar).' }),
  incompleto: Object.freeze({ titulo: 'Este enlace está incompleto',
    texto: 'Ábrelo de nuevo desde el correo, o copia la dirección entera. Si sigue sin abrir, pídele a un admin que te lo reenvíe.' }),
  sinConfig: Object.freeze({ titulo: 'El Radar no está bien instalado', texto: 'Avísale a quien lo administra.' }),
  lista: Object.freeze({ titulo: 'Contraseña creada', texto: 'Ya puedes entrar al Radar con tu usuario y tu contraseña nueva.' }),
});

const sinRed = (error) => {
  const estado = Number(error?.status || 0);
  return !estado || estado >= 500 || error?.name === 'AuthRetryableFetchError';
};

/**
 * Qué pasó al verificar el enlace (verifyOtp). Auth responde lo mismo para uno vencido y uno ya usado.
 * @param {any} error
 * @returns {'vencido' | 'red' | 'espera'}
 */
export const problemaDeEnlace = (error) => {
  if (Number(error?.status) === 429 || error?.code === 'over_request_rate_limit') return 'espera';
  if (sinRed(error)) return 'red';
  return 'vencido';
};

/**
 * Qué pasó al guardar la contraseña (updateUser), con el enlace ya verificado.
 * @param {any} error
 * @returns {{pedirCodigo: true} | {mensaje: string}}
 */
export const problemaDeClave = (error) => {
  const codigo = String(error?.code || '');
  // S76: la cuenta tiene código de verificación y esta sesión todavía no lo confirmó.
  if (codigo === 'insufficient_aal') return { pedirCodigo: true };
  if (codigo === 'same_password') return { mensaje: 'Esa es la contraseña que ya tenías. Escribe otra.' };
  if (codigo === 'weak_password') return { mensaje: `La contraseña tiene que tener al menos ${CLAVE_MINIMA} caracteres.` };
  if (Number(error?.status) === 429) return { mensaje: TEXTOS.espera };
  if (!Number(error?.status) || error?.name === 'AuthRetryableFetchError') return { mensaje: TEXTOS.red };
  if ([401, 403].includes(Number(error?.status))) return { mensaje: 'El enlace ya no sirve. Pídele a un admin que te lo reenvíe.' };
  return { mensaje: 'No se pudo guardar la contraseña. Vuelve a intentar en un momento.' };
};
