// S59: la Edge Function admin-usuarios, sin red: el manejador con un repositorio en memoria (el de verdad, contra
// Supabase, es repo.js; ese lo prueba el E2E pruebas/s59-usuarios-admin.spec.mjs en la CI).
import { describe, test, expect, beforeEach, vi } from 'vitest';
import { crearManejador } from './manejador.js';

const ORIGEN = 'https://von-radar.vercel.app';
const ADMIN = { id: 'u-admin', email: 'ficticio.admin@vonraab.com' };

/** Un repositorio en memoria con la misma interfaz que repo.js. */
const repoFalso = () => {
  const cuentas = new Map([[ADMIN.id, { id: ADMIN.id, email: ADMIN.email, clave: 'xxxxxx', ultimo: '2026-11-01T10:00:00Z' }],
    ['u-eq', { id: 'u-eq', email: 'ficticio.equipo@vonraab.com', clave: 'yyyyyy', ultimo: null }]]);
  const miembros = new Map([
    [ADMIN.email, { email: ADMIN.email, rol: 'admin', nombre: 'Admin Ficticio', user_id: ADMIN.id, created_at: '2026-10-01' }],
    ['ficticio.equipo@vonraab.com', { email: 'ficticio.equipo@vonraab.com', rol: 'equipo', nombre: null, user_id: 'u-eq', created_at: '2026-10-02' }],
  ]);
  const tokens = new Map([['tok-admin', ADMIN.id], ['tok-equipo', 'u-eq'], ['tok-sinmiembro', 'u-nadie']]);
  let n = 0;
  const sesiones = new Map([[ADMIN.id, 1], ['u-eq', 2]]);   // cuántas sesiones abiertas tiene cada cuenta
  return {
    cuentas, miembros, tokens, sesiones,
    usuarioDeToken: async t => (tokens.has(t) ? { id: tokens.get(t) } : null),
    miembroPorUserId: async id => [...miembros.values()].find(m => m.user_id === id) || null,
    miembroPorEmail: async e => miembros.get(e) || null,
    listarMiembros: async () => [...miembros.values()],
    ultimosAccesos: async () => new Map([...cuentas.values()].map(c => [c.id, c.ultimo])),
    contarAdmins: async () => [...miembros.values()].filter(m => m.rol === 'admin').length,
    crearCuenta: async (email, clave) => {
      if ([...cuentas.values()].some(c => c.email === email)) return { error: { code: 'email_exists', status: 422 } };
      const id = `u-${++n}`; cuentas.set(id, { id, email, clave, ultimo: null }); return { id };
    },
    guardarMiembro: async m => { miembros.set(m.email, { created_at: '2026-11-05', ...m }); return {}; },
    cambiarClave: async (id, clave) => { cuentas.get(id).clave = clave; return {}; },
    cerrarSesiones: async id => { sesiones.set(id, 0); return {}; },
    cuentaPorEmail: async email => [...cuentas.values()].find(c => c.email === email)?.id || null,
    cambiarRol: async (email, rol) => { miembros.get(email).rol = rol; return {}; },
    borrarCuenta: async id => { cuentas.delete(id); for (const m of miembros.values()) if (m.user_id === id) m.user_id = null; return {}; },
    borrarMiembro: async email => { miembros.delete(email); return {}; },
  };
};

let repo, manejar;
beforeEach(() => { repo = repoFalso(); manejar = crearManejador({ repo }); });

