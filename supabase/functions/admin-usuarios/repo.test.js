// S76: repo.js contra un cliente de supabase-js falso con la forma REAL de las respuestas de Auth. En particular,
// GET /admin/users (auth.admin.listUsers) no trae los factores de cada cuenta (GoTrue no los carga en la lista:
// `factors` viene omitido), así que el código activo se lee con auth.admin.mfa.listFactors por cuenta.
import { describe, test, expect } from 'vitest';
import { crearRepo } from './repo.js';

const adminFalso = ({ factores = {}, fallaFactores = false } = {}) => {
  const llamadas = [];
  return {
    llamadas,
    auth: { admin: {
      // la forma real: sin `factors`
      listUsers: async ({ page }) => ({ data: { users: page === 1 ? [
        { id: 'u-a', email: 'ficticio.a@vonraab.com', last_sign_in_at: '2026-11-01T10:00:00Z' },
        { id: 'u-b', email: 'ficticio.b@vonraab.com', last_sign_in_at: null },
        { id: 'u-vigia', email: 'ficticio.vigia@vonraab.com', last_sign_in_at: null },
      ] : [] }, error: null }),
      mfa: {
        listFactors: async ({ userId }) => {
          llamadas.push(['listFactors', userId]);
          if (fallaFactores) return { data: null, error: { code: 'unexpected_failure', status: 500 } };
          return { data: { factors: factores[userId] || [] }, error: null };
        },
      },
    } },
  };
};

describe('datosDeCuentas', () => {
  test('con_codigo sale de listFactors por cuenta, no de listUsers (que no trae los factores)', async () => {
    const admin = adminFalso({ factores: {
      'u-a': [{ id: 'f1', factor_type: 'totp', status: 'verified' }],
      'u-b': [{ id: 'f2', factor_type: 'totp', status: 'unverified' }],
    } });
    const cuentas = await crearRepo(admin).datosDeCuentas(['u-a', 'u-b']);
    expect(cuentas.get('u-a')).toEqual({ ultimo: '2026-11-01T10:00:00Z', codigo: true });
    expect(cuentas.get('u-b')).toEqual({ ultimo: null, codigo: false });
  });
  test('pregunta los factores solo de las cuentas pedidas (los miembros), no de toda cuenta de Auth', async () => {
    const admin = adminFalso();
    const cuentas = await crearRepo(admin).datosDeCuentas(['u-a']);
    expect(admin.llamadas).toEqual([['listFactors', 'u-a']]);
    expect(cuentas.get('u-vigia')).toEqual({ ultimo: null, codigo: false });
  });
  test('si Auth no responde los factores, lanza (el manejador responde 500)', async () => {
    await expect(crearRepo(adminFalso({ fallaFactores: true })).datosDeCuentas(['u-a'])).rejects.toThrow();
  });
});
