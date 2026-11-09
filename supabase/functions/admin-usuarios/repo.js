// S59: lo que la Edge Function admin-usuarios le pide a Supabase, con un cliente creado con la clave secreta (la
// inyecta Supabase en la función; nunca va al frontend). Misma interfaz que el repositorio en memoria de
// manejador.test.js. Lo prueba de punta a punta pruebas/s59-usuarios-admin.spec.mjs contra el Supabase local de la CI.
//
// Una lectura de la base que falla lanza (el manejador responde 500 sin detalles); lo que cambia algo devuelve
// {error} para que el manejador decida el mensaje.

const COLUMNAS = 'email, rol, nombre, user_id, created_at';

const leer = async (consulta) => {
  const { data, error } = await consulta;
  if (error) throw new Error('lectura de miembros');
  return data;
};

/** @param {any} admin cliente de supabase-js con la clave secreta, sin sesión persistida */
export const crearRepo = (admin) => ({
  usuarioDeToken: async (token) => {
    const { data, error } = await admin.auth.getUser(token);
    return error ? null : (data?.user || null);
  },
  miembroPorUserId: (id) => leer(admin.from('miembros').select(COLUMNAS).eq('user_id', id).maybeSingle()),
  miembroPorEmail: (email) => leer(admin.from('miembros').select(COLUMNAS).eq('email', email).maybeSingle()),
  listarMiembros: () => leer(admin.from('miembros').select(COLUMNAS).order('email')),
  ultimosAccesos: async () => {
    const accesos = new Map();
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error('lectura de cuentas');
      const users = data?.users || [];
      for (const u of users) accesos.set(u.id, u.last_sign_in_at || null);
      if (users.length < 1000) break;
    }
    return accesos;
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
  guardarMiembro: async (m) => {
    const { error } = await admin.from('miembros').upsert(m, { onConflict: 'email' });
    return error ? { error: { code: error.code } } : {};
  },
  cambiarClave: async (id, clave) => {
    const { error } = await admin.auth.admin.updateUserById(id, { password: clave });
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
