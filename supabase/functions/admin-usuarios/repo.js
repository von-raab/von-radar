// S59: lo que la Edge Function admin-usuarios le pide a Supabase, con un cliente creado con la clave secreta (la
// inyecta Supabase en la función; nunca va al frontend). Misma interfaz que el repositorio en memoria de
// manejador.test.js. Lo prueba de punta a punta pruebas/s59-usuarios-admin.spec.mjs contra el Supabase local de la CI.
//
// Una lectura de la base que falla lanza (el manejador responde 500 sin detalles); lo que cambia algo devuelve
// {error} para que el manejador decida el mensaje.
import { aalDelToken, TIPOS_REGISTRO } from './reglas.js';

const COLUMNAS = 'email, rol, nombre, user_id, created_at';

const leer = async (consulta) => {
  const { data, error } = await consulta;
  if (error) throw new Error('lectura de miembros');
  return data;
};

/**
 * @param {any} admin cliente de supabase-js con la clave secreta, sin sesión persistida
 * @param {{comoUsuario: (token: string) => any}} o un cliente con la sesión de quien llama (su RLS)
 */
export const crearRepo = (admin, { comoUsuario }) => ({
  // S76: Auth valida el token (firma, vencimiento, sesión viva); recién entonces se lee su aal (aal2 = con código).
  usuarioDeToken: async (token) => {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return null;
    return { ...data.user, aal: aalDelToken(token) };
  },
  // Revisión 2026-12-02 (S118): ¿la base todavía lo cuenta como miembro? Auth valida el token, pero no mira
  // config_equipo.sesion_dias ni que la sesión siga en auth.sessions: eso lo hace private.es_miembro(), la regla de
  // todas las políticas. Se lee config_equipo con la sesión de quien llama: sin fila, no entra. Un error tampoco abre.
  sesionViva: async (token) => {
    const { data, error } = await comoUsuario(token).from('config_equipo').select('id').eq('id', true).maybeSingle();
    // Revisión 2026-12-03: si la base no responde, 500 con registro (ErrorConfigEquipo), no un 401 que saque a todos
    if (error) throw Object.assign(new Error(error.code || 'config_equipo'), { name: 'ErrorConfigEquipo' });
    return !!data;
  },
  // S76: "Exigir código a los admins" (config_equipo). Si no se puede leer, se exige: nunca se abre por un error.
  exigirCodigo: async () => {
    const { data, error } = await admin.from('config_equipo').select('exigir_codigo_admins').eq('id', true).maybeSingle();
    if (error || !data) return true;
    return data.exigir_codigo_admins !== false;
  },
  // S104 (SB-04): si la cuenta tiene un código activo (un factor verificado), como private.es_miembro de la base.
  // Si Auth no responde, lanza (el manejador responde 500): nunca se abre por un error.
  tieneCodigo: async (userId) => {
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
    if (error) throw new Error('lectura de factores');
    return (data?.factors || []).some(f => f.status === 'verified');
  },
  miembroPorUserId: (id) => leer(admin.from('miembros').select(COLUMNAS).eq('user_id', id).maybeSingle()),
  miembroPorEmail: (email) => leer(admin.from('miembros').select(COLUMNAS).eq('email', email).maybeSingle()),
  listarMiembros: () => leer(admin.from('miembros').select(COLUMNAS).order('email')),
  // Por cuenta de Auth: el último acceso y (S76) si tiene un código de verificación activo (un factor verificado).
  // GET /admin/users (listUsers) NO trae los factores (GoTrue no los carga en la lista), así que se preguntan por
  // cuenta con auth.admin.mfa.listFactors (GET /admin/users/{id}/factors, que sí los carga), solo para `ids` (los
  // miembros con cuenta), en paralelo.
  datosDeCuentas: async (ids = []) => {
    const cuentas = new Map();
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error('lectura de cuentas');
      const users = data?.users || [];
      for (const u of users) cuentas.set(u.id, { ultimo: u.last_sign_in_at || null, codigo: false });
      if (users.length < 1000) break;
    }
    await Promise.all([...new Set(ids)].filter(Boolean).map(async (id) => {
      const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: id });
      // la cuenta se eliminó después de leer los miembros (otra pestaña, otro admin): queda sin código, no rompe la lista
      if (error && (error.status === 404 || error.code === 'user_not_found')) return;
      if (error) throw new Error('lectura de factores');
      const c = cuentas.get(id) || { ultimo: null, codigo: false };
      cuentas.set(id, { ...c, codigo: (data?.factors || []).some(f => f.status === 'verified') });
    }));
    return cuentas;
  },
  // S76: borra todos los factores (códigos) de la cuenta con la API admin de MFA. Auth solo baja sus sesiones a aal1
  // (no las cierra): el manejador las cierra después con cerrarSesiones. Devuelve {n} (cuántos verificados borró)
  // o {error}.
  quitarFactores: async (userId) => {
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
    if (error) return { error: { code: error.code, status: error.status } };
    let n = 0;
    for (const f of data?.factors || []) {
      const r = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId });
      if (r.error) return { error: { code: r.error.code, status: r.error.status } };
      if (f.status === 'verified') n++;
    }
    return { n };
  },
  // S76: la fila de Auditoría de una acción de admin (la clave secreta salta la RLS de actividad, que a los demás no
  // les deja escribir tipos admin_*).
  registrar: async (userId, tipo, detalle) => {
    const { error } = await admin.from('actividad').insert({ user_id: userId, tipo, detalle });
    return error ? { error: { code: error.code } } : {};
  },
  contarAdmins: async () => {
    const { count, error } = await admin.from('miembros').select('email', { count: 'exact', head: true }).eq('rol', 'admin');
    if (error) throw new Error('conteo de admins');
    return count ?? 0;
  },
  crearCuenta: async (email, clave) => {
    const { data, error } = await admin.auth.admin.createUser({ email, password: clave, email_confirm: true });
    return error ? { error: { code: error.code, status: error.status } } : { id: data.user.id };
  },
  // S80: Auth crea la cuenta (sin clave, sin confirmar) y manda la invitación con la plantilla del proyecto
  // (supabase/templates/invitacion.html), por su SMTP. A una cuenta que existe sin confirmar se la reenvía; a una
  // confirmada responde email_exists. Devuelve {id} o {error}.
  invitar: async (email) => {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email);
    if (error || !data?.user?.id) return { error: { code: error?.code, status: error?.status } };
    return { id: data.user.id };
  },
  // S80: Auth manda el correo de recuperación (plantilla recuperacion.html). Con la clave secreta, Auth no pide CAPTCHA.
  enviarRecuperacion: async (email) => {
    const { error } = await admin.auth.resetPasswordForEmail(email);
    return error ? { error: { code: error.code, status: error.status } } : {};
  },
  // S80: si la cuenta ya está confirmada (usó su invitación o un admin le puso clave). Sin confirmar: nunca entró.
  cuentaConfirmada: async (id) => {
    const { data, error } = await admin.auth.admin.getUserById(id);
    if (error || !data?.user) throw new Error('lectura de la cuenta');
    return Boolean(data.user.email_confirmed_at);
  },
  // S80: cuántos correos con enlace se le mandaron a ese usuario desde `desde` (ISO): las filas admin_enviar_enlace
  // de `actividad`. De acá sale el tope por hora.
  contarEnlaces: async (usuario, desde) => {
    const { count, error } = await admin.from('actividad').select('id', { count: 'exact', head: true })
      .eq('tipo', TIPOS_REGISTRO.enviar_enlace).eq('detalle->>usuario', usuario).gte('creado', desde);
    if (error) throw new Error('conteo de enlaces');
    return count ?? 0;
  },
  guardarMiembro: async (m) => {
    const { error } = await admin.from('miembros').upsert(m, { onConflict: 'email' });
    return error ? { error: { code: error.code } } : {};
  },
  cambiarClave: async (id, clave) => {
    // S80: además confirma la cuenta: una invitada que nunca abrió su correo puede entrar con la clave a mano.
    const { error } = await admin.auth.admin.updateUserById(id, { password: clave, email_confirm: true });
    return error ? { error: { code: error.code, status: error.status } } : {};
  },
  // S65: borra todas las sesiones de la cuenta (y sus refresh tokens, en cascada) con la RPC public.cerrar_sesiones,
  // que solo ejecuta service_role y llama a private.cerrar_sesiones (migración cerrar_sesiones).
  cerrarSesiones: async (id) => {
    const { error } = await admin.rpc('cerrar_sesiones', { p_user_id: id });
    return error ? { error: { code: error.code } } : {};
  },
  // S65: el id de la cuenta de Auth con ese correo, o null (para una cuenta sin fila en miembros).
  cuentaPorEmail: async (email) => {
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error('lectura de cuentas');
      const users = data?.users || [];
      const u = users.find(x => String(x.email || '').toLowerCase() === email);
      if (u) return u.id;
      if (users.length < 1000) break;
    }
    return null;
  },
  cambiarRol: async (email, rol) => {
    const { error } = await admin.from('miembros').update({ rol }).eq('email', email);
    return error ? { error: { code: error.code } } : {};
  },
  borrarCuenta: async (id) => {
    const { error } = await admin.auth.admin.deleteUser(id);
    return error ? { error: { code: error.code, status: error.status } } : {};
  },
  borrarMiembro: async (email) => {
    const { error } = await admin.from('miembros').delete().eq('email', email);
    return error ? { error: { code: error.code } } : {};
  },
});
