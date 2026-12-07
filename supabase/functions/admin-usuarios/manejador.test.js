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
  // S76: cada token con su nivel (aal2 = entró con clave y código). El admin de siempre ya confirmó su código.
  const tokens = new Map([['tok-admin', { id: ADMIN.id, aal: 'aal2' }], ['tok-admin-aal1', { id: ADMIN.id, aal: 'aal1' }],
    ['tok-equipo', { id: 'u-eq', aal: 'aal1' }], ['tok-sinmiembro', { id: 'u-nadie', aal: 'aal1' }]]);
  const factores = new Map([[ADMIN.id, 1]]);   // S76: cuántos códigos verificados tiene cada cuenta
  const registro = [];                         // S76: las filas que la función deja en `actividad`
  const config = { exigir: true };             // S76: config_equipo.exigir_codigo_admins
  let n = 0;
  const reloj = { ahora: new Date('2026-11-16T12:00:00Z') };   // S80: la hora de las filas del registro
  const correos = { enviados: [], falla: '' };
  const sesiones = new Map([[ADMIN.id, 1], ['u-eq', 2]]);   // cuántas sesiones abiertas tiene cada cuenta
  const vencidas = new Set();
  return {
    cuentas, miembros, tokens, sesiones, factores, registro, config, reloj, correos,
    usuarioDeToken: async t => (tokens.has(t) ? { ...tokens.get(t) } : null),
    // S118: la base ya no cuenta como miembro a quien está en `vencidas` (sesión de más de sesion_dias, o borrada)
    vencidas,
    sesionViva: async t => !vencidas.has(t),
    exigirCodigo: async () => config.exigir,
    tieneCodigo: async id => (factores.get(id) || 0) > 0,
    miembroPorUserId: async id => [...miembros.values()].find(m => m.user_id === id) || null,
    miembroPorEmail: async e => miembros.get(e) || null,
    listarMiembros: async () => [...miembros.values()],
    datosDeCuentas: async () => new Map([...cuentas.values()].map(c => [c.id, { ultimo: c.ultimo, codigo: (factores.get(c.id) || 0) > 0 }])),
    // Como GoTrue (adminUserDeleteFactor): borra el factor y baja las sesiones a aal1, pero NO las cierra.
    quitarFactores: async id => { const n = factores.get(id) || 0; factores.set(id, 0); return { n }; },
    registrar: async (userId, tipo, detalle) => { registro.push({ userId, tipo, detalle, creado: reloj.ahora.toISOString() }); return {}; },
    // S80: los correos los manda Auth (invitación o recuperación). `correos.falla`: el código de error de Auth.
    // Como GoTrue: invitar a un correo sin cuenta la crea sin confirmar; a una sin confirmar, reenvía; a una
    // confirmada, email_exists. Si el envío falla, la invitación no deja la cuenta creada.
    invitar: async (email) => {
      const c = [...cuentas.values()].find(x => x.email === email);
      if (c && c.confirmada !== false) return { error: { code: 'email_exists', status: 422 } };
      if (correos.falla) return { error: { code: correos.falla, status: correos.falla === 'over_email_send_rate_limit' ? 429 : 500 } };
      const id = c?.id || `u-${++n}`;
      if (!c) cuentas.set(id, { id, email, clave: null, ultimo: null, confirmada: false });
      correos.enviados.push({ tipo: 'invite', email });
      return { id };
    },
    enviarRecuperacion: async (email) => {
      if (correos.falla) return { error: { code: correos.falla, status: 500 } };
      correos.enviados.push({ tipo: 'recovery', email });
      return {};
    },
    cuentaConfirmada: async id => cuentas.get(id)?.confirmada !== false,
    contarEnlaces: async (usuario, desde) => registro.filter(f => f.tipo === 'admin_enviar_enlace' && f.detalle?.usuario === usuario && f.creado >= desde).length,
    contarAdmins: async () => [...miembros.values()].filter(m => m.rol === 'admin').length,
    crearCuenta: async (email, clave) => {
      if ([...cuentas.values()].some(c => c.email === email)) return { error: { code: 'email_exists', status: 422 } };
      const id = `u-${++n}`; cuentas.set(id, { id, email, clave, ultimo: null }); return { id };
    },
    guardarMiembro: async m => { miembros.set(m.email, { created_at: '2026-11-05', ...m }); return {}; },
    cambiarClave: async (id, clave) => { Object.assign(cuentas.get(id), { clave, confirmada: true }); return {}; },
    cerrarSesiones: async id => { sesiones.set(id, 0); return {}; },
    cuentaPorEmail: async email => [...cuentas.values()].find(c => c.email === email)?.id || null,
    cambiarRol: async (email, rol) => { miembros.get(email).rol = rol; return {}; },
    borrarCuenta: async id => { cuentas.delete(id); for (const m of miembros.values()) if (m.user_id === id) m.user_id = null; return {}; },
    borrarMiembro: async email => { miembros.delete(email); return {}; },
  };
};

