// S59: el manejador de la Edge Function admin-usuarios, sin Deno ni red: recibe un `repo` (repo.js, contra Supabase con
// la clave secreta; en los tests, uno en memoria) y devuelve `(req: Request) => Promise<Response>`.
//
// Seguridad: exige el JWT de una sesión (Authorization: Bearer), se lo valida a Auth y comprueba en `miembros` (por
// user_id) que quien llama es admin. La UI de B esconde la sección a quien no es admin, pero la barrera es esta.
// Un admin no puede quitarse el rol ni eliminarse, y nunca se baja ni se borra al último admin.
// S65: cambiar la clave de alguien cierra todas sus sesiones abiertas (repo.cerrarSesiones, la RPC cerrar_sesiones);
// la propia se cambia desde "Cambiar mi contraseña" (conserva la sesión en uso). Crear un usuario cuya cuenta de Auth
// ya existe sin fila en `miembros` le crea la fila con el rol pedido y le pone la clave escrita.
// Nunca se escribe una clave en los logs ni en una respuesta: los logs solo llevan la acción y el código.
// S76: con "Exigir código a los admins" encendido (config_equipo.exigir_codigo_admins, por defecto sí) la sesión de
// quien llama tiene que ser aal2 (entró con la clave y el código de 6 dígitos); si no, 403. `quitar_factor` le quita
// el código a otra persona que perdió el teléfono (nadie se queda afuera: lo hace otro admin) y cierra sus sesiones
// (Auth solo las baja a aal1: el teléfono perdido seguiría adentro). Cada acción que cambia algo deja una fila
// `admin_*` en `actividad` a nombre de quien la hizo, con el usuario afectado (nunca la clave).
import { cabecerasCors, emailDeUsuario, usuarioDeEmail, validarUsuario, validarClave, validarRol, limpiarNombre,
  TIPOS_REGISTRO } from './reglas.js';

class ErrorPedido extends Error {
  /** @param {number} status @param {string} mensaje */
  constructor(status, mensaje) { super(mensaje); this.status = status; }
}
const falla = (status, mensaje) => { throw new ErrorPedido(status, mensaje); };

const yaExiste = (error) => ['email_exists', 'user_already_exists'].includes(String(error?.code || ''));

// Los errores de Auth (al crear la cuenta o cambiar la clave), dichos para el equipo.
const errorDeAuth = (error) => {
  const codigo = String(error?.code || '');
  if (yaExiste(error)) return new ErrorPedido(409, 'Ese usuario ya existe.');
  if (codigo === 'weak_password') return new ErrorPedido(400, 'La clave es muy corta: tiene que tener al menos 6 caracteres.');
  if (codigo === 'same_password') return new ErrorPedido(400, 'La clave nueva es igual a la que tenía.');
  return new ErrorPedido(500, 'Auth no aceptó el cambio. Vuelve a intentar en un momento.');
};

/** Lo que se muestra de un miembro. `cuentas`: id → {ultimo, codigo} (de repo.datosDeCuentas). */
const fila = (m, cuentas, yo) => {
  const c = (m.user_id && cuentas?.get(m.user_id)) || null;
  return {
    email: m.email,
    usuario: usuarioDeEmail(m.email),
    nombre: m.nombre ?? null,
    rol: m.rol,
    con_cuenta: Boolean(m.user_id),
    ultimo_acceso: c?.ultimo || null,
    con_codigo: Boolean(c?.codigo),   // S76: tiene un código de verificación activo
    creado: m.created_at ?? null,
    yo: Boolean(yo && m.user_id === yo),
  };
};

const SIN_CODIGO = 'Confirma tu código de verificación para administrar usuarios.';

/**
 * @param {{repo: any, origenesExtra?: string[]}} opciones
 * @returns {(req: Request) => Promise<Response>}
 */
