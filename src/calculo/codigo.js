// S76: el código de verificación de 6 dígitos (TOTP de Supabase Auth). Lo puro: cuándo se pide después de la clave,
// cómo se limpia lo que se escribe y qué decir si Auth no lo acepta. Sin DOM ni red.

/** Los números del código de la app (Google Authenticator, 1Password…). */
export const CODIGO_LARGO = 6;

/**
 * Qué falta después de la clave:
 * - `listo`: la sesión ya es aal2, o no hace falta código (equipo sin código, o admin con la exigencia apagada).
 * - `pedir`: tiene un código activo (siguiente nivel aal2) y todavía no lo escribió en esta sesión.
 * - `activar`: es admin, se exige el código y todavía no tiene uno: lo activa con el QR antes de entrar.
 * @param {{rol: string, exigir: boolean, actual: string | null, siguiente: string | null}} estado
 * @returns {'listo' | 'pedir' | 'activar'}
 */
export const pasoDeCodigo = ({ rol, exigir, actual, siguiente }) => {
  if (actual === 'aal2') return 'listo';
  if (siguiente === 'aal2') return 'pedir';
  if (rol === 'admin' && exigir) return 'activar';
  return 'listo';
};

/**
 * Solo los números, hasta 6: acepta "123 456" o el código pegado con espacios o guiones.
 * @param {unknown} texto
 * @returns {string}
 */
export const limpiarCodigo = (texto) => String(texto ?? '').replace(/\D/g, '').slice(0, CODIGO_LARGO);

/**
 * @param {string} codigo ya limpio
 * @returns {string} qué le falta, o ''
 */
export const faltaEnCodigo = (codigo) => {
  if (!codigo) return `Escribe el código de ${CODIGO_LARGO} números de tu app.`;
  if (codigo.length < CODIGO_LARGO) return `Al código le faltan números: son ${CODIGO_LARGO}.`;
  return '';
};

/**
 * Un error de Auth al confirmar o activar el código, dicho para el equipo.
 * @param {{code?: string, status?: number, name?: string} | null | undefined} error
 * @returns {string}
 */
export const mensajeDeCodigo = (error) => {
  const codigo = String(error?.code || '');
  const estado = Number(error?.status || 0);
  if (codigo === 'mfa_verification_failed' || codigo === 'mfa_challenge_expired' || codigo === 'mfa_verification_rejected')
    return 'Ese código no sirve. Escribe el que muestra tu app ahora (cambia cada 30 segundos).';
  if (estado === 429 || codigo === 'over_request_rate_limit')
    return 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.';
  if (/^mfa_totp_(enroll|verify)_not_enabled$/.test(codigo))
    return 'Los códigos de verificación no están activados en Supabase. Avísale a quien lo administra.';
  if (!estado || error?.name === 'AuthRetryableFetchError')
    return 'No pudimos conectar con el servidor. Revisa tu conexión y vuelve a intentar.';
  return 'No se pudo confirmar el código. Vuelve a intentar en un momento.';
};
