// S65: lo de sesion.js que habla con Auth, con un cliente de supabase-js falso (vi.mock de cliente.js).
//   - sesionActual le pregunta a Auth si la sesión guardada sigue viva: si un admin cambió la clave, sus sesiones se
//     borraron (private.cerrar_sesiones) y Auth responde session_not_found → null (hay que volver a entrar). Sin red
//     no se bota a nadie: la sesión guardada se conserva.
//   - cambiarMiClave verifica la clave actual volviendo a entrar (signInWithPassword) y recién ahí guarda la nueva
//     con cambiarClave (updateUser). La política no cambia: 6 o más, sin caracteres obligatorios.
//     S76: esa verificación va en un cliente aparte sin persistencia (clienteDesechable de cliente.js): si fuera en
//     el cliente principal, supabase-js guardaría la sesión nueva (aal1) en lugar de la aal2 de quien tiene código,
//     y Auth rechazaría updateUser con insufficient_aal; además la pestaña perdería lo de admin.
//   - Ya no hay recuperación por correo (pedirRestablecer, alRecuperarClave).
import { describe, test, expect, vi, beforeEach } from 'vitest';

const auth = {
  getSession: vi.fn(), getUser: vi.fn(), signOut: vi.fn(), signInWithPassword: vi.fn(), updateUser: vi.fn(),
  onAuthStateChange: vi.fn(),
};
// S76: el cliente desechable con que se verifica la clave actual (sin persistencia).
const verificador = { signInWithPassword: vi.fn(), signOut: vi.fn() };
vi.mock('./cliente.js', () => ({ supabase: { auth }, clienteDesechable: () => ({ auth: verificador }), olvidarSesion: vi.fn() }));
const sesion = await import('./sesion.js');

const SESION = { access_token: 't', user: { id: 'u-1', email: 'ficticio.equipo@vonraab.com' } };
const errorAuth = (status, code, name = 'AuthApiError') => ({ status, code, name, message: 'x' });

beforeEach(() => {
  Object.values(auth).forEach(f => f.mockReset());
  Object.values(verificador).forEach(f => f.mockReset());
  auth.getSession.mockResolvedValue({ data: { session: SESION }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
  verificador.signOut.mockResolvedValue({ error: null });
});

describe('sesionActual', () => {
  test('sin sesión guardada: null, sin preguntarle a Auth', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    expect(await sesion.sesionActual()).toBeNull();
    expect(auth.getUser).not.toHaveBeenCalled();
  });
  test('con la sesión viva en Auth: la devuelve', async () => {
    auth.getUser.mockResolvedValue({ data: { user: SESION.user }, error: null });
    expect(await sesion.sesionActual()).toBe(SESION);
  });
  test('si Auth ya no tiene la sesión (le cambiaron la clave): null y la borra de este navegador', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: errorAuth(403, 'session_not_found', 'AuthSessionMissingError') });
    expect(await sesion.sesionActual()).toBeNull();
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  test('si la cuenta ya no existe o el token no sirve (401/403): null', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: errorAuth(403, 'user_not_found') });
    expect(await sesion.sesionActual()).toBeNull();
    auth.getUser.mockResolvedValue({ data: { user: null }, error: errorAuth(401, 'bad_jwt') });
    expect(await sesion.sesionActual()).toBeNull();
  });
  test('sin conexión no bota a nadie: conserva la sesión guardada', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 0, name: 'AuthRetryableFetchError', message: 'x' } });
    expect(await sesion.sesionActual()).toBe(SESION);
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});

