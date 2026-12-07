// S76: repo.js contra un cliente de supabase-js falso con la forma REAL de las respuestas de Auth. En particular,
// GET /admin/users (auth.admin.listUsers) no trae los factores de cada cuenta (GoTrue no los carga en la lista:
// `factors` viene omitido), así que el código activo se lee con auth.admin.mfa.listFactors por cuenta.
import { describe, test, expect } from 'vitest';
import { crearRepo } from './repo.js';

// S118: lo que no mira estas pruebas (sesionViva tiene las suyas)
const SIN_USUARIO = { comoUsuario: () => { throw new Error('no se usa acá'); } };

const adminFalso = ({ factores = {}, fallaFactores = false, borradas = [] } = {}) => {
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
          if (borradas.includes(userId)) return { data: null, error: { code: 'user_not_found', status: 404 } };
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
    const cuentas = await crearRepo(admin, SIN_USUARIO).datosDeCuentas(['u-a', 'u-b']);
    expect(cuentas.get('u-a')).toEqual({ ultimo: '2026-11-01T10:00:00Z', codigo: true });
    expect(cuentas.get('u-b')).toEqual({ ultimo: null, codigo: false });
  });
  test('pregunta los factores solo de las cuentas pedidas (los miembros), no de toda cuenta de Auth', async () => {
    const admin = adminFalso();
    const cuentas = await crearRepo(admin, SIN_USUARIO).datosDeCuentas(['u-a']);
    expect(admin.llamadas).toEqual([['listFactors', 'u-a']]);
    expect(cuentas.get('u-vigia')).toEqual({ ultimo: null, codigo: false });
  });
  test('una cuenta que se eliminó entre leer los miembros y preguntar sus factores no rompe la lista (sin código)',
    async () => {
    // E2E s82 con la suite en paralelo: otro test eliminó a su usuario de prueba mientras un admin abría Ajustes, y
    // "listar" respondía 500 por esa cuenta que ya no está
    const cuentas = await crearRepo(adminFalso({ borradas: ['u-b'] }), SIN_USUARIO).datosDeCuentas(['u-a', 'u-b']);
    expect(cuentas.get('u-a')).toEqual({ ultimo: '2026-11-01T10:00:00Z', codigo: false });
    expect(cuentas.get('u-b')).toEqual({ ultimo: null, codigo: false });
  });
  test('si Auth no responde los factores, lanza (el manejador responde 500)', async () => {
    await expect(crearRepo(adminFalso({ fallaFactores: true }), SIN_USUARIO).datosDeCuentas(['u-a'])).rejects.toThrow();
  });
});

// S104 (SB-04): si la cuenta tiene un código activo, como private.es_miembro de la base (un factor verificado).
describe('tieneCodigo', () => {
  test('true solo con un factor verificado (uno sin verificar no cuenta)', async () => {
    const admin = adminFalso({ factores: {
      'u-a': [{ id: 'f1', factor_type: 'totp', status: 'verified' }],
      'u-b': [{ id: 'f2', factor_type: 'totp', status: 'unverified' }],
    } });
    const repo = crearRepo(admin, SIN_USUARIO);
    expect(await repo.tieneCodigo('u-a')).toBe(true);
    expect(await repo.tieneCodigo('u-b')).toBe(false);
    expect(await repo.tieneCodigo('u-vigia')).toBe(false);
    expect(admin.llamadas).toEqual([['listFactors', 'u-a'], ['listFactors', 'u-b'], ['listFactors', 'u-vigia']]);
  });
  test('si Auth no responde los factores, lanza (el manejador responde 500: nunca se abre por un error)', async () => {
    await expect(crearRepo(adminFalso({ fallaFactores: true }), SIN_USUARIO).tieneCodigo('u-a')).rejects.toThrow();
  });
});

