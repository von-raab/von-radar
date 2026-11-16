// S76: "Código y sesiones" (hasta el 2026-11-16, "Mi cuenta", el mismo nombre que el botón del menú del equipo), en el
// menú (en A y en B: es de todos). Un <dialog> modal (#dCuenta, index.html) con:
//   - Código de verificación: si está activo, lo dice; si no, "Activar código" muestra el QR y la clave para la app
//     del teléfono y pide el primer código (datos/codigo.js). A un admin, con "Exigir código a los admins", ya se lo
//     pidió la pantalla de acceso; acá lo activa quien quiera (equipo), sin que se le exija.
//   - "Cerrar mis otras sesiones": signOut({scope: 'others'}) (datos/sesion.js). Esta sigue abierta.
//   - "Cambiar mi contraseña" abre el diálogo de S65.
// La clave del QR solo se muestra: no se guarda ni se loguea, y se borra al cerrar.
import { $ } from '../ui/dom.js';
import { cerrarOtrasSesiones } from '../datos/sesion.js';
import { estadoCodigo, empezarActivacion, confirmarCodigo } from '../datos/codigo.js';
import { abrirMiClave } from './mi-clave.js';

export const CU_OTRAS_LISTO = 'Listo: cerramos tu sesión en los otros computadores y teléfonos. En este sigues adentro.';

/**
 * Qué decir del código y si ofrecer activarlo, sin DOM.
 * @param {{factorId: string | null} | null} estado
 * @returns {{texto: string, activar: boolean}}
 */
export const textoCodigo = (estado) => {
  if (!estado) return { texto: 'No pudimos revisar tu código. Cierra esta ventana y ábrela de nuevo.', activar: false };
  if (estado.factorId) return {
    texto: 'Activado. Te lo pedimos cada vez que entras con tu contraseña. Si pierdes el teléfono, pídele a un admin que te lo quite.',
    activar: false,
  };
  return {
    texto: 'No lo tienes activado. Con él, además de tu contraseña, entras con un código de 6 números que da una app de tu teléfono.',
    activar: true,
  };
};

/**
 * @param {() => Promise<{ok: boolean, mensaje?: string}>} cerrar
 * @returns {Promise<{mensaje: string, tipo: 'ok' | 'error'}>}
 */
export const enviarCerrarOtras = async (cerrar = cerrarOtrasSesiones) => {
  try {
    const r = await cerrar();
    return r.ok ? { mensaje: CU_OTRAS_LISTO, tipo: 'ok' } : { mensaje: r.mensaje || 'No se pudieron cerrar. Vuelve a intentar.', tipo: 'error' };
  } catch {
    return { mensaje: 'No se pudieron cerrar. Revisa tu conexión y vuelve a intentar.', tipo: 'error' };
  }
};

let factorNuevo = null;
const mensaje = (texto, tipo = 'error') => {
  const m = $('cuMsg');
  m.hidden = !texto; m.textContent = texto; m.dataset.tipo = tipo;
};
const limpiarActivacion = () => {
  factorNuevo = null;
  $('cuActivarForm').hidden = true;
  /** @type {HTMLInputElement} */ ($('cuCodigoIn')).value = '';
  $('cuClave').textContent = '';
  $('cuQr').removeAttribute('src');
};
const pintarCodigo = async () => {
  $('cuCodEstado').textContent = 'Revisando…';
  $('cuActivar').hidden = true;
  const estado = await estadoCodigo().catch(() => null);
  const t = textoCodigo(estado);
  $('cuCodEstado').textContent = t.texto;
  $('cuCodEstado').dataset.activo = String(Boolean(estado?.factorId));
  $('cuActivar').hidden = !t.activar;
};

/** Abre "Código y sesiones" y revisa el estado del código. @param {string} [email] de quien entró */
export const abrirMiCuenta = (email = '') => {
  const d = /** @type {HTMLDialogElement} */ ($('dCuenta'));
  limpiarActivacion(); mensaje('');
  $('cuQuien').textContent = email ? `Entraste como ${email}.` : '';
  if (!d.open) d.showModal();
  pintarCodigo();
};

/** Engancha el diálogo. Lo llama main.js una vez. */
export const montarMiCuenta = () => {
  const d = /** @type {HTMLDialogElement} */ ($('dCuenta'));
  d.addEventListener('close', () => { limpiarActivacion(); mensaje(''); });
  $('cuCerrar').addEventListener('click', () => d.close());
  $('cuClaveBtn').addEventListener('click', () => { d.close(); abrirMiClave(); });
  $('cuActivar').addEventListener('click', async () => {
    const b = /** @type {HTMLButtonElement} */ ($('cuActivar'));
    b.disabled = true; mensaje('');
    try {
      const r = await empezarActivacion();
      if (!r.ok) return mensaje(r.mensaje);
      factorNuevo = r.factorId;
      $('cuQr').setAttribute('src', r.qr);
      $('cuClave').textContent = r.secreto;
      $('cuActivar').hidden = true;
      $('cuActivarForm').hidden = false;
      $('cuCodigoIn').focus();
    } finally { b.disabled = false; }
  });
  $('cuActivarForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = /** @type {HTMLButtonElement} */ ($('cuConfirmar'));
    if (b.disabled || !factorNuevo) return;
    b.disabled = true; mensaje('');
    try {
      const r = await confirmarCodigo(factorNuevo, /** @type {HTMLInputElement} */ ($('cuCodigoIn')).value);
      if (!r.ok) { mensaje(r.mensaje); $('cuCodigoIn').focus(); return; }
      limpiarActivacion();
      mensaje('Listo: tu código quedó activado. La próxima vez que entres te lo vamos a pedir.', 'ok');
      await pintarCodigo();
    } finally { b.disabled = false; }
  });
  $('cuOtras').addEventListener('click', async () => {
    const b = /** @type {HTMLButtonElement} */ ($('cuOtras'));
    if (b.disabled) return;
    b.disabled = true; b.textContent = 'Cerrando…'; mensaje('');
    try {
      const r = await enviarCerrarOtras();
      mensaje(r.mensaje, r.tipo);
    } finally { b.disabled = false; b.textContent = 'Cerrar mis otras sesiones'; }
  });
};