describe('cambiarMiClave', () => {
  test('clave nueva de menos de 6: no llama a Auth y dice qué falta', async () => {
    const r = await sesion.cambiarMiClave('actual1', 'abc12');
    expect(r).toEqual({ ok: false, campo: 'nueva', mensaje: 'Le falta: 6 caracteres como mínimo.' });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  test('sin la clave actual: no llama a Auth', async () => {
    const r = await sesion.cambiarMiClave('', 'nueva1');
    expect(r).toMatchObject({ ok: false, campo: 'actual' });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });
  test('la nueva igual a la actual: lo dice sin llamar a Auth', async () => {
    const r = await sesion.cambiarMiClave('misma1', 'misma1');
    expect(r).toMatchObject({ ok: false, campo: 'nueva', mensaje: 'La contraseña nueva tiene que ser distinta de la actual.' });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });
  test('verifica la clave actual entrando con el correo de la sesión y después guarda la nueva', async () => {
    verificador.signInWithPassword.mockResolvedValue({ data: { session: { access_token: 'v' } }, error: null });
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    expect(await sesion.cambiarMiClave('actual1', 'nueva1')).toEqual({ ok: true });
    expect(verificador.signInWithPassword).toHaveBeenCalledWith({ email: 'ficticio.equipo@vonraab.com', password: 'actual1' });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'nueva1' });
    expect(verificador.signInWithPassword.mock.invocationCallOrder[0]).toBeLessThan(auth.updateUser.mock.invocationCallOrder[0]);
  });
  test('S76: la verificación va en el cliente desechable, nunca en el de la pestaña (quien tiene código sigue en aal2)', async () => {
    verificador.signInWithPassword.mockResolvedValue({ data: { session: { access_token: 'v' } }, error: null });
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    expect(await sesion.cambiarMiClave('actual1', 'nueva1')).toEqual({ ok: true });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    // y la sesión de verificación se cierra en Auth (solo esa: scope local), antes de guardar la nueva
    expect(verificador.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(verificador.signOut.mock.invocationCallOrder[0]).toBeLessThan(auth.updateUser.mock.invocationCallOrder[0]);
  });
  test('S76: si la sesión de verificación no se pudo cerrar, igual cambia la clave (Auth la cierra al cambiarla)', async () => {
    verificador.signInWithPassword.mockResolvedValue({ data: { session: { access_token: 'v' } }, error: null });
    verificador.signOut.mockRejectedValue(new Error('sin red'));
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    expect(await sesion.cambiarMiClave('actual1', 'nueva1')).toEqual({ ok: true });
  });
  test('6 caracteres cualquiera alcanzan (la política no cambia)', async () => {
    verificador.signInWithPassword.mockResolvedValue({ data: { session: { access_token: 'v' } }, error: null });
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    expect(await sesion.cambiarMiClave('actual1', 'aaaaaa')).toEqual({ ok: true });
  });
  test('clave actual equivocada: no cambia nada y lo dice', async () => {
    verificador.signInWithPassword.mockResolvedValue({ data: { session: null }, error: errorAuth(400, 'invalid_credentials') });
    const r = await sesion.cambiarMiClave('mala11', 'nueva1');
    expect(r).toEqual({ ok: false, campo: 'actual', mensaje: 'La contraseña actual no es esa.' });
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(verificador.signOut).not.toHaveBeenCalled();
  });
  test('si Auth no acepta la nueva: el mensaje claro de siempre', async () => {
    verificador.signInWithPassword.mockResolvedValue({ data: { session: { access_token: 'v' } }, error: null });
    auth.updateUser.mockResolvedValue({ data: {}, error: errorAuth(422, 'weak_password') });
    expect(await sesion.cambiarMiClave('actual1', 'nueva1')).toMatchObject({ ok: false, campo: 'nueva', mensaje: expect.stringMatching(/6 caracteres o más/) });
  });
  test('sin sesión: pide volver a entrar', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    expect(await sesion.cambiarMiClave('actual1', 'nueva1')).toMatchObject({ ok: false, mensaje: expect.stringMatching(/vuelve a entrar/i) });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });
});

// 2026-11-17: el campo dice "Usuario o correo" y la persona casi siempre escribe el usuario: el error habla del usuario
// (que incluye el correo), no solo del correo.
describe('entrar', () => {
  test('usuario o contraseña equivocados: lo dice con las palabras del campo', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session: null }, error: errorAuth(400, 'invalid_credentials') });
    expect(await sesion.entrar('ficticio.equipo', 'mala11')).toEqual({ ok: false, mensaje: 'El usuario o la contraseña no coinciden.' });
  });
});

describe('sin recuperación por correo (S65 · H-seg 4)', () => {
  test('sesion.js ya no ofrece pedir el correo ni escuchar el enlace de recuperación', () => {
    expect(sesion.pedirRestablecer).toBeUndefined();
    expect(sesion.alRecuperarClave).toBeUndefined();
  });
});

// S71: con el CAPTCHA encendido, el token de Turnstile va en signInWithPassword (al entrar y al verificar la clave
// actual en "Cambiar mi contraseña"); sin token el pedido es el de siempre.
describe('S71 · captcha', () => {
  const OK = { data: { session: SESION, user: SESION.user }, error: null };
  test('entrar sin token: signInWithPassword con email y clave, nada más', async () => {
    auth.signInWithPassword.mockResolvedValue(OK);
    expect((await sesion.entrar('ficticio.equipo', 'clave-1')).ok).toBe(true);
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'ficticio.equipo@vonraab.com', password: 'clave-1' });
  });
  test('entrar con token: lo manda en options.captchaToken', async () => {
    auth.signInWithPassword.mockResolvedValue(OK);
    await sesion.entrar('ficticio.equipo', 'clave-1', 'tok-1');
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'ficticio.equipo@vonraab.com', password: 'clave-1',
      options: { captchaToken: 'tok-1' } });
  });
  test('si Auth rechaza el CAPTCHA (captcha_failed, 400) no dice que la clave está mal', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: errorAuth(400, 'captcha_failed') });
    const r = await sesion.entrar('ficticio.equipo', 'clave-1', 'tok-1');
    expect(r).toEqual({ ok: false, mensaje: 'No pudimos completar la verificación. Márcala otra vez y vuelve a entrar.' });
  });
  test('cambiarMiClave manda el token al verificar la actual (en el cliente desechable), y un captcha_failed no marca la actual', async () => {
    verificador.signInWithPassword.mockResolvedValue(OK);
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    expect(await sesion.cambiarMiClave('actual-1', 'nueva-1', 'tok-2')).toEqual({ ok: true });
    expect(verificador.signInWithPassword).toHaveBeenCalledWith({ email: SESION.user.email, password: 'actual-1',
      options: { captchaToken: 'tok-2' } });
    verificador.signInWithPassword.mockResolvedValue({ data: {}, error: errorAuth(400, 'captcha_failed') });
    const r = await sesion.cambiarMiClave('actual-1', 'nueva-1', 'tok-3');
    expect(r.ok).toBe(false);
    expect(r.campo).toBeUndefined();
    expect(r.mensaje).toBe('No pudimos completar la verificación. Márcala otra vez y vuelve a entrar.');
    expect(auth.updateUser).toHaveBeenCalledTimes(1);
  });
});
