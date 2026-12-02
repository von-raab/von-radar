// S59: la sección "Usuarios" de Ajustes, solo en B y solo para un admin. Crear un usuario (S80: usuario, nombre y
// rol; la persona recibe un correo y crea su contraseña. "Sin correo: definir una contraseña ahora" es la alternativa por
// si el correo falla), y en la lista: enviarle el enlace para crear contraseña (sirve de "olvidé mi clave"), cambiarle la clave, cambiarle el rol o eliminarlo (con confirmación en la
// misma fila). Todo pasa por la Edge Function admin-usuarios (datos/usuarios.js), que es la barrera real: esconder
// la sección a quien no es admin es solo comodidad. pintarCfg() (mas.js) la llama cada vez que se abre Ajustes y al
// cambiar A ↔ B: en A o sin rol admin la sección queda oculta.
import { esc } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { esB } from '../ui/version.js';
import { avisar } from '../ui/avisos.js';
import { esAdmin } from '../estado.js';
import { listarUsuarios, crearUsuario, cambiarClaveDe, cambiarRolDe, eliminarUsuario, quitarCodigoDe, enviarEnlaceA } from '../datos/usuarios.js';
import { validarAlta, validarClave, ultimoAccesoTxt, CLAVE_MINIMA, DOMINIO } from '../calculo/usuarios.js';

/** @type {{lista: import('../datos/usuarios.js').Usuario[] | null, error: string, editando: string, borrando: string,
 *   quitando: string, ocupado: string, pedido: number}} */
const U = { lista: null, error: '', editando: '', borrando: '', quitando: '', ocupado: '', pedido: 0 };

const caja = () => $('cfgUsuarios');

const ROL_TXT = { admin: 'Admin', equipo: 'Equipo' };

// El botón "Mostrar" de un campo de clave: cambia el tipo y lo dice (aria-pressed).
const verClave = (btn) => {
  const campo = /** @type {HTMLInputElement} */ ($(btn.getAttribute('aria-controls')));
  const ver = campo.type === 'password';
  campo.type = ver ? 'text' : 'password';
  btn.setAttribute('aria-pressed', String(ver));
  btn.textContent = ver ? 'Ocultar' : 'Mostrar';
};

const CREAR_CORREO = 'Crear y enviar correo', CREAR_CLAVE = 'Crear usuario';

// S80: "Sin correo: definir una contraseña ahora" muestra el campo de la contraseña y cambia lo que hace el botón.
// 2026-11-17: en todo lo que se ve dice "contraseña", como el resto del Radar (antes decía "clave" acá).
const sinCorreo = () => /** @type {HTMLInputElement} */ ($('usrSinCorreo')).checked;
const alCambiarModo = () => {
  const manual = sinCorreo();
  $('usrClaveCaja').hidden = !manual;
  $('usrCrear').textContent = manual ? CREAR_CLAVE : CREAR_CORREO;
  if (!manual) { /** @type {HTMLInputElement} */ ($('usrClave')).value = ''; $('usrClave').removeAttribute('aria-invalid'); }
};

const formulario = () => `
  <div class="chead"><h4 id="usrTit">Usuarios</h4></div>
  <p class="de">Quién puede entrar al Radar y con qué rol. Al crear un usuario le llega un correo a su casilla
    @${DOMINIO} con un enlace para crear su contraseña (dura 24 horas). Si la olvida o el enlace venció, «Enviar
    enlace» le manda otro. Sin correo, puedes definirle una contraseña tú (${CLAVE_MINIMA} caracteres o más) y pasársela
    por un canal privado. Cambiarle la contraseña a alguien cierra sus sesiones abiertas. Si perdió el teléfono con su código de
    verificación, «Quitar código» se lo quita: al volver a entrar lo activa de nuevo.</p>
  <form id="usrForm" class="usr-alta" novalidate aria-labelledby="usrTit">
    <label class="usr-campo"><span>Usuario</span>
      <span class="usr-con-sufijo"><input id="usrUsuario" type="text" autocomplete="off" autocapitalize="none"
        spellcheck="false" placeholder="nombre.apellido" aria-describedby="usrMsg"><span class="usr-sufijo">@${DOMINIO}</span></span></label>
    <label class="usr-campo"><span>Nombre</span>
      <input id="usrNombre" type="text" autocomplete="off" placeholder="Opcional" maxlength="80"></label>
    <label class="usr-campo"><span>Rol</span>
      <select id="usrRol"><option value="equipo">Equipo</option><option value="admin">Admin</option></select></label>
    <button class="pbtn" id="usrCrear" type="submit">${CREAR_CORREO}</button>
    <div class="usr-sin-correo">
      <label class="usr-check"><input id="usrSinCorreo" type="checkbox" aria-controls="usrClaveCaja"> Sin correo: definir una contraseña ahora</label>
      <label class="usr-campo" id="usrClaveCaja" hidden><span>Contraseña</span>
        <span class="usr-clave"><input id="usrClave" type="password" autocomplete="new-password" minlength="${CLAVE_MINIMA}"
          aria-describedby="usrMsg"><button type="button" class="usr-ver" data-usr-ver aria-controls="usrClave"
          aria-pressed="false">Mostrar</button></span></label>
    </div>
  </form>
  <p class="usr-msg" id="usrMsg" role="alert" hidden></p>
  <div id="usrLista" aria-live="polite"></div>`;

