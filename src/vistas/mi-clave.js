// S65: "Cambiar mi contraseña", en el menú Más (en A y en B: es de todos). Un <dialog> modal (#dClave, index.html)
// con la contraseña actual y la nueva, cada una con "Mostrar". La actual se verifica volviendo a entrar y la nueva
// sigue la política de siempre (6 o más, sin caracteres obligatorios): todo eso es cambiarMiClave (datos/sesion.js).
// La sesión en uso se conserva. Las claves no se guardan en ningún lado ni se loguean, y al cerrar se borran de los
// campos. Si alguien olvidó la suya, no hay correo: un admin se la cambia en Ajustes → Usuarios.
//
// S71: la actual se verifica con signInWithPassword, así que con el CAPTCHA encendido en Auth también pide la
// verificación de Cloudflare Turnstile: el widget (#mcCaptcha) se dibuja la primera vez que se abre el diálogo, solo
// si el build trae VITE_TURNSTILE_SITE_KEY, y se reinicia después de cada intento (el token es de un solo uso).
import { $ } from '../ui/dom.js';
import { cambiarMiClave } from '../datos/sesion.js';
import { captchaActivo, faltaCaptcha } from '../calculo/captcha.js';

const SITIO_CAPTCHA = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
// Así escrita, sin la clave Vite la vuelve falsa al armar y captcha.js no entra al build (ver arranque.js).
const pedirCaptcha = import.meta.env.VITE_TURNSTILE_SITE_KEY ? () => import('../captcha.js') : null;
/** @type {{token: () => string, estado: () => string, reiniciar: () => void} | null} */
let mcCaptcha = null;
let mcCaptchaPedido = false;
const prepararCaptcha = () => {
  if (mcCaptchaPedido || !pedirCaptcha || !captchaActivo(SITIO_CAPTCHA)) return;
  mcCaptchaPedido = true;
  pedirCaptcha().then(({ crearCaptcha }) => {
    mcCaptcha = crearCaptcha($('mcCaptcha'), (estado) => { if (estado === 'error') mcMensaje(faltaCaptcha('error', '')); });
  }, () => { mcCaptchaPedido = false; mcMensaje(faltaCaptcha('error', '')); });
};
/** Qué falta de la verificación ('' si está apagada o resuelta) y el token. */
const mcVerificacion = () => {
  if (!captchaActivo(SITIO_CAPTCHA)) return { token: '', falta: '' };
  const token = mcCaptcha?.token() || '';
  return { token, falta: faltaCaptcha(mcCaptcha?.estado() || 'cargando', token) };
};

export const MC_LISTO = 'Listo: tu contraseña cambió. La próxima vez entra con la nueva.';

/**
 * Lo que la pantalla hace con un envío, sin DOM: llama a `cambiar(actual, nueva)` y dice qué mensaje mostrar, qué
 * campo marcar ('actual', 'nueva' o '') y si limpiar los campos.
 * S71: `token` es el de Turnstile (con el CAPTCHA encendido) y `falta`, lo que le falta a la verificación: si falta
 * algo no se llama a `cambiar`.
 * @param {{actual: string, nueva: string, token?: string, falta?: string}} valores
 * @param {(actual: string, nueva: string, token?: string) => Promise<{ok: boolean, mensaje?: string, campo?: string}>} cambiar
 * @returns {Promise<{mensaje: string, tipo: 'ok' | 'error', campo: string, limpiar: boolean}>}
 */
export const enviarMiClave = async ({ actual, nueva, token = '', falta = '' }, cambiar = cambiarMiClave) => {
  if (falta) return { mensaje: falta, tipo: 'error', campo: '', limpiar: false };
  let r;
  try { r = await (token ? cambiar(actual, nueva, token) : cambiar(actual, nueva)); } catch {
    return { mensaje: 'No se pudo cambiar. Revisa tu conexión y vuelve a intentar.', tipo: 'error', campo: '', limpiar: false };
  }
  if (r.ok) return { mensaje: MC_LISTO, tipo: 'ok', campo: '', limpiar: true };
  return { mensaje: r.mensaje || 'No se pudo cambiar. Vuelve a intentar.', tipo: 'error', campo: r.campo || '', limpiar: false };
};

const MC_CAMPOS = { actual: 'mcActual', nueva: 'mcNueva' };

const mcMensaje = (texto, tipo = 'error') => {
  const m = $('mcMsg');
  m.hidden = !texto; m.textContent = texto; m.dataset.tipo = tipo;
};
const mcMarcar = (campo) => {
  Object.values(MC_CAMPOS).forEach(id => $(id).removeAttribute('aria-invalid'));
  if (MC_CAMPOS[campo]) { $(MC_CAMPOS[campo]).setAttribute('aria-invalid', 'true'); $(MC_CAMPOS[campo]).focus(); }
};
// Vacía los campos y los deja ocultos otra vez.
const mcLimpiar = () => {
  Object.values(MC_CAMPOS).forEach(id => { /** @type {HTMLInputElement} */ ($(id)).value = ''; $(id).setAttribute('type', 'password'); });
  document.querySelectorAll('#dClave [data-mc-ver]').forEach(b => { b.setAttribute('aria-pressed', 'false'); b.textContent = 'Mostrar'; });
};

/** Abre "Cambiar mi contraseña" con los campos vacíos y el foco en la actual. */
export const abrirMiClave = () => {
  const d = /** @type {HTMLDialogElement} */ ($('dClave'));
  mcLimpiar(); mcMarcar(''); mcMensaje('');
  if (!d.open) d.showModal();
  prepararCaptcha();
  $('mcActual').focus();
};

/** Engancha el formulario del diálogo. Lo llama main.js una vez. */
export const montarMiClave = () => {
  const d = /** @type {HTMLDialogElement} */ ($('dClave'));
  d.addEventListener('close', () => { mcLimpiar(); mcMensaje(''); });
  $('mcCerrar').addEventListener('click', () => d.close());
  d.querySelectorAll('[data-mc-ver]').forEach(btn => btn.addEventListener('click', () => {
    const campo = $(btn.getAttribute('aria-controls'));
    const ver = campo.getAttribute('type') === 'password';
    campo.setAttribute('type', ver ? 'text' : 'password');
    btn.setAttribute('aria-pressed', String(ver));
    btn.textContent = ver ? 'Ocultar' : 'Mostrar';
  }));
  $('mcForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = /** @type {HTMLButtonElement} */ ($('mcGuardar'));
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = 'Guardando…';
    mcMensaje('');
    try {
      const { token, falta } = mcVerificacion();
      const r = await enviarMiClave({
        actual: /** @type {HTMLInputElement} */ ($('mcActual')).value,
        nueva: /** @type {HTMLInputElement} */ ($('mcNueva')).value,
        token, falta,
      });
      if (token) mcCaptcha?.reiniciar();
      if (r.limpiar) mcLimpiar();
      mcMensaje(r.mensaje, r.tipo);
      mcMarcar(r.campo);
    } finally { btn.disabled = false; btn.textContent = 'Guardar'; }
  });
};