let repo, manejar;
beforeEach(() => { repo = repoFalso(); manejar = crearManejador({ repo, ahora: () => repo.reloj.ahora }); });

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
  test('S118: un token válido para Auth cuya sesión la base ya no cuenta (más de sesion_dias): 401', async () => {
    const cuentasAntes = repo.cuentas.size;
    repo.vencidas.add('tok-admin');
    expect(await json(await pedir({ accion: 'listar' }, { token: 'tok-admin' }))).toMatchObject({ status: 401, error: expect.stringMatching(/venció/) });
    expect((await pedir({ accion: 'crear', usuario: 'ficticio.z', rol: 'admin', clave: 'abc123' }, { token: 'tok-admin' })).status).toBe(401);
    expect(repo.cuentas.size).toBe(cuentasAntes);
  });
  test('S118: si la base no responde al preguntar por la sesión: 500 con registro (no un 401 que saque a todos) y no se hace nada', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cuentasAntes = repo.cuentas.size;
    repo.sesionViva = async () => { throw Object.assign(new Error('500'), { name: 'ErrorConfigEquipo' }); };
    expect((await pedir({ accion: 'crear', usuario: 'ficticio.z', rol: 'admin', clave: 'abc123' }, { token: 'tok-admin' })).status).toBe(500);
    expect(repo.cuentas.size).toBe(cuentasAntes);
    expect(espia.mock.calls.flat().join(' ')).toContain('ErrorConfigEquipo');
    espia.mockRestore();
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
  test('BUG-10: si Auth no borra la cuenta de un admin, le devuelve el rol que tenía', async () => {
    repo.miembros.get('ficticio.equipo@vonraab.com').rol = 'admin';
    repo.borrarCuenta = async () => ({ error: { status: 500 } });
    const r = await json(await pedir({ accion: 'eliminar', usuario: 'ficticio.equipo' }));
    expect(r).toMatchObject({ status: 500, error: 'No se pudo eliminar la cuenta. Vuelve a intentar.' });
    expect(repo.miembros.get('ficticio.equipo@vonraab.com').rol).toBe('admin');
    expect(repo.cuentas.has('u-eq')).toBe(true);
  });
  test('BUG-10: a alguien del equipo no le cambia el rol si Auth falla', async () => {
    const cambios = [];
    const cambiarRol = repo.cambiarRol;
    repo.cambiarRol = async (email, rol) => { cambios.push(rol); return cambiarRol(email, rol); };
    repo.borrarCuenta = async () => ({ error: { status: 500 } });
    expect((await pedir({ accion: 'eliminar', usuario: 'ficticio.equipo' })).status).toBe(500);
    expect(cambios).toEqual([]);
    expect(repo.miembros.get('ficticio.equipo@vonraab.com').rol).toBe('equipo');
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

/* ---------------- S76: código de verificación, quitar factor y registro ---------------- */

describe('S76 · aal2 para administrar usuarios', () => {
  test('un admin que entró solo con la clave (aal1): 403 con el mensaje del código', async () => {
    const r = await json(await pedir({ accion: 'listar' }, { token: 'tok-admin-aal1' }));
    expect(r).toMatchObject({ status: 403, error: 'Confirma tu código de verificación para administrar usuarios.' });
  });
  test('aal1 tampoco puede cambiar nada (crear no crea)', async () => {
    const r = await pedir({ accion: 'crear', usuario: 'prueba.aal', clave: 'abcdef', rol: 'equipo' }, { token: 'tok-admin-aal1' });
    expect(r.status).toBe(403);
    expect(repo.miembros.has('prueba.aal@vonraab.com')).toBe(false);
  });
  test('con el código confirmado (aal2): pasa', async () => {
    expect((await pedir({ accion: 'listar' })).status).toBe(200);
  });
  test('con "Exigir código a los admins" apagado, a un admin SIN código le basta aal1', async () => {
    repo.config.exigir = false;
    repo.factores.set(ADMIN.id, 0);
    expect((await pedir({ accion: 'listar' }, { token: 'tok-admin-aal1' })).status).toBe(200);
  });
  // S104 (SB-04): como la base (private.es_miembro), quien ya activó su código no entra solo con la contraseña,
  // aunque la exigencia esté apagada.
  test('SB-04: con la exigencia apagada, un admin CON código y sesión sin código (aal1) recibe 403', async () => {
    repo.config.exigir = false;
    const r = await json(await pedir({ accion: 'listar' }, { token: 'tok-admin-aal1' }));
    expect(r).toMatchObject({ status: 403, error: 'Confirma tu código de verificación para administrar usuarios.' });
  });
  test('SB-04: con la exigencia apagada, aal1 con código tampoco crea un admin', async () => {
    repo.config.exigir = false;
    const r = await pedir({ accion: 'crear', usuario: 'prueba.sb04', clave: 'abcdef', rol: 'admin' }, { token: 'tok-admin-aal1' });
    expect(r.status).toBe(403);
    expect(repo.miembros.has('prueba.sb04@vonraab.com')).toBe(false);
  });
  test('SB-04: con el código confirmado (aal2) y la exigencia apagada, pasa', async () => {
    repo.config.exigir = false;
    expect((await pedir({ accion: 'listar' })).status).toBe(200);
  });
  test('un equipo sigue recibiendo "Solo un admin" (primero el rol, después el código)', async () => {
    expect(await json(await pedir({ accion: 'listar' }, { token: 'tok-equipo' })))
      .toMatchObject({ status: 403, error: expect.stringMatching(/Solo un admin/) });
  });
});

describe('S76 · listar dice quién tiene código', () => {
  test('con_codigo: true solo para quien tiene un factor verificado', async () => {
    const r = await json(await pedir({ accion: 'listar' }));
    expect(r.usuarios.find(u => u.usuario === 'ficticio.admin').con_codigo).toBe(true);
    expect(r.usuarios.find(u => u.usuario === 'ficticio.equipo').con_codigo).toBe(false);
  });
});

describe('S76 · quitar_factor', () => {
  test('quita el código de otra persona (perdió el teléfono) y cierra sus sesiones', async () => {
    repo.factores.set('u-eq', 1);
    const r = await json(await pedir({ accion: 'quitar_factor', usuario: 'ficticio.equipo' }));
    expect(r).toMatchObject({ status: 200, ok: true, quitados: 1 });
    expect(repo.factores.get('u-eq')).toBe(0);
    expect(repo.sesiones.get('u-eq')).toBe(0);
  });
  test('sin código activo: 200 con quitados 0, y sus sesiones se cierran igual (es lo que pidió el admin)', async () => {
    expect(await json(await pedir({ accion: 'quitar_factor', usuario: 'ficticio.equipo' })))
      .toMatchObject({ status: 200, quitados: 0 });
    expect(repo.sesiones.get('u-eq')).toBe(0);
  });
  test('si el código se quitó pero las sesiones no se pudieron cerrar: 500 que lo dice', async () => {
    repo.factores.set('u-eq', 1);
    repo.cerrarSesiones = async () => ({ error: { code: 'x' } });
    expect(await json(await pedir({ accion: 'quitar_factor', usuario: 'ficticio.equipo' })))
      .toMatchObject({ status: 500, error: expect.stringMatching(/se quitó.*sesiones/) });
    expect(repo.factores.get('u-eq')).toBe(0);
  });
  test('el propio no se quita acá: se lo pide a otro admin', async () => {
    const r = await json(await pedir({ accion: 'quitar_factor', usuario: 'ficticio.admin' }));
    expect(r).toMatchObject({ status: 400, error: expect.stringMatching(/otro admin/) });
    expect(repo.factores.get(ADMIN.id)).toBe(1);
  });
  test('usuario que no existe: 404; sin cuenta: 404', async () => {
    expect((await pedir({ accion: 'quitar_factor', usuario: 'nadie' })).status).toBe(404);
    repo.miembros.set('pendiente@vonraab.com', { email: 'pendiente@vonraab.com', rol: 'equipo', user_id: null });
    expect((await pedir({ accion: 'quitar_factor', usuario: 'pendiente' })).status).toBe(404);
  });
  test('si Auth falla: 500 sin detalles', async () => {
    repo.quitarFactores = async () => ({ error: { code: 'unexpected_failure' } });
    expect(await json(await pedir({ accion: 'quitar_factor', usuario: 'ficticio.equipo' })))
      .toMatchObject({ status: 500, error: expect.stringMatching(/código/) });
  });
  test('también exige aal2', async () => {
    repo.factores.set('u-eq', 1);
    expect((await pedir({ accion: 'quitar_factor', usuario: 'ficticio.equipo' }, { token: 'tok-admin-aal1' })).status).toBe(403);
    expect(repo.factores.get('u-eq')).toBe(1);
  });
});

describe('S76 · registro de acciones de admin en actividad', () => {
  const ultimo = () => { const f = repo.registro.at(-1); return { userId: f.userId, tipo: f.tipo, detalle: f.detalle }; };
  test('crear deja admin_crear con el usuario y el rol, a nombre de quien llamó, sin la clave', async () => {
    await pedir({ accion: 'crear', usuario: 'prueba.reg', clave: 'clave-que-no-va', rol: 'equipo' });
    expect(ultimo()).toEqual({ userId: ADMIN.id, tipo: 'admin_crear', detalle: { usuario: 'prueba.reg', rol: 'equipo' } });
    expect(JSON.stringify(repo.registro)).not.toContain('clave-que-no-va');
  });
  test('cambiar_clave, cambiar_rol, eliminar y quitar_factor dejan su fila', async () => {
    await pedir({ accion: 'cambiar_clave', usuario: 'ficticio.equipo', clave: 'otra-clave-1' });
    expect(ultimo()).toEqual({ userId: ADMIN.id, tipo: 'admin_cambiar_clave', detalle: { usuario: 'ficticio.equipo' } });
    await pedir({ accion: 'cambiar_rol', usuario: 'ficticio.equipo', rol: 'admin' });
    expect(ultimo()).toEqual({ userId: ADMIN.id, tipo: 'admin_cambiar_rol', detalle: { usuario: 'ficticio.equipo', rol: 'admin' } });
    repo.factores.set('u-eq', 1);
    await pedir({ accion: 'quitar_factor', usuario: 'ficticio.equipo' });
    expect(ultimo()).toEqual({ userId: ADMIN.id, tipo: 'admin_quitar_factor', detalle: { usuario: 'ficticio.equipo' } });
    await pedir({ accion: 'eliminar', usuario: 'ficticio.equipo' });
    expect(ultimo()).toEqual({ userId: ADMIN.id, tipo: 'admin_eliminar', detalle: { usuario: 'ficticio.equipo' } });
    expect(JSON.stringify(repo.registro)).not.toContain('otra-clave-1');
  });
  test('listar, una acción que falla o un rol que no cambia no dejan fila', async () => {
    await pedir({ accion: 'listar' });
    await pedir({ accion: 'cambiar_clave', usuario: 'ficticio.equipo', clave: 'abc' });
    await pedir({ accion: 'cambiar_rol', usuario: 'ficticio.equipo', rol: 'equipo' });
    await pedir({ accion: 'eliminar', usuario: 'ficticio.admin' });
    expect(repo.registro).toEqual([]);
  });
  test('si el registro falla, la acción igual queda hecha y no se loguea nada sensible', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    repo.registrar = async () => ({ error: { code: '42501' } });
    const r = await pedir({ accion: 'cambiar_clave', usuario: 'ficticio.equipo', clave: 'clave-ok-12' });
    expect(r.status).toBe(200);
    expect(repo.cuentas.get('u-eq').clave).toBe('clave-ok-12');
    expect(JSON.stringify(espia.mock.calls)).not.toContain('clave-ok-12');
    expect(JSON.stringify(espia.mock.calls)).toContain('registro');
    espia.mockRestore();
  });
});

/* ---------------- S80: correo de bienvenida con el enlace para crear la contraseña ---------------- */
// Los correos los manda Supabase Auth (SMTP del proyecto) con las plantillas de supabase/templates/: la función solo
// le pide a Auth la invitación o la recuperación. Acá, con el repositorio en memoria, no sale ningún correo.

describe('S80 · crear con correo (sin clave)', () => {
  test('invita: Auth crea la cuenta sin clave y manda el correo; queda la fila de miembros', async () => {
    const r = await json(await pedir({ accion: 'crear', usuario: 'Prueba.Correo', nombre: 'Prueba Correo', rol: 'equipo' }));
    expect(r.status).toBe(201);
    expect(r.usuario).toMatchObject({ usuario: 'prueba.correo', rol: 'equipo', nombre: 'Prueba Correo', con_cuenta: true });
    expect(r.correo).toBe('enviado');
    const m = repo.miembros.get('prueba.correo@vonraab.com');
    expect(repo.cuentas.get(m.user_id)).toMatchObject({ clave: null, confirmada: false });
    expect(repo.correos.enviados).toEqual([{ tipo: 'invite', email: 'prueba.correo@vonraab.com' }]);
  });
  test('la respuesta nunca trae un enlace ni un token', async () => {
    const texto = await (await pedir({ accion: 'crear', usuario: 'prueba.limpia', rol: 'equipo' })).text();
    expect(texto).not.toMatch(/token|enlace|crear-clave/);
  });
  test('sin SMTP (Auth responde email_address_not_authorized): 503 claro con su código, sin crear nada', async () => {
    repo.correos.falla = 'email_address_not_authorized';
    const antes = repo.cuentas.size;
    const r = await json(await pedir({ accion: 'crear', usuario: 'prueba.sinsmtp', rol: 'equipo' }));
    expect(r).toMatchObject({ status: 503, codigo: 'correo_sin_configurar', error: expect.stringMatching(/^El correo no está configurado/) });
    expect(repo.cuentas.size).toBe(antes);
    expect(repo.miembros.has('prueba.sinsmtp@vonraab.com')).toBe(false);
    expect(repo.registro).toEqual([]);
  });
  test('si el envío falla, la cuenta no queda a medias: 502 con su código, sin fila ni registro', async () => {
    repo.correos.falla = 'unexpected_failure';
    const antes = repo.cuentas.size;
    const r = await json(await pedir({ accion: 'crear', usuario: 'prueba.falla', rol: 'equipo' }));
    expect(r).toMatchObject({ status: 502, codigo: 'correo_no_enviado', error: expect.stringMatching(/No se creó el usuario/) });
    expect(repo.cuentas.size).toBe(antes);
    expect(repo.miembros.has('prueba.falla@vonraab.com')).toBe(false);
    expect(repo.registro).toEqual([]);
  });
  test('si Auth dejó la cuenta creada aunque el correo falló, se borra', async () => {
    const invitar = repo.invitar;
    repo.invitar = async (email) => { await invitar(email); repo.correos.enviados.pop(); return { error: { code: 'unexpected_failure', status: 500 } }; };
    const antes = repo.cuentas.size;
    expect((await pedir({ accion: 'crear', usuario: 'prueba.resto', rol: 'equipo' })).status).toBe(502);
    expect(repo.cuentas.size).toBe(antes);
  });
  test('el tope de correos de Auth (over_email_send_rate_limit): 429, sin crear nada', async () => {
    repo.correos.falla = 'over_email_send_rate_limit';
    const r = await json(await pedir({ accion: 'crear', usuario: 'prueba.tope', rol: 'equipo' }));
    expect(r).toMatchObject({ status: 429, codigo: 'correo_no_enviado', error: expect.stringMatching(/tope de envíos/) });
    expect(repo.miembros.has('prueba.tope@vonraab.com')).toBe(false);
  });
  test('si el correo falla, la clave a mano sigue sirviendo', async () => {
    repo.correos.falla = 'email_address_not_authorized';
    const r = await json(await pedir({ accion: 'crear', usuario: 'prueba.amano', clave: 'abc123', rol: 'equipo' }));
    expect(r.status).toBe(201);
    expect(r.correo).toBeUndefined();
    expect(repo.cuentas.get(repo.miembros.get('prueba.amano@vonraab.com').user_id).clave).toBe('abc123');
  });
  test('si la fila de miembros no se puede guardar, se borra la cuenta recién invitada', async () => {
    repo.guardarMiembro = async () => ({ error: { code: '23514' } });
    const antes = repo.cuentas.size;
    expect((await pedir({ accion: 'crear', usuario: 'prueba.sinfila', rol: 'equipo' })).status).toBe(500);
    expect(repo.cuentas.size).toBe(antes);
  });
  test('una cuenta de Auth confirmada que no tenía fila en miembros: se le crea la fila y se le manda la recuperación, sin tocarle la clave', async () => {
    repo.cuentas.set('u-huerfana', { id: 'u-huerfana', email: 'prueba.huerfana@vonraab.com', clave: 'vieja1', ultimo: null });
    const r = await json(await pedir({ accion: 'crear', usuario: 'prueba.huerfana', rol: 'admin' }));
    expect(r.status).toBe(201);
    expect(repo.miembros.get('prueba.huerfana@vonraab.com')).toMatchObject({ rol: 'admin', user_id: 'u-huerfana' });
    expect(repo.cuentas.get('u-huerfana').clave).toBe('vieja1');
    expect(repo.correos.enviados).toEqual([{ tipo: 'recovery', email: 'prueba.huerfana@vonraab.com' }]);
  });
  test('esa misma cuenta, si el correo falla: se quita la fila y la cuenta no se borra', async () => {
    repo.cuentas.set('u-huerfana', { id: 'u-huerfana', email: 'prueba.huerfana@vonraab.com', clave: 'vieja1', ultimo: null });
    const enviar = repo.enviarRecuperacion;
    repo.enviarRecuperacion = async () => ({ error: { code: 'unexpected_failure', status: 500 } });
    expect((await pedir({ accion: 'crear', usuario: 'prueba.huerfana', rol: 'equipo' })).status).toBe(502);
    repo.enviarRecuperacion = enviar;
    expect(repo.cuentas.get('u-huerfana')).toMatchObject({ clave: 'vieja1' });
    expect(repo.miembros.has('prueba.huerfana@vonraab.com')).toBe(false);
  });
  test('deja en Auditoría el alta y el correo (que cuenta para el tope)', async () => {
    await pedir({ accion: 'crear', usuario: 'prueba.registro', rol: 'equipo' });
    expect(repo.registro.map(f => f.tipo)).toEqual(['admin_crear', 'admin_enviar_enlace']);
    expect(repo.registro[1].detalle).toEqual({ usuario: 'prueba.registro' });
  });
  test('los logs no nombran a la persona, tampoco cuando algo falla', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    repo.correos.falla = 'unexpected_failure';
    await pedir({ accion: 'crear', usuario: 'prueba.log', nombre: 'Nombre Secreto', rol: 'equipo' });
    await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' });
    expect(espia).toHaveBeenCalled();
    expect(JSON.stringify([...espia.mock.calls, ...log.mock.calls])).not.toMatch(/prueba\.log|Nombre Secreto|ficticio\.equipo|vonraab/);
    espia.mockRestore(); log.mockRestore();
  });
});

describe('S80 · cambiar_clave a quien todavía no usó su invitación', () => {
  test('la clave a mano además confirma la cuenta: puede entrar sin el correo', async () => {
    await pedir({ accion: 'crear', usuario: 'prueba.invitada', rol: 'equipo' });
    const id = repo.miembros.get('prueba.invitada@vonraab.com').user_id;
    expect(repo.cuentas.get(id).confirmada).toBe(false);
    expect((await pedir({ accion: 'cambiar_clave', usuario: 'prueba.invitada', clave: 'abc123' })).status).toBe(200);
    expect(repo.cuentas.get(id)).toMatchObject({ clave: 'abc123', confirmada: true });
  });
});

describe('S80 · enviar_enlace (reenviar, o "olvidé mi clave")', () => {
  test('a quien ya tiene cuenta confirmada le manda la recuperación, sin tocar su clave ni sus sesiones', async () => {
    const r = await json(await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' }));
    expect(r).toEqual({ status: 200, ok: true, correo: 'enviado' });
    expect(repo.correos.enviados).toEqual([{ tipo: 'recovery', email: 'ficticio.equipo@vonraab.com' }]);
    expect(repo.cuentas.get('u-eq').clave).toBe('yyyyyy');
    expect(repo.sesiones.get('u-eq')).toBe(2);
    expect(repo.registro.at(-1)).toMatchObject({ userId: ADMIN.id, tipo: 'admin_enviar_enlace', detalle: { usuario: 'ficticio.equipo' } });
  });
  test('a quien nunca usó su invitación (cuenta sin confirmar) se la manda de nuevo', async () => {
    await pedir({ accion: 'crear', usuario: 'prueba.pendiente', rol: 'equipo' });
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'prueba.pendiente' })).status).toBe(200);
    expect(repo.correos.enviados.map(c => c.tipo)).toEqual(['invite', 'invite']);
  });
  test('un admin se lo puede mandar a sí mismo', async () => {
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.admin' })).status).toBe(200);
  });
  test('tope: 5 correos por usuario por hora; el sexto es 429 y no se manda', async () => {
    for (let i = 0; i < 5; i++) expect((await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' })).status).toBe(200);
    const r = await json(await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' }));
    expect(r).toMatchObject({ status: 429, codigo: 'tope_de_enlaces', error: expect.stringMatching(/5 enlaces .* última hora/) });
    expect(repo.correos.enviados).toHaveLength(5);
    // el tope es por usuario: a otra persona sí
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.admin' })).status).toBe(200);
  });
  test('pasada la hora, se puede de nuevo', async () => {
    for (let i = 0; i < 5; i++) await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' });
    repo.reloj.ahora = new Date('2026-11-16T13:00:01Z');
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' })).status).toBe(200);
  });
  test('el correo del alta cuenta para el tope', async () => {
    await pedir({ accion: 'crear', usuario: 'prueba.tope', rol: 'equipo' });
    for (let i = 0; i < 4; i++) expect((await pedir({ accion: 'enviar_enlace', usuario: 'prueba.tope' })).status).toBe(200);
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'prueba.tope' })).status).toBe(429);
  });
  test('si no se puede anotar el envío (el tope depende de eso), no se manda', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    repo.registrar = async () => ({ error: { code: '42501' } });
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' })).status).toBe(500);
    expect(repo.correos.enviados).toEqual([]);
    espia.mockRestore();
  });
  test('sin SMTP: 503 con su código; si falla el envío: 502; la clave de la persona sigue igual', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    repo.correos.falla = 'email_address_not_authorized';
    expect(await json(await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' }))).toMatchObject({ status: 503, codigo: 'correo_sin_configurar' });
    repo.correos.falla = 'unexpected_failure';
    expect(await json(await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' })))
      .toMatchObject({ status: 502, codigo: 'correo_no_enviado', error: expect.stringMatching(/Su contraseña sigue igual/) });
    expect(repo.cuentas.get('u-eq').clave).toBe('yyyyyy');
    espia.mockRestore();
  });
  test('un usuario que no existe: 404; uno sin cuenta: 404', async () => {
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'no.existe' })).status).toBe(404);
    repo.miembros.set('prueba.sincuenta@vonraab.com', { email: 'prueba.sincuenta@vonraab.com', rol: 'equipo', nombre: null, user_id: null });
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'prueba.sincuenta' })).status).toBe(404);
  });
  test('un miembro equipo no puede: 403', async () => {
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.admin' }, { token: 'tok-equipo' })).status).toBe(403);
    expect(repo.correos.enviados).toEqual([]);
  });
  test('S76: con la exigencia encendida, un admin sin el código confirmado (aal1) tampoco', async () => {
    expect((await pedir({ accion: 'enviar_enlace', usuario: 'ficticio.equipo' }, { token: 'tok-admin-aal1' })).status).toBe(403);
    expect(repo.correos.enviados).toEqual([]);
  });
});