// S80: los correos los manda Auth. La forma real de las respuestas de supabase-js (auth.admin.inviteUserByEmail,
// auth.admin.getUserById, auth.resetPasswordForEmail, auth.admin.updateUserById).
describe('S80 · invitar, recuperación y cuenta confirmada', () => {
  const admin = ({ error = null, confirmada = true } = {}) => {
    const llamadas = [];
    return { llamadas, auth: {
      resetPasswordForEmail: async (...a) => { llamadas.push(['resetPasswordForEmail', ...a]); return { data: error ? null : {}, error }; },
      admin: {
        inviteUserByEmail: async (...a) => { llamadas.push(['inviteUserByEmail', ...a]); return error ? { data: { user: null }, error } : { data: { user: { id: 'u-nueva' } }, error: null }; },
        getUserById: async (id) => (error ? { data: { user: null }, error }
          : { data: { user: { id, email_confirmed_at: confirmada ? '2026-11-01T10:00:00Z' : null } }, error: null }),
        updateUserById: async (...a) => { llamadas.push(['updateUserById', ...a]); return { data: {}, error: null }; },
      } } };
  };
  const FALLA = { code: 'over_email_send_rate_limit', status: 429 };
  test('invitar le pide a Auth la invitación (Auth crea la cuenta y manda el correo) y devuelve el id', async () => {
    const a = admin();
    expect(await crearRepo(a, SIN_USUARIO).invitar('ficticio.n@vonraab.com')).toEqual({ id: 'u-nueva' });
    expect(a.llamadas).toEqual([['inviteUserByEmail', 'ficticio.n@vonraab.com']]);
    expect(await crearRepo(admin({ error: FALLA }), SIN_USUARIO).invitar('x@vonraab.com')).toEqual({ error: FALLA });
  });
  test('enviarRecuperacion le pide a Auth el correo de recuperación', async () => {
    const a = admin();
    expect(await crearRepo(a, SIN_USUARIO).enviarRecuperacion('ficticio.a@vonraab.com')).toEqual({});
    expect(a.llamadas).toEqual([['resetPasswordForEmail', 'ficticio.a@vonraab.com']]);
    expect(await crearRepo(admin({ error: FALLA }), SIN_USUARIO).enviarRecuperacion('x@vonraab.com')).toEqual({ error: FALLA });
  });
  test('cuentaConfirmada: si ya usó un enlace o tiene clave puesta por un admin; si Auth no responde, lanza', async () => {
    expect(await crearRepo(admin(), SIN_USUARIO).cuentaConfirmada('u-a')).toBe(true);
    expect(await crearRepo(admin({ confirmada: false }), SIN_USUARIO).cuentaConfirmada('u-a')).toBe(false);
    await expect(crearRepo(admin({ error: { code: 'x' } }), SIN_USUARIO).cuentaConfirmada('u-a')).rejects.toThrow();
  });
  test('cambiarClave además confirma la cuenta (una invitada sin usar puede entrar con la clave a mano)', async () => {
    const a = admin();
    await crearRepo(a, SIN_USUARIO).cambiarClave('u-a', 'abc123');
    expect(a.llamadas).toEqual([['updateUserById', 'u-a', { password: 'abc123', email_confirm: true }]]);
  });
});

describe('sesionViva (S118)', () => {
  const conFila = (data, error = null) => ({ comoUsuario: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error }) }) }) }) }) });
  test('con la fila de config_equipo (la RLS lo deja leerla): viva', async () => {
    expect(await crearRepo({}, conFila({ id: true })).sesionViva('tok')).toBe(true);
  });
  test('sin fila (la base ya no lo cuenta como miembro): no; si la base falla, lanza (500 con registro, no un 401)', async () => {
    expect(await crearRepo({}, conFila(null)).sesionViva('tok')).toBe(false);
    await expect(crearRepo({}, conFila(null, { code: '500' })).sesionViva('tok')).rejects.toThrow('500');
  });
  test('consulta con la sesión de quien llama, nunca con la clave secreta', async () => {
    const tokens = [];
    const o = { comoUsuario: t => { tokens.push(t); return conFila({ id: true }).comoUsuario(); } };
    await crearRepo({ from: () => { throw new Error('clave secreta'); } }, o).sesionViva('tok-x');
    expect(tokens).toEqual(['tok-x']);
  });
});