export const crearManejador = ({ repo, origenesExtra = [] }) => async (req) => {
  const cors = cabecerasCors(req.headers.get('Origin'), origenesExtra);
  const responder = (status, cuerpo) => new Response(cuerpo == null ? null : JSON.stringify(cuerpo),
    { status, headers: { ...cors, ...(cuerpo == null ? {} : { 'Content-Type': 'application/json; charset=utf-8' }) } });

  if (req.method === 'OPTIONS') return responder(204, null);
  if (req.method !== 'POST') return responder(405, { error: 'Método no permitido.' });

  let accion = '';
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) falla(401, 'Falta la sesión. Vuelve a entrar.');
    const usuario = await repo.usuarioDeToken(token);
    if (!usuario?.id) falla(401, 'La sesión venció. Vuelve a entrar.');
    const yo = await repo.miembroPorUserId(usuario.id);
    if (yo?.rol !== 'admin') falla(403, 'Solo un admin puede administrar usuarios.');
    // S76: sin el código confirmado en esta sesión, nada (salvo que un admin haya apagado la exigencia).
    if (usuario.aal !== 'aal2' && (await repo.exigirCodigo())) falla(403, SIN_CODIGO);

    let cuerpo;
    try { cuerpo = await req.json(); } catch { falla(400, 'El pedido no es JSON.'); }
    accion = String(cuerpo?.accion || '');

    // El miembro sobre el que se actúa (por usuario o correo), o 404.
    const objetivo = async () => {
      const problema = validarUsuario(cuerpo.usuario);
      if (problema) falla(400, problema);
      const m = await repo.miembroPorEmail(emailDeUsuario(cuerpo.usuario));
      if (!m) falla(404, 'Ese usuario no existe.');
      return m;
    };
    // Bajar o borrar a un admin solo si queda otro.
    const SIN_ADMIN = 'Tiene que quedar al menos un admin.';
    const quedaOtroAdmin = async (m) => {
      if (m.rol === 'admin' && (await repo.contarAdmins()) <= 1) falla(400, SIN_ADMIN);
    };
    // S64: la base también lo exige (trigger de miembros, SQLSTATE VR001; cubre dos admins que se bajan a la vez).
    const SIN_CERRAR = 'La clave se cambió, pero no se pudieron cerrar sus sesiones abiertas. Ponle otra clave en un momento para cerrarlas.';
    const sinError = (r, mensaje) => {
      if (r?.error?.code === 'VR001') falla(400, SIN_ADMIN);
      if (r?.error) falla(500, mensaje);
    };
    // S76: la fila de Auditoría. Si no se puede escribir, la acción ya está hecha: se avisa en el log (sin datos).
    const registrar = async (detalle) => {
      const r = await repo.registrar(usuario.id, TIPOS_REGISTRO[accion], detalle).catch(() => ({ error: {} }));
      if (r?.error) console.error(`admin-usuarios: ${accion} → registro no guardado (${r.error.code || '-'})`);
    };

    switch (accion) {
      case 'listar': {
        const miembros = await repo.listarMiembros();
        const cuentas = await repo.datosDeCuentas(miembros.map(m => m.user_id).filter(Boolean));
        const usuarios = miembros.map(m => fila(m, cuentas, usuario.id))
          .sort((a, b) => a.usuario.localeCompare(b.usuario, 'es'));
        return responder(200, { usuarios });
      }
      case 'crear': {
        const problema = validarUsuario(cuerpo.usuario) || validarClave(cuerpo.clave) || validarRol(cuerpo.rol);
        if (problema) falla(400, problema);
        const email = emailDeUsuario(cuerpo.usuario);
        const previo = await repo.miembroPorEmail(email);
        if (previo?.user_id) falla(409, 'Ese usuario ya existe.');
        const nombre = limpiarNombre(cuerpo.nombre);
        const cuenta = await repo.crearCuenta(email, cuerpo.clave);
        if (cuenta?.error && !yaExiste(cuenta.error)) throw errorDeAuth(cuenta.error);
        if (cuenta?.error) {
          // S65 · H-bug 19: la cuenta de Auth existe pero no tiene fila en miembros (no salía en la lista y crearla
          // decía "ya existe"). Se le pone la clave escrita, se le crea la fila y se cierran sus sesiones viejas.
          const id = await repo.cuentaPorEmail(email);
          if (!id) throw errorDeAuth(cuenta.error);
          const c = await repo.cambiarClave(id, cuerpo.clave);
          if (c?.error && c.error.code !== 'same_password') throw errorDeAuth(c.error);
          const m = { email, rol: cuerpo.rol, nombre, user_id: id };
          // No se borra la cuenta si esto falla: no la creó este pedido.
          sinError(await repo.guardarMiembro(m), 'No se pudo guardar el usuario. Vuelve a intentar.');
          sinError(await repo.cerrarSesiones(id), SIN_CERRAR);
          await registrar({ usuario: usuarioDeEmail(email), rol: cuerpo.rol });
          return responder(201, { usuario: fila({ ...m, created_at: new Date().toISOString() }, null, usuario.id) });
        }
        const m = { email, rol: cuerpo.rol, nombre, user_id: cuenta.id };
        const g = await repo.guardarMiembro(m);
        if (g?.error) {
          await repo.borrarCuenta(cuenta.id);   // sin fila en miembros la cuenta no serviría: se deshace
          falla(500, 'No se pudo guardar el usuario. Vuelve a intentar.');
        }
        await registrar({ usuario: usuarioDeEmail(email), rol: cuerpo.rol });
        return responder(201, { usuario: fila({ ...m, created_at: new Date().toISOString() }, null, usuario.id) });
      }
      case 'cambiar_clave': {
        const m = await objetivo();
        const problema = validarClave(cuerpo.clave);
        if (problema) falla(400, problema);
        if (!m.user_id) falla(404, 'Ese usuario todavía no tiene cuenta.');
        // S65: cerrar todas las sesiones también cerraría la que está usando quien llama.
        if (m.user_id === usuario.id) falla(400, 'Tu propia clave se cambia en «Cambiar mi contraseña», en el menú Más.');
        const r = await repo.cambiarClave(m.user_id, cuerpo.clave);
        if (r?.error) throw errorDeAuth(r.error);
        // S65 · H-seg 1: con la clave nueva, nadie sigue adentro con la vieja (se borran sus sesiones y refresh tokens).
        sinError(await repo.cerrarSesiones(m.user_id), SIN_CERRAR);
        await registrar({ usuario: usuarioDeEmail(m.email) });
        return responder(200, { ok: true });
      }
      case 'cambiar_rol': {
        const m = await objetivo();
        const problema = validarRol(cuerpo.rol);
        if (problema) falla(400, problema);
        if (m.rol === cuerpo.rol) return responder(200, { ok: true });
        if (m.user_id === usuario.id) falla(400, 'No puedes quitarte el rol de admin a ti mismo. Pídeselo a otro admin.');
        await quedaOtroAdmin(m);
        sinError(await repo.cambiarRol(m.email, cuerpo.rol), 'No se pudo cambiar el rol. Vuelve a intentar.');
        await registrar({ usuario: usuarioDeEmail(m.email), rol: cuerpo.rol });
        return responder(200, { ok: true });
      }
      case 'eliminar': {
        const m = await objetivo();
        if (m.user_id === usuario.id) falla(400, 'No puedes eliminar tu propia cuenta. Pídeselo a otro admin.');
        await quedaOtroAdmin(m);
        // A un admin primero se le quita el rol: si la base lo frena (era el último), no se borró nada.
        if (m.rol === 'admin') sinError(await repo.cambiarRol(m.email, 'equipo'), 'No se pudo eliminar. Vuelve a intentar.');
        // Primero la cuenta (si falla, no cambió nada más); después la fila de miembros.
        if (m.user_id) sinError(await repo.borrarCuenta(m.user_id), 'No se pudo eliminar la cuenta. Vuelve a intentar.');
        sinError(await repo.borrarMiembro(m.email), 'Se borró la cuenta, pero no su fila de miembros. Vuelve a intentar.');
        await registrar({ usuario: usuarioDeEmail(m.email) });
        return responder(200, { ok: true });
      }
      case 'quitar_factor': {
        // S76: alguien perdió el teléfono. Se le borran sus códigos y se cierran todas sus sesiones (Auth solo las
        // baja a aal1 al borrar el factor: el teléfono perdido con el Radar abierto seguiría renovando su token). La
        // próxima vez que entre, si es admin y se exige, vuelve a activarlo con un QR nuevo.
        const m = await objetivo();
        if (!m.user_id) falla(404, 'Ese usuario todavía no tiene cuenta.');
        if (m.user_id === usuario.id) falla(400, 'Tu propio código no se quita desde acá. Pídeselo a otro admin.');
        const r = await repo.quitarFactores(m.user_id);
        if (r?.error) falla(500, 'No se pudo quitar el código. Vuelve a intentar en un momento.');
        sinError(await repo.cerrarSesiones(m.user_id),
          'El código se quitó, pero no se pudieron cerrar sus sesiones abiertas. Cámbiale la clave en un momento para cerrarlas.');
        await registrar({ usuario: usuarioDeEmail(m.email) });
        return responder(200, { ok: true, quitados: r?.n ?? 0 });
      }
      default:
        falla(400, 'Acción desconocida.');
    }
  } catch (e) {
    if (e instanceof ErrorPedido) {
      if (e.status >= 500) console.error(`admin-usuarios: ${accion || '-'} → ${e.status}`);
      return responder(e.status, { error: e.message });
    }
    // Solo el nombre del error: el mensaje podría traer datos del pedido.
    console.error(`admin-usuarios: ${accion || '-'} → 500 (${e?.name || 'Error'})`);
    return responder(500, { error: 'Algo falló en el servidor. Vuelve a intentar en un momento.' });
  }
};