const pedir = (cuerpo, { token = 'tok-admin', origen = ORIGEN, metodo = 'POST' } = {}) =>
  manejar(new Request('http://x/functions/v1/admin-usuarios', {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(origen ? { Origin: origen } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: metodo === 'POST' ? JSON.stringify(cuerpo) : undefined,
  }));
const json = async r => ({ status: r.status, ...(await r.json()) });

describe('acceso', () => {
  test('OPTIONS responde el preflight con CORS para el Radar', async () => {
    const r = await pedir(null, { metodo: 'OPTIONS', token: null });
    expect(r.status).toBe(204);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGEN);
  });
  test('sin sesión: 401', async () => {
    expect(await json(await pedir({ accion: 'listar' }, { token: null }))).toMatchObject({ status: 401, error: expect.stringMatching(/sesión/) });
  });
  test('con un token que Auth no reconoce: 401', async () => {
    expect((await pedir({ accion: 'listar' }, { token: 'tok-falso' })).status).toBe(401);
  });
  test('un miembro equipo: 403', async () => {
    expect(await json(await pedir({ accion: 'listar' }, { token: 'tok-equipo' }))).toMatchObject({ status: 403, error: expect.stringMatching(/Solo un admin/) });
  });
  test('alguien sin membresía: 403', async () => {
    expect((await pedir({ accion: 'listar' }, { token: 'tok-sinmiembro' })).status).toBe(403);
  });
  test('otro método: 405', async () => {
    expect((await pedir(null, { metodo: 'GET' })).status).toBe(405);
  });
  test('una acción desconocida: 400', async () => {
    expect((await pedir({ accion: 'volar' })).status).toBe(400);
  });
  test('un cuerpo que no es JSON: 400', async () => {
    const r = await manejar(new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer tok-admin' }, body: '{no' }));
    expect(r.status).toBe(400);
  });
});

describe('listar', () => {
  test('devuelve los miembros con su usuario, rol, último acceso y cuál soy yo', async () => {
    const r = await json(await pedir({ accion: 'listar' }));
    expect(r.status).toBe(200);
    const admin = r.usuarios.find(u => u.email === ADMIN.email);
    expect(admin).toMatchObject({ usuario: 'ficticio.admin', rol: 'admin', ultimo_acceso: '2026-11-01T10:00:00Z', yo: true, con_cuenta: true });
    expect(r.usuarios.find(u => u.usuario === 'ficticio.equipo')).toMatchObject({ yo: false, ultimo_acceso: null });
  });
});

describe('crear', () => {
  test('crea la cuenta (con clave corta de 6) y la fila de miembros con user_id', async () => {
    const r = await json(await pedir({ accion: 'crear', usuario: 'Prueba.Nueva', clave: 'abc123', nombre: ' Prueba Nueva ', rol: 'equipo' }));
    expect(r.status).toBe(201);
    expect(r.usuario).toMatchObject({ email: 'prueba.nueva@vonraab.com', usuario: 'prueba.nueva', rol: 'equipo', nombre: 'Prueba Nueva' });
    const m = repo.miembros.get('prueba.nueva@vonraab.com');
    expect(repo.cuentas.get(m.user_id).clave).toBe('abc123');
  });
  test('la respuesta nunca trae la clave', async () => {
    const r = await pedir({ accion: 'crear', usuario: 'prueba.x', clave: 'clave-secreta-1', rol: 'equipo' });
    expect(await r.text()).not.toContain('clave-secreta-1');
  });
  test('clave muy corta: 400, sin crear nada', async () => {
    const r = await json(await pedir({ accion: 'crear', usuario: 'prueba.c', clave: '12345', rol: 'equipo' }));
    expect(r).toMatchObject({ status: 400, error: expect.stringMatching(/al menos 6/) });
    expect(repo.miembros.has('prueba.c@vonraab.com')).toBe(false);
  });
  test('usuario de otro dominio o rol inválido: 400', async () => {
    expect((await pedir({ accion: 'crear', usuario: 'x@example.com', clave: 'abcdef', rol: 'equipo' })).status).toBe(400);
    expect((await pedir({ accion: 'crear', usuario: 'x', clave: 'abcdef', rol: 'jefe' })).status).toBe(400);
  });
  test('usuario que ya existe: 409', async () => {
    const r = await json(await pedir({ accion: 'crear', usuario: 'ficticio.equipo', clave: 'abcdef', rol: 'equipo' }));
    expect(r).toMatchObject({ status: 409, error: 'Ese usuario ya existe.' });
  });
  test('S65 · H-bug 19: una cuenta de Auth sin fila en miembros se recupera: fila con el rol pedido y la clave escrita', async () => {
    repo.cuentas.set('u-huerfana', { id: 'u-huerfana', email: 'prueba.huerfana@vonraab.com', clave: 'vieja1', ultimo: null });
    repo.sesiones.set('u-huerfana', 3);
    const r = await json(await pedir({ accion: 'crear', usuario: 'prueba.huerfana', clave: 'nueva1', nombre: 'Huérfana', rol: 'admin' }));
    expect(r.status).toBe(201);
    expect(r.usuario).toMatchObject({ usuario: 'prueba.huerfana', rol: 'admin', nombre: 'Huérfana', con_cuenta: true });
    expect(repo.miembros.get('prueba.huerfana@vonraab.com')).toMatchObject({ rol: 'admin', user_id: 'u-huerfana' });
    expect(repo.cuentas.get('u-huerfana').clave).toBe('nueva1');
    expect(repo.sesiones.get('u-huerfana')).toBe(0);
    // y no creó otra cuenta
    expect([...repo.cuentas.values()].filter(c => c.email === 'prueba.huerfana@vonraab.com')).toHaveLength(1);
  });
  test('S65: si no puede guardar la fila de una cuenta recuperada, no borra esa cuenta (no la creó)', async () => {
    repo.cuentas.set('u-huerfana', { id: 'u-huerfana', email: 'prueba.huerfana@vonraab.com', clave: 'vieja1', ultimo: null });
    repo.guardarMiembro = async () => ({ error: { message: 'x' } });
    const r = await pedir({ accion: 'crear', usuario: 'prueba.huerfana', clave: 'nueva1', rol: 'equipo' });
    expect(r.status).toBe(500);
    expect(repo.cuentas.has('u-huerfana')).toBe(true);
  });
  test('si la fila de miembros falla, borra la cuenta recién creada', async () => {
    repo.guardarMiembro = async () => ({ error: { message: 'x' } });
    const r = await pedir({ accion: 'crear', usuario: 'prueba.r', clave: 'abcdef', rol: 'equipo' });
    expect(r.status).toBe(500);
    expect([...repo.cuentas.values()].some(c => c.email === 'prueba.r@vonraab.com')).toBe(false);
  });
  test('Auth rechaza la clave por débil: 400 con mensaje claro', async () => {
    repo.crearCuenta = async () => ({ error: { code: 'weak_password', status: 422 } });
    expect(await json(await pedir({ accion: 'crear', usuario: 'prueba.d', clave: 'abcdef', rol: 'equipo' })))
      .toMatchObject({ status: 400, error: expect.stringMatching(/muy corta/) });
  });
  test('no escribe la clave en los logs', async () => {
    const espia = [vi.spyOn(console, 'log'), vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    repo.guardarMiembro = async () => ({ error: { message: 'x' } });
    await pedir({ accion: 'crear', usuario: 'prueba.l', clave: 'no-me-logees', rol: 'equipo' });
    for (const e of espia) {
      expect(JSON.stringify(e.mock.calls)).not.toContain('no-me-logees');
      e.mockRestore();
    }
  });
});

describe('cambiar_clave', () => {
  test('cambia la clave de la cuenta', async () => {
    expect((await pedir({ accion: 'cambiar_clave', usuario: 'ficticio.equipo', clave: 'nueva1' })).status).toBe(200);
    expect(repo.cuentas.get('u-eq').clave).toBe('nueva1');
  });
  test('clave corta: 400', async () => {
    expect((await pedir({ accion: 'cambiar_clave', usuario: 'ficticio.equipo', clave: 'abc' })).status).toBe(400);
  });
  test('S65 · H-seg 1: cierra todas las sesiones abiertas de esa cuenta', async () => {
    expect((await pedir({ accion: 'cambiar_clave', usuario: 'ficticio.equipo', clave: 'nueva1' })).status).toBe(200);
    expect(repo.sesiones.get('u-eq')).toBe(0);
  });
  test('S65: si Auth no acepta la clave, no cierra sesiones', async () => {
    repo.cambiarClave = async () => ({ error: { code: 'weak_password', status: 422 } });
    expect((await pedir({ accion: 'cambiar_clave', usuario: 'ficticio.equipo', clave: 'nueva1' })).status).toBe(400);
    expect(repo.sesiones.get('u-eq')).toBe(2);
  });
  test('S65: si no puede cerrar las sesiones, lo dice (la clave ya cambió)', async () => {
    repo.cerrarSesiones = async () => ({ error: { code: '42501' } });
    const r = await json(await pedir({ accion: 'cambiar_clave', usuario: 'ficticio.equipo', clave: 'nueva1' }));
    expect(r).toMatchObject({ status: 500, error: expect.stringMatching(/sesiones/) });
    expect(repo.cuentas.get('u-eq').clave).toBe('nueva1');
  });
  test('S65: la propia clave no se cambia acá (cerraría la sesión en uso): se hace con "Cambiar mi contraseña"', async () => {
    const r = await json(await pedir({ accion: 'cambiar_clave', usuario: 'ficticio.admin', clave: 'nueva1' }));
    expect(r).toMatchObject({ status: 400, error: expect.stringMatching(/Cambiar mi contraseña/) });
    expect(repo.cuentas.get(ADMIN.id).clave).toBe('xxxxxx');
    expect(repo.sesiones.get(ADMIN.id)).toBe(1);
  });
  test('usuario que no existe: 404', async () => {
    expect((await pedir({ accion: 'cambiar_clave', usuario: 'nadie', clave: 'abcdef' })).status).toBe(404);
  });
});

describe('cambiar_rol', () => {
  test('sube a admin a un miembro equipo', async () => {
    expect((await pedir({ accion: 'cambiar_rol', usuario: 'ficticio.equipo', rol: 'admin' })).status).toBe(200);
    expect(repo.miembros.get('ficticio.equipo@vonraab.com').rol).toBe('admin');
  });
  test('un admin no se quita el rol a sí mismo', async () => {
    repo.miembros.get('ficticio.equipo@vonraab.com').rol = 'admin';   // aunque haya otro admin
    const r = await json(await pedir({ accion: 'cambiar_rol', usuario: 'ficticio.admin', rol: 'equipo' }));
    expect(r).toMatchObject({ status: 400, error: expect.stringMatching(/a ti mismo/) });
    expect(repo.miembros.get(ADMIN.email).rol).toBe('admin');
  });
  test('no deja el sistema sin admins', async () => {
    // otro admin (no quien llama) es el único que queda además de quien llama → se puede bajar; si fuera el último, no
    repo.miembros.get('ficticio.equipo@vonraab.com').rol = 'admin';
    repo.contarAdmins = async () => 1;
    const r = await json(await pedir({ accion: 'cambiar_rol', usuario: 'ficticio.equipo', rol: 'equipo' }));
    expect(r).toMatchObject({ status: 400, error: expect.stringMatching(/al menos un admin/) });
  });
  test('si la base lo frena (S64: trigger VR001, otro admin se bajó a la vez), el mismo mensaje claro', async () => {
    repo.miembros.get('ficticio.equipo@vonraab.com').rol = 'admin';
    repo.cambiarRol = async () => ({ error: { code: 'VR001' } });
    const r = await json(await pedir({ accion: 'cambiar_rol', usuario: 'ficticio.equipo', rol: 'equipo' }));
    expect(r).toMatchObject({ status: 400, error: 'Tiene que quedar al menos un admin.' });
  });
});

describe('eliminar', () => {
  test('borra la cuenta y la fila de miembros', async () => {
    expect((await pedir({ accion: 'eliminar', usuario: 'ficticio.equipo' })).status).toBe(200);
    expect(repo.cuentas.has('u-eq')).toBe(false);
    expect(repo.miembros.has('ficticio.equipo@vonraab.com')).toBe(false);
  });
  test('un admin no se elimina a sí mismo', async () => {
    const r = await json(await pedir({ accion: 'eliminar', usuario: 'ficticio.admin@vonraab.com' }));
    expect(r).toMatchObject({ status: 400, error: expect.stringMatching(/tu propia cuenta/) });
    expect(repo.cuentas.has(ADMIN.id)).toBe(true);
  });
  test('no elimina al último admin', async () => {
    repo.miembros.get('ficticio.equipo@vonraab.com').rol = 'admin';
    repo.contarAdmins = async () => 1;
    expect((await pedir({ accion: 'eliminar', usuario: 'ficticio.equipo' })).status).toBe(400);
  });
  test('a un admin primero lo baja de rol: si la base lo frena (S64, VR001), no borra la cuenta', async () => {
    repo.miembros.get('ficticio.equipo@vonraab.com').rol = 'admin';
    repo.cambiarRol = async () => ({ error: { code: 'VR001' } });
    const r = await json(await pedir({ accion: 'eliminar', usuario: 'ficticio.equipo' }));
    expect(r).toMatchObject({ status: 400, error: 'Tiene que quedar al menos un admin.' });
    expect(repo.cuentas.has('u-eq')).toBe(true);
    expect(repo.miembros.has('ficticio.equipo@vonraab.com')).toBe(true);
  });
  test('si la base frena el borrado de la fila (VR001), el mismo mensaje claro', async () => {
    repo.borrarMiembro = async () => ({ error: { code: 'VR001' } });
    const r = await json(await pedir({ accion: 'eliminar', usuario: 'ficticio.equipo' }));
    expect(r).toMatchObject({ status: 400, error: 'Tiene que quedar al menos un admin.' });
  });
  test('un miembro sin cuenta todavía: borra solo la fila', async () => {
    repo.miembros.set('pendiente@vonraab.com', { email: 'pendiente@vonraab.com', rol: 'equipo', user_id: null });
    expect((await pedir({ accion: 'eliminar', usuario: 'pendiente' })).status).toBe(200);
    expect(repo.miembros.has('pendiente@vonraab.com')).toBe(false);
  });
  test('usuario que no existe: 404', async () => {
    expect((await pedir({ accion: 'eliminar', usuario: 'nadie' })).status).toBe(404);
  });
});