const fila = (u, ahora) => {
  const e = esc(u.usuario), ocup = U.ocupado === u.email ? ' disabled' : '';
  const nombre = u.nombre ? `<b>${esc(u.nombre)}</b><small>${e}</small>` : `<b>${e}</b>`;
  const yo = u.yo ? ' <span class="usr-yo">tú</span>' : '';
  let acciones;
  if (U.quitando === u.email) {
    acciones = `<span class="usr-confirma" role="group" aria-label="Confirmar quitar código">¿Quitar el código de ${e}? Se cierran sus sesiones.
      <button type="button" class="pbtn chico usr-peligro" data-usr="quitar-si" data-email="${esc(u.email)}"${ocup}>Sí, quitar</button>
      <button type="button" class="pbtn chico sec" data-usr="cancelar"${ocup}>Cancelar</button></span>`;
  } else if (U.borrando === u.email) {
    acciones = `<span class="usr-confirma" role="group" aria-label="Confirmar eliminar">¿Eliminar a ${e}?
      <button type="button" class="pbtn chico usr-peligro" data-usr="eliminar-si" data-email="${esc(u.email)}"${ocup}>Sí, eliminar</button>
      <button type="button" class="pbtn chico sec" data-usr="cancelar"${ocup}>Cancelar</button></span>`;
  } else {
    const otroRol = u.rol === 'admin' ? 'equipo' : 'admin';
    const tituloYo = u.yo ? ' title="No puedes cambiar tu propio rol ni eliminar tu cuenta: pídeselo a otro admin."' : '';
    acciones = `<button type="button" class="pbtn chico sec" data-usr="enlace" data-email="${esc(u.email)}"
        aria-label="Enviar enlace para crear contraseña a ${e}"${u.con_cuenta ? ocup : ' disabled'}
        title="${u.con_cuenta ? 'Le manda un correo con un enlace para crear una contraseña nueva. Dura 24 horas.' : 'Todavía no tiene cuenta.'}">Enviar enlace</button>
      <button type="button" class="pbtn chico sec" data-usr="clave" data-email="${esc(u.email)}"${ocup}
        ${u.yo ? ' disabled title="Tu propia contraseña se cambia en «Cambiar mi contraseña», en el menú Más."'
          : u.con_cuenta ? '' : ' disabled title="Todavía no tiene cuenta."'}>Cambiar contraseña</button>
      <button type="button" class="pbtn chico sec" data-usr="rol" data-rol="${otroRol}" data-email="${esc(u.email)}"
        ${u.yo ? ' disabled' : ocup}${tituloYo}>${otroRol === 'admin' ? 'Hacer admin' : 'Pasar a equipo'}</button>
      <button type="button" class="pbtn chico sec" data-usr="eliminar" data-email="${esc(u.email)}"
        ${u.yo ? ' disabled' : ocup}${tituloYo}>Eliminar</button>${u.con_codigo && !u.yo ? `
      <button type="button" class="pbtn chico sec" data-usr="quitar" data-email="${esc(u.email)}"${ocup}>Quitar código</button>` : ''}`;
  }
  const editor = U.editando === u.email ? `<tr class="usr-editor"><td colspan="4">
      <form class="usr-nueva" data-usr-form="clave" data-email="${esc(u.email)}" novalidate>
        <label class="usr-campo"><span>Contraseña nueva para ${e}</span>
          <span class="usr-clave"><input id="usrNueva" type="password" autocomplete="new-password" minlength="${CLAVE_MINIMA}"><button
            type="button" class="usr-ver" data-usr-ver aria-controls="usrNueva" aria-pressed="false">Mostrar</button></span></label>
        <button class="pbtn chico" type="submit"${ocup}>Guardar contraseña</button>
        <button class="pbtn chico sec" type="button" data-usr="cancelar"${ocup}>Cancelar</button>
      </form></td></tr>` : '';
  return `<tr data-usuario="${e}">
      <td class="usr-quien">${nombre}${yo}</td>
      <td><span class="usr-rol" data-rol="${esc(u.rol)}">${ROL_TXT[u.rol] || esc(u.rol)}</span>${u.con_codigo
        ? '<span class="usr-codigo">Con código</span>' : ''}</td>
      <td class="usr-acceso">${esc(u.con_cuenta ? ultimoAccesoTxt(u.ultimo_acceso, ahora) : 'Sin cuenta')}</td>
      <td class="usr-acciones">${acciones}</td></tr>${editor}`;
};

