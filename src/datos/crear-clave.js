// S80 · Lo que la página /crear-clave le pide a Supabase Auth, con el cliente anónimo de las páginas públicas
// (cliente-auth-publico.js: sin guardar sesión ni tocar la del Radar). El orden importa:
//   1. verifyOtp({ token_hash, type }) recién cuando la persona aprieta "Crear contraseña": gasta el enlace (un solo
//      uso) y deja una sesión solo en memoria.
//   2. S76: si la cuenta tiene código de verificación, se pide ANTES de cambiar nada (el enlace no salta el segundo
//      factor; Auth además rechaza el cambio con insufficient_aal).
//   3. updateUser({ password }) y después signOut global: se cierran todas las sesiones de esa cuenta (también las de
//      quien tuviera la contraseña vieja) y la persona entra por la pantalla de acceso con la nueva.
// Nada se guarda en el navegador ni se loguea.
import { supabasePublico } from './cliente-auth-publico.js';
import { problemaDeEnlace, problemaDeClave } from '../calculo/crear-clave.js';
import { limpiarCodigo, faltaEnCodigo, mensajeDeCodigo } from '../calculo/codigo.js';

/**
 * @typedef {{ok: true} | {ok: false, enlace: 'vencido' | 'red' | 'espera'} | {ok: false, pedirCodigo: true}
 *   | {ok: false, mensaje: string}} Resultado
 */

/** @param {any} auth el `supabase.auth` (o uno falso en los tests) */
export const crearFlujoClave = (auth) => {
  let verificado = false;   // el enlace ya se gastó: la sesión vive en memoria y un reintento no lo verifica de nuevo

  // S76: ¿la cuenta tiene un código activo que esta sesión no confirmó? Si Auth no responde, decide updateUser.
  const faltaCodigo = async () => {
    try {
      const { data, error } = await auth.mfa.getAuthenticatorAssuranceLevel();
      return !error && data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
    } catch { return false; }
  };

  /** @param {string} clave @returns {Promise<Resultado>} */
  const poner = async (clave) => {
    if (await faltaCodigo()) return { ok: false, pedirCodigo: true };
    let error;
    try { ({ error } = await auth.updateUser({ password: clave })); } catch (e) { error = e; }
    if (error) return { ok: false, .../** @type {any} */ (problemaDeClave(error)) };
    // La contraseña ya quedó: si esto falla, las otras sesiones vencen solas.
    try { await auth.signOut({ scope: 'global' }); } catch { /* nada que hacer */ }
    return { ok: true };
  };

  return {
    /**
     * @param {{token_hash: string, type: string}} enlace @param {string} clave
     * @returns {Promise<Resultado>}
     */
    crear: async (enlace, clave) => {
      if (!verificado) {
        let error;
        try { ({ error } = await auth.verifyOtp({ token_hash: enlace.token_hash, type: enlace.type })); } catch (e) { error = e; }
        if (error) return { ok: false, enlace: problemaDeEnlace(error) };
        verificado = true;
      }
      return poner(clave);
    },
    /**
     * S76: confirma el código de 6 números y termina de crear la contraseña.
     * @param {string} texto @param {string} clave
     * @returns {Promise<Resultado>}
     */
    conCodigo: async (texto, clave) => {
      const code = limpiarCodigo(texto);
      const falta = faltaEnCodigo(code);
      if (falta) return { ok: false, mensaje: falta };
      try {
        const { data, error: e1 } = await auth.mfa.listFactors();
        const factorId = data?.totp?.find(f => f.status === 'verified')?.id;
        if (e1 || !factorId) return { ok: false, mensaje: mensajeDeCodigo(e1 || { status: 400 }) };
        const { error } = await auth.mfa.challengeAndVerify({ factorId, code });
        if (error) return { ok: false, mensaje: mensajeDeCodigo(error) };
      } catch (e) {
        return { ok: false, mensaje: mensajeDeCodigo(e) };
      }
      return poner(clave);
    },
  };
};

/** El flujo de la página, o null si el build no trae la configuración de Supabase. */
export const flujoClave = supabasePublico ? crearFlujoClave(supabasePublico.auth) : null;
