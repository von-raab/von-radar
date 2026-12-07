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
// S80: `crear` sin clave invita: Supabase Auth crea la cuenta sin clave utilizable y le manda a la persona el correo
// con un enlace de un solo uso para que la cree ella en /crear-clave (el correo sale por el SMTP del proyecto, con las
// plantillas de supabase/templates/; la función no arma ni ve el enlace). Si el correo no sale, no queda nada a
// medias: se deshace el alta. `enviar_enlace` lo reenvía (sirve de "olvidé mi clave": no toca la clave ni las
// sesiones hasta que la persona crea la nueva): invitación de nuevo si nunca la usó, recuperación si ya tiene
// cuenta. Tope: ENLACES_POR_HORA por usuario, contado en `actividad`. Con clave, `crear` sigue como antes (la
// alternativa sin correo).
import { cabecerasCors, emailDeUsuario, usuarioDeEmail, validarUsuario, validarClave, validarRol, limpiarNombre,
  ENLACES_POR_HORA, TIPOS_REGISTRO } from './reglas.js';

class ErrorPedido extends Error {
  /** @param {number} status @param {string} mensaje @param {string} [codigo] para que la pantalla sepa qué ofrecer */
  constructor(status, mensaje, codigo = '') { super(mensaje); this.status = status; this.codigo = codigo; }
}
const falla = (status, mensaje, codigo = '') => { throw new ErrorPedido(status, mensaje, codigo); };

const yaExiste = (error) => ['email_exists', 'user_already_exists'].includes(String(error?.code || ''));