const pintarLista = () => {
  const cont = $('usrLista'); if (!cont) return;
  if (U.error && !U.lista) {
    cont.innerHTML = `<p class="usr-msg" data-tipo="error">${esc(U.error)}
      <button type="button" class="pbtn chico sec" data-usr="reintentar">Reintentar</button></p>`;
    return;
  }
  if (!U.lista) { cont.innerHTML = '<p class="nota">Leyendo los usuarios…</p>'; return; }
  const ahora = new Date();
  cont.innerHTML = `<table class="lst usr-tabla" id="usrTabla"><thead><tr>
      <th scope="col">Usuario</th><th scope="col">Rol</th><th scope="col">Último acceso</th><th scope="col"><span class="usr-sr">Acciones</span></th>
    </tr></thead><tbody>${U.lista.map(u => fila(u, ahora)).join('')}</tbody></table>`;
};

const cargarLista = async () => {
  const pedido = ++U.pedido;
  try {
    const lista = await listarUsuarios();
    if (pedido !== U.pedido) return;
    U.lista = lista; U.error = '';
  } catch (err) {
    if (pedido !== U.pedido) return;
    U.error = err?.message || 'No se pudo leer la lista de usuarios.';
    if (U.lista) avisar(U.error);
  }
  pintarLista();
};

const mensaje = (texto, tipo = 'error') => {
  const m = $('usrMsg'); if (!m) return;
  m.hidden = !texto; m.textContent = texto; m.dataset.tipo = tipo;
};

const marcarCampo = (campo) => {
  ['usrUsuario', 'usrClave', 'usrRol'].forEach(id => $(id)?.removeAttribute('aria-invalid'));
  const id = { usuario: 'usrUsuario', clave: 'usrClave', rol: 'usrRol' }[campo];
  if (id) { $(id).setAttribute('aria-invalid', 'true'); $(id).focus(); }
};

const crear = async (ev) => {
  ev.preventDefault();
  const conClave = sinCorreo();
  const alta = { usuario: $('usrUsuario').value, clave: conClave ? $('usrClave').value : '', nombre: $('usrNombre').value,
    rol: $('usrRol').value, conClave };
  const problema = validarAlta(alta);
  if (problema) { marcarCampo(problema.campo); return mensaje(problema.mensaje); }
  marcarCampo('');
  const btn = /** @type {HTMLButtonElement} */ ($('usrCrear'));
  btn.disabled = true; btn.textContent = 'Creando…';
  try {
    const u = await crearUsuario(alta);
    $('usrUsuario').value = ''; $('usrClave').value = ''; $('usrNombre').value = '';
    mensaje(conClave ? `Listo: ${u?.usuario || alta.usuario} ya puede entrar con su usuario y la contraseña que escribiste.`
      : `Listo: a ${u?.email || alta.usuario} le llega un correo para crear su contraseña. El enlace dura 24 horas.`, 'ok');
    avisar(`Usuario ${u?.usuario || alta.usuario} creado`);
    /** @type {HTMLInputElement} */ ($('usrSinCorreo')).checked = false; alCambiarModo();
    await cargarLista();
    $('usrUsuario').focus();
  } catch (err) {
    mensaje(err.message);
    if (String(err.codigo || '').startsWith('correo_')) {
      // S80: el correo no salió (no se creó nada): queda abierta la alternativa de la contraseña a mano.
      /** @type {HTMLInputElement} */ ($('usrSinCorreo')).checked = true; alCambiarModo(); $('usrClave').focus();
    } else if (/ese usuario|el usuario/i.test(err.message)) marcarCampo('usuario');
    else if (/contraseña/i.test(err.message) && conClave) marcarCampo('clave');
  } finally {
    btn.disabled = false; btn.textContent = sinCorreo() ? CREAR_CLAVE : CREAR_CORREO;
  }
};

