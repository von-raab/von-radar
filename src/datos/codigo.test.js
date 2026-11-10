// S76: el código de verificación contra Supabase Auth MFA, con un `auth` falso (la misma forma que supabase.auth).
import { describe, test, expect } from 'vitest';
import { crearCodigo, NOMBRE_FACTOR } from './codigo.js';

const authFalso = ({ actual = 'aal1', siguiente = 'aal1', factores = [], falla = {} } = {}) => {
  const llamadas = [];
  const lista = [...factores];
  const ok = (data) => ({ data, error: null });
  return {
    llamadas, lista,
    mfa: {
      getAuthenticatorAssuranceLevel: async () => (falla.aal ? { data: null, error: falla.aal } : ok({ currentLevel: actual, nextLevel: siguiente })),
      listFactors: async () => ok({ all: lista, totp: lista.filter(f => f.factor_type === 'totp' && f.status === 'verified'), phone: [] }),
      unenroll: async ({ factorId }) => { llamadas.push(['unenroll', factorId]); lista.splice(lista.findIndex(f => f.id === factorId), 1); return ok({ id: factorId }); },
      enroll: async (p) => {
        llamadas.push(['enroll', p]);
        if (falla.enroll) return { data: null, error: falla.enroll };
        lista.push({ id: 'f-nuevo', factor_type: 'totp', status: 'unverified', friendly_name: p.friendlyName });
        return ok({ id: 'f-nuevo', type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'ABCDEF', uri: 'otpauth://x' } });
      },
      challengeAndVerify: async (p) => {
        llamadas.push(['verificar', p]);
        return p.code === '123456' ? ok({ access_token: 't' }) : { data: null, error: { code: 'mfa_verification_failed', status: 422 } };
      },
    },
  };
};

describe('estado', () => {
  test('el nivel de la sesión y el código activo (si hay)', async () => {
    const auth = authFalso({ siguiente: 'aal2', factores: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] });
    expect(await crearCodigo(auth).estado()).toEqual({ actual: 'aal1', siguiente: 'aal2', factorId: 'f1' });
  });
  test('sin código', async () => {
    expect(await crearCodigo(authFalso()).estado()).toEqual({ actual: 'aal1', siguiente: 'aal1', factorId: null });
  });
  test('si Auth no responde, lanza', async () => {
    await expect(crearCodigo(authFalso({ falla: { aal: { status: 0 } } })).estado()).rejects.toThrow();
  });
});

describe('empezarActivacion', () => {
  test('borra los intentos sin confirmar y crea uno nuevo con el nombre del Radar: devuelve QR y clave', async () => {
    const auth = authFalso({ factores: [{ id: 'f-viejo', factor_type: 'totp', status: 'unverified' }] });
    const r = await crearCodigo(auth).empezarActivacion();
    expect(r).toEqual({ ok: true, factorId: 'f-nuevo', qr: 'data:image/svg+xml;utf-8,<svg/>', secreto: 'ABCDEF' });
    expect(auth.llamadas[0]).toEqual(['unenroll', 'f-viejo']);
    expect(auth.llamadas[1]).toEqual(['enroll', { factorType: 'totp', friendlyName: NOMBRE_FACTOR, issuer: NOMBRE_FACTOR }]);
  });
  test('un código ya confirmado no se toca', async () => {
    const auth = authFalso({ factores: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] });
    await crearCodigo(auth).empezarActivacion();
    expect(auth.llamadas.some(([q, id]) => q === 'unenroll' && id === 'f1')).toBe(false);
  });
  test('si Auth no deja activarlo, el mensaje para el equipo', async () => {
    const auth = authFalso({ falla: { enroll: { code: 'mfa_totp_enroll_not_enabled', status: 422 } } });
    expect(await crearCodigo(auth).empezarActivacion())
      .toEqual({ ok: false, mensaje: 'Los códigos de verificación no están activados en Supabase. Avísale a quien lo administra.' });
  });
});

describe('confirmar', () => {
  test('limpia lo escrito y confirma con challengeAndVerify', async () => {
    const auth = authFalso();
    expect(await crearCodigo(auth).confirmar('f1', '123 456')).toEqual({ ok: true });
    expect(auth.llamadas.at(-1)).toEqual(['verificar', { factorId: 'f1', code: '123456' }]);
  });
  test('un código incompleto no llega a Auth', async () => {
    const auth = authFalso();
    expect(await crearCodigo(auth).confirmar('f1', '12')).toEqual({ ok: false, mensaje: 'Al código le faltan números: son 6.' });
    expect(auth.llamadas).toEqual([]);
  });
  test('un código equivocado', async () => {
    expect((await crearCodigo(authFalso()).confirmar('f1', '000000')).mensaje).toMatch(/no sirve/);
  });
  test('sin factor (null) usa el código activo de la cuenta', async () => {
    const auth = authFalso({ siguiente: 'aal2', factores: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] });
    expect(await crearCodigo(auth).confirmar(null, '123456')).toEqual({ ok: true });
    expect(auth.llamadas.at(-1)).toEqual(['verificar', { factorId: 'f1', code: '123456' }]);
  });
});