// Los errores de Auth (al crear la cuenta o cambiar la clave), dichos para el equipo.
const errorDeAuth = (error) => {
  const codigo = String(error?.code || '');
  if (yaExiste(error)) return new ErrorPedido(409, 'Ese usuario ya existe.');
  if (codigo === 'weak_password') return new ErrorPedido(400, 'La contraseña es muy corta: tiene que tener al menos 6 caracteres.');
  if (codigo === 'same_password') return new ErrorPedido(400, 'La contraseña nueva es igual a la que tenía.');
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
 * S80: Auth no mandó el correo. `sigue`: qué pasó con lo pedido ("No se creó el usuario…").
 *  - email_address_not_authorized: el proyecto no tiene SMTP propio (el remitente por defecto de Supabase solo le
 *    escribe a los miembros de la organización) → 503 "El correo no está configurado".
 *  - over_email_send_rate_limit (429): el tope de correos por hora de Auth, o el minuto entre dos correos a la misma
 *    persona.
 *  - lo demás (SMTP caído, clave de aplicación vencida, Gmail rechazó): 502.
 * @param {{code?: string, status?: number} | undefined} error @param {string} sigue
 */
const errorDeCorreo = (error, sigue) => {
  const codigo = String(error?.code || '');
  if (codigo === 'email_address_not_authorized')
    return new ErrorPedido(503, `El correo no está configurado en Supabase (falta el SMTP). ${sigue}`, 'correo_sin_configurar');
  if (codigo === 'over_email_send_rate_limit' || error?.status === 429)
    return new ErrorPedido(429, `Supabase no deja mandar más correos por ahora (tope de envíos). ${sigue}`, 'correo_no_enviado');
  return new ErrorPedido(502, `No se pudo enviar el correo. ${sigue}`, 'correo_no_enviado');
};

/**
 * @param {{repo: any, origenesExtra?: string[], ahora?: () => Date}} opciones
 * @returns {(req: Request) => Promise<Response>}
 */
export const crearManejador = ({ repo, origenesExtra = [], ahora = () => new Date() }) => async (req) => {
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
    // S76: sin el código confirmado en esta sesión, nada si se exige el código. S104 (SB-04): y aunque la exigencia
    // esté apagada, quien ya activó su código tampoco entra solo con la contraseña (como private.es_miembro).
    if (usuario.aal !== 'aal2' && ((await repo.exigirCodigo()) || (await repo.tieneCodigo(usuario.id)))) {
      falla(403, SIN_CODIGO);
    }
    // Revisión 2026-12-02 (S118): la base cierra las sesiones viejas (sesion_dias) y las borradas; acá también.
    if (!(await repo.sesionViva(token))) falla(401, 'La sesión venció. Vuelve a entrar.');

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
    const SIN_CERRAR = 'La contraseña se cambió, pero no se pudieron cerrar sus sesiones abiertas. Ponle otra contraseña en un momento para cerrarlas.';
    const sinError = (r, mensaje) => {
      if (r?.error?.code === 'VR001') falla(400, SIN_ADMIN);
      if (r?.error) falla(500, mensaje);
    };
    // S76: la fila de Auditoría. Si no se puede escribir, la acción ya está hecha: se avisa en el log (sin datos).
    const registrar = async (detalle, tipo = TIPOS_REGISTRO[accion]) => {
      const r = await repo.registrar(usuario.id, tipo, detalle).catch(() => ({ error: {} }));
      if (r?.error) console.error(`admin-usuarios: ${accion} → registro no guardado (${r.error.code || '-'})`);
      return r;
    };
    // S80: el tope de correos con enlace a una misma persona en la última hora.
    const bajoElTope = async (nombreUsuario) => {
      const desde = new Date(ahora().getTime() - 60 * 60 * 1000).toISOString();
      if ((await repo.contarEnlaces(nombreUsuario, desde)) >= ENLACES_POR_HORA)
        falla(429, `Ya se enviaron ${ENLACES_POR_HORA} enlaces a ${nombreUsuario} en la última hora. Espera un rato o cámbiale la contraseña a mano.`, 'tope_de_enlaces');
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
        // S80: sin clave, la persona la crea con el enlace del correo; con clave, como siempre (sin correo).
        const porCorreo = cuerpo.clave == null || cuerpo.clave === '';
        const problema = validarUsuario(cuerpo.usuario) || (porCorreo ? '' : validarClave(cuerpo.clave)) || validarRol(cuerpo.rol);
        if (problema) falla(400, problema);
        const email = emailDeUsuario(cuerpo.usuario);
        const previo = await repo.miembroPorEmail(email);
        if (previo?.user_id) falla(409, 'Ese usuario ya existe.');
        const nombre = limpiarNombre(cuerpo.nombre);
        if (porCorreo) {
          const nombreUsuario = usuarioDeEmail(email);
          await bajoElTope(nombreUsuario);
          const SIGUE = 'No se creó el usuario: vuelve a intentar o define una contraseña ahora.';
          const NO_GUARDADO = 'No se pudo guardar el usuario. Vuelve a intentar.';
          // Como estaba antes de este pedido: sin fila, o con la fila sin cuenta que ya tenía.
          const restaurar = () => (previo
            ? repo.guardarMiembro({ email, rol: previo.rol, nombre: previo.nombre ?? null, user_id: null })
            : repo.borrarMiembro(email));
          // La fila de miembros va primero: el hook de Auth (before_user_created) solo deja crear cuentas de miembros.
          sinError(await repo.guardarMiembro({ email, rol: cuerpo.rol, nombre, user_id: null }), NO_GUARDADO);
          let inv = await repo.invitar(email).catch(() => ({ error: {} }));
          let id = inv?.id || null;
          if (inv?.error && yaExiste(inv.error)) {
            // S65 · H-bug 19: la cuenta de Auth ya existía (confirmada) sin fila en miembros. No se le toca la clave:
            // se le manda la recuperación para que cree una nueva.
            id = await repo.cuentaPorEmail(email);
            inv = id ? await repo.enviarRecuperacion(email).catch(() => ({ error: {} })) : inv;
            if (inv?.error) { await restaurar(); throw id ? errorDeCorreo(inv.error, SIGUE) : errorDeAuth(inv.error); }
          } else if (inv?.error || !id) {
            // Si Auth alcanzó a crear la cuenta antes de fallar el envío, se borra (solo una sin confirmar: nadie la usó).
            const resto = await repo.cuentaPorEmail(email).catch(() => null);
            if (resto && !(await repo.cuentaConfirmada(resto).catch(() => true))) await repo.borrarCuenta(resto);
            await restaurar();
            throw errorDeCorreo(inv?.error, SIGUE);
          }
          const m = { email, rol: cuerpo.rol, nombre, user_id: id };
          const g = await repo.guardarMiembro(m);
          if (g?.error) {
            if (inv?.id) await repo.borrarCuenta(id);   // la creó este pedido: sin fila en miembros no serviría
            await restaurar();
            sinError(g, NO_GUARDADO);
          }
          await registrar({ usuario: nombreUsuario, rol: cuerpo.rol });
          await registrar({ usuario: nombreUsuario }, TIPOS_REGISTRO.enviar_enlace);
          return responder(201, { usuario: fila({ ...m, created_at: new Date().toISOString() }, null, usuario.id), correo: 'enviado' });
        }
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
        if (m.user_id === usuario.id) falla(400, 'Tu propia contraseña se cambia en «Cambiar mi contraseña», en el menú Más.');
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
        const eraAdmin = m.rol === 'admin';
        // A un admin primero se le quita el rol: si la base lo frena (era el último), no se borró nada.
        if (eraAdmin) sinError(await repo.cambiarRol(m.email, 'equipo'), 'No se pudo eliminar. Vuelve a intentar.');
        // Primero la cuenta; después la fila de miembros. BUG-10: si Auth no la borra (caído), un admin recupera su
        // rol, para que no quede una cuenta a medio borrar con otro rol.
        if (m.user_id) {
          const r = await Promise.resolve(repo.borrarCuenta(m.user_id)).catch(() => ({ error: {} }));
          if (r?.error && eraAdmin) await Promise.resolve(repo.cambiarRol(m.email, 'admin')).catch(() => null);
          sinError(r, 'No se pudo eliminar la cuenta. Vuelve a intentar.');
        }
        sinError(await repo.borrarMiembro(m.email), 'Se borró la cuenta, pero no su fila de miembros. Vuelve a intentar.');
        await registrar({ usuario: usuarioDeEmail(m.email) });
        return responder(200, { ok: true });
      }
      case 'enviar_enlace': {
        // S80: reenviar el enlace para crear la contraseña (también es el "olvidé mi clave": lo pide la persona a un
        // admin). No cambia la clave ni cierra sesiones: eso pasa cuando la persona crea la nueva en /crear-clave.
        const m = await objetivo();
        if (!m.user_id) falla(404, 'Ese usuario todavía no tiene cuenta.');
        const nombreUsuario = usuarioDeEmail(m.email);
        await bajoElTope(nombreUsuario);
        // Primero se anota (de esa fila sale el tope): si no se puede anotar, no se manda.
        const r = await registrar({ usuario: nombreUsuario });
        if (r?.error) falla(500, 'No se pudo enviar el enlace. Vuelve a intentar en un momento.');
        // Quien nunca usó su invitación no tiene la cuenta confirmada: se le invita de nuevo. Al resto, recuperación.
        const e = (await repo.cuentaConfirmada(m.user_id))
          ? await repo.enviarRecuperacion(m.email).catch(() => ({ error: {} }))
          : await repo.invitar(m.email).catch(() => ({ error: {} }));
        if (e?.error) throw errorDeCorreo(e.error, 'Su contraseña sigue igual: vuelve a intentar o cámbiasela a mano.');
        return responder(200, { ok: true, correo: 'enviado' });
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
          'El código se quitó, pero no se pudieron cerrar sus sesiones abiertas. Cámbiale la contraseña en un momento para cerrarlas.');
        await registrar({ usuario: usuarioDeEmail(m.email) });
        return responder(200, { ok: true, quitados: r?.n ?? 0 });
      }
      default:
        falla(400, 'Acción desconocida.');
    }
  } catch (e) {
    if (e instanceof ErrorPedido) {
      if (e.status >= 500) console.error(`admin-usuarios: ${accion || '-'} → ${e.status}`);
      return responder(e.status, { error: e.message, ...(e.codigo ? { codigo: e.codigo } : {}) });
    }
    // Solo el nombre del error: el mensaje podría traer datos del pedido.
    console.error(`admin-usuarios: ${accion || '-'} → 500 (${e?.name || 'Error'})`);
    return responder(500, { error: 'Algo falló en el servidor. Vuelve a intentar en un momento.' });
  }
};