// Una acción sobre un usuario de la lista: deja la fila ocupada mientras tanto y avisa al terminar.
const sobre = async (email, hacer, listo, deshacer = null) => {
  const u = U.lista?.find(x => x.email === email); if (!u) return;
  U.ocupado = email; pintarLista();
  try {
    await hacer(u);
    U.editando = ''; U.borrando = ''; U.quitando = '';
    avisar(listo(u), deshacer ? { deshacer: () => deshacer(u) } : {});
    await cargarLista();
  } catch (err) {
    avisar(err.message);
    mensaje(err.message);
  } finally {
    U.ocupado = ''; pintarLista();
  }
};

const alClic = (ev) => {
  const t = /** @type {HTMLElement} */ (ev.target);
  const ver = t.closest('[data-usr-ver]');
  if (ver) return verClave(ver);
  const b = /** @type {HTMLElement | null} */ (t.closest('[data-usr]'));
  if (!b || /** @type {HTMLButtonElement} */ (b).disabled) return;
  const email = b.dataset.email || '';
  switch (b.dataset.usr) {
    case 'reintentar': U.error = ''; pintarLista(); cargarLista(); break;
    case 'cancelar': U.editando = ''; U.borrando = ''; U.quitando = ''; pintarLista(); break;
    case 'clave': U.editando = email; U.borrando = ''; U.quitando = ''; mensaje(''); pintarLista(); $('usrNueva')?.focus(); break;
    case 'enlace':
      sobre(email, u => enviarEnlaceA(u.usuario), u => `Enlace enviado a ${u.email}`); break;
    case 'quitar': U.quitando = email; U.editando = ''; U.borrando = ''; pintarLista();
      /** @type {HTMLElement | null} */ (caja().querySelector('[data-usr="cancelar"]'))?.focus(); break;
    case 'quitar-si':
      sobre(email, u => quitarCodigoDe(u.usuario), u => `Código de ${u.usuario} quitado`); break;
    case 'eliminar': U.borrando = email; U.editando = ''; U.quitando = ''; pintarLista();
      /** @type {HTMLElement | null} */ (caja().querySelector('[data-usr="cancelar"]'))?.focus(); break;
    case 'eliminar-si':
      sobre(email, u => eliminarUsuario(u.usuario), u => `Usuario ${u.usuario} eliminado`); break;
    case 'rol': {
      const rol = /** @type {'equipo' | 'admin'} */ (b.dataset.rol);
      sobre(email, u => cambiarRolDe(u.usuario, rol), u => `${u.usuario} ahora es ${ROL_TXT[rol].toLowerCase()}`,
        u => cambiarRolDe(u.usuario, u.rol).then(() => cargarLista(), () => false));
      break;
    }
  }
};

const alEnviar = (ev) => {
  const f = /** @type {HTMLElement} */ (ev.target);
  if (f.id === 'usrForm') return crear(ev);
  if (f.dataset.usrForm !== 'clave') return;
  ev.preventDefault();
  const clave = /** @type {HTMLInputElement} */ ($('usrNueva')).value;
  const problema = validarClave(clave);
  if (problema) { $('usrNueva').setAttribute('aria-invalid', 'true'); $('usrNueva').focus(); return mensaje(problema); }
  mensaje('');
  sobre(f.dataset.email || '', u => cambiarClaveDe(u.usuario, clave), u => `Contraseña de ${u.usuario} cambiada`);
};

const alTeclear = (ev) => {
  if (ev.key === 'Escape' && (U.editando || U.borrando || U.quitando)) { U.editando = ''; U.borrando = ''; U.quitando = ''; pintarLista(); }
};

/** Pinta la sección (o la oculta en A y para quien no es admin) y relee la lista. */
export const pintarUsuarios = () => {
  const c = caja(); if (!c) return;
  const ver = esB() && esAdmin();
  c.hidden = !ver;
  if (!ver) return;
  if (!$('usrForm')) {
    c.innerHTML = formulario();
    c.addEventListener('click', alClic);
    c.addEventListener('submit', alEnviar);
    c.addEventListener('keydown', alTeclear);
    $('usrSinCorreo').addEventListener('change', alCambiarModo);
  }
  pintarLista();
  cargarLista();
};
