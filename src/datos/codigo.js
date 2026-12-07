// S76: el código de verificación de 6 dígitos (TOTP) con Supabase Auth MFA. Lo usan la pantalla de acceso
// (arranque.js: pedir el código después de la clave, o activarlo si un admin todavía no tiene) y "Código y sesiones"
// (vistas/mi-cuenta.js: activarlo por gusto). La clave del QR nunca se guarda ni se loguea: solo se muestra.
//
//   estado()               nivel de la sesión (aal1/aal2), el siguiente posible y el código activo (factor TOTP
//                          verificado), o lanza si Auth no responde
//   empezarActivacion()    borra los intentos sin confirmar y crea uno nuevo: {ok, factorId, qr, secreto}
//   confirmar(id, código)  challengeAndVerify: con un código bueno la sesión pasa a aal2 (supabase-js la renueva sola)
import { supabase } from './cliente.js';
import { limpiarCodigo, faltaEnCodigo, mensajeDeCodigo } from '../calculo/codigo.js';

/** Cómo aparece el Radar en la app de códigos del teléfono. */
export const NOMBRE_FACTOR = 'Radar Von-Raab';

/** @param {any} auth el `supabase.auth` (o uno falso en los tests) */
export const crearCodigo = (auth) => {
  const factores = async () => {
    const { data, error } = await auth.mfa.listFactors();
    if (error) throw error;
    return data;
  };
  return {
    estado: async () => {
      const { data, error } = await auth.mfa.getAuthenticatorAssuranceLevel();
      if (error || !data) throw error || new Error('sin nivel');
      const f = await factores();
      return { actual: data.currentLevel ?? null, siguiente: data.nextLevel ?? null, factorId: f.totp?.[0]?.id || null };
    },
    empezarActivacion: async () => {
      try {
        const f = await factores();
        // Un QR que alguien abrió y no confirmó queda como factor sin verificar: se borra para no chocar con el nombre.
        for (const x of (f.all || []).filter(x => x.factor_type === 'totp' && x.status !== 'verified'))
          await auth.mfa.unenroll({ factorId: x.id });
        const { data, error } = await auth.mfa.enroll({ factorType: 'totp', friendlyName: NOMBRE_FACTOR, issuer: NOMBRE_FACTOR });
        if (error || !data) return { ok: false, mensaje: mensajeDeCodigo(error) };
        return { ok: true, factorId: data.id, qr: data.totp.qr_code, secreto: data.totp.secret };
      } catch (e) {
        return { ok: false, mensaje: mensajeDeCodigo(e) };
      }
    },
    /** @param {string | null} factorId null: el código activo de la cuenta */
    confirmar: async (factorId, texto) => {
      const code = limpiarCodigo(texto);
      const falta = faltaEnCodigo(code);
      if (falta) return { ok: false, mensaje: falta };
      try {
        const id = factorId || (await factores()).totp?.[0]?.id;
        if (!id) return { ok: false, mensaje: 'No encontramos tu código activo. Sal y vuelve a entrar.' };
        const { error } = await auth.mfa.challengeAndVerify({ factorId: id, code });
        return error ? { ok: false, mensaje: mensajeDeCodigo(error) } : { ok: true };
      } catch (e) {
        return { ok: false, mensaje: mensajeDeCodigo(e) };
      }
    },
  };
};

// Sin configuración no hay cliente ni código; para el typecheck, sin null: arranque.js no llega a pedirlo.
const codigo = /** @type {ReturnType<typeof crearCodigo>} */ (supabase ? crearCodigo(supabase.auth) : null);
export const estadoCodigo = () => codigo.estado();
export const empezarActivacion = () => codigo.empezarActivacion();
/** @param {string | null} factorId @param {string} texto */
export const confirmarCodigo = (factorId, texto) => codigo.confirmar(factorId, texto);
