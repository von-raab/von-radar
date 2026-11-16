// S80 · El flujo de /crear-clave contra un `auth` falso con la forma de supabase-js: el enlace se verifica recién al
// crear la contraseña, una sola vez; con segundo factor (S76) pide el código antes de cambiarla.
import { describe, test, expect } from 'vitest';
import { crearFlujoClave } from './crear-clave.js';

const ENLACE = { token_hash: 'a'.repeat(56), type: 'invite' };

const authFalso = ({ verificar = null, actualizar = [], factores = [], nivel = null, desafio = null } = {}) => {
  const llamadas = [];
  const cola = [...actualizar];
  let aal = 'aal1';
  return {
    llamadas,
    verifyOtp: async (p) => { llamadas.push(['verifyOtp', p]); return { data: {}, error: verificar }; },
    updateUser: async (p) => { llamadas.push(['updateUser', p]); return { data: {}, error: cola.length ? cola.shift() : null }; },
    signOut: async (p) => { llamadas.push(['signOut', p]); return { error: null }; },
    mfa: {
      getAuthenticatorAssuranceLevel: async () => (nivel === 'falla' ? { data: null, error: { status: 500 } }
        : { data: { currentLevel: aal, nextLevel: factores.length ? 'aal2' : 'aal1' }, error: null }),
      listFactors: async () => ({ data: { totp: factores, all: factores }, error: null }),
      challengeAndVerify: async (p) => { llamadas.push(['challengeAndVerify', p]); if (!desafio) aal = 'aal2'; return { data: {}, error: desafio }; },
    },
  };
};
const nombres = auth => auth.llamadas.map(l => l[0]);

describe('crearFlujoClave', () => {
  test('verifica el enlace, pone la contraseña y cierra todas las sesiones (queda listo para entrar)', async () => {
    const auth = authFalso();
    const r = await crearFlujoClave(auth).crear(ENLACE, 'abc123');
    expect(r).toEqual({ ok: true });
    expect(auth.llamadas).toEqual([['verifyOtp', ENLACE], ['updateUser', { password: 'abc123' }], ['signOut', { scope: 'global' }]]);
  });
  test('enlace vencido o usado: no intenta cambiar nada', async () => {
    const auth = authFalso({ verificar: { code: 'otp_expired', status: 403 } });
    expect(await crearFlujoClave(auth).crear(ENLACE, 'abc123')).toEqual({ ok: false, enlace: 'vencido' });
    expect(nombres(auth)).toEqual(['verifyOtp']);
  });
  test('sin red al verificar: se puede reintentar y vuelve a verificar (el enlace no se gastó)', async () => {
    const auth = authFalso({ verificar: { name: 'AuthRetryableFetchError', status: 0 } });
    const flujo = crearFlujoClave(auth);
    expect(await flujo.crear(ENLACE, 'abc123')).toEqual({ ok: false, enlace: 'red' });
    await flujo.crear(ENLACE, 'abc123');
    expect(nombres(auth)).toEqual(['verifyOtp', 'verifyOtp']);
  });
  test('si falla al poner la contraseña, el reintento no vuelve a verificar el enlace (ya se gastó)', async () => {
    const auth = authFalso({ actualizar: [{ code: 'same_password' }] });
    const flujo = crearFlujoClave(auth);
    expect(await flujo.crear(ENLACE, 'abc123')).toEqual({ ok: false, mensaje: 'Esa es la contraseña que ya tenías. Escribe otra.' });
    expect(await flujo.crear(ENLACE, 'otra12')).toEqual({ ok: true });
    expect(nombres(auth)).toEqual(['verifyOtp', 'updateUser', 'updateUser', 'signOut']);
  });
  test('S76: con código de verificación activo lo pide ANTES de cambiar la contraseña', async () => {
    const auth = authFalso({ factores: [{ id: 'f1', status: 'verified' }] });
    const flujo = crearFlujoClave(auth);
    expect(await flujo.crear(ENLACE, 'abc123')).toEqual({ ok: false, pedirCodigo: true });
    expect(nombres(auth)).toEqual(['verifyOtp']);
    expect(await flujo.conCodigo('123 456', 'abc123')).toEqual({ ok: true });
    expect(auth.llamadas.slice(1)).toEqual([['challengeAndVerify', { factorId: 'f1', code: '123456' }],
      ['updateUser', { password: 'abc123' }], ['signOut', { scope: 'global' }]]);
  });
  test('S76: un código malo no cambia la contraseña', async () => {
    const auth = authFalso({ factores: [{ id: 'f1', status: 'verified' }], desafio: { code: 'mfa_verification_failed' } });
    const flujo = crearFlujoClave(auth);
    await flujo.crear(ENLACE, 'abc123');
    const r = await flujo.conCodigo('000000', 'abc123');
    expect(r.ok).toBe(false);
    expect(r.mensaje).toBeTruthy();
    expect(nombres(auth)).not.toContain('updateUser');
    expect((await flujo.conCodigo('12', 'abc123')).ok).toBe(false);
  });
  test('S76: si Auth igual rechaza por falta de código (insufficient_aal), se pide', async () => {
    const auth = authFalso({ nivel: 'falla', actualizar: [{ code: 'insufficient_aal', status: 401 }] });
    expect(await crearFlujoClave(auth).crear(ENLACE, 'abc123')).toEqual({ ok: false, pedirCodigo: true });
  });
  test('si cerrar las sesiones falla, la contraseña igual quedó creada', async () => {
    const auth = authFalso();
    auth.signOut = async () => { throw new Error('sin red'); };
    expect(await crearFlujoClave(auth).crear(ENLACE, 'abc123')).toEqual({ ok: true });
  });
  test('si supabase-js lanza (sin red), no revienta: dice que no hay conexión', async () => {
    const auth = authFalso();
    auth.verifyOtp = async () => { throw new TypeError('Failed to fetch'); };
    expect(await crearFlujoClave(auth).crear(ENLACE, 'abc123')).toEqual({ ok: false, enlace: 'red' });
  });
});
