/* ---------- S71: el CAPTCHA (Cloudflare Turnstile), pedido recién al usarlo ---------- */
// Lo comparten el login (arranque.js) y "Cambiar mi contraseña" (vistas/mi-clave.js). Solo si el build trae
// VITE_TURNSTILE_SITE_KEY: sin la clave no se pide nada a Cloudflare. Con ella, el widget (src/sesion/captcha.js) se pide la
// primera vez que se prepara y su token viaja en signInWithPassword. Vive en sesion/ (no en ui/) para que arranque.js
// pueda importarlo.
import { captchaActivo, faltaCaptcha } from '../calculo/captcha.js';

const SITIO_CAPTCHA = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
// Con la condición escrita así (la variable tal cual), sin la clave Vite la vuelve falsa al armar y captcha.js ni
// siquiera entra al build.
const pedirCaptcha = import.meta.env.VITE_TURNSTILE_SITE_KEY ? () => import('./captcha.js') : null;

/**
 * Una verificación para un formulario: `preparar` pide y dibuja el widget (una vez), `verificacion` dice qué falta
 * ('' si está apagada o resuelta) con el token, y `reiniciar` lo deja listo para otro intento (el token es de un uso).
 * @param {() => HTMLElement} contenedor dónde se dibuja el widget (se busca al llegar captcha.js)
 * @param {(texto: string) => void} alError cómo se muestra "No se pudo cargar la verificación…"
 */
export const crearVerificacion = (contenedor, alError) => {
  /** @type {{token: () => string, estado: () => string, reiniciar: () => void} | null} */
  let captcha = null;
  let pedido = false;
  const enError = () => alError(faltaCaptcha('error', ''));
  return {
    preparar: () => {
      if (pedido || !pedirCaptcha || !captchaActivo(SITIO_CAPTCHA)) return;
      pedido = true;
      pedirCaptcha().then(({ crearCaptcha }) => {
        captcha = crearCaptcha(contenedor(), (estado) => { if (estado === 'error') enError(); });
      }, () => { pedido = false; enError(); });
    },
    verificacion: () => {
      if (!captchaActivo(SITIO_CAPTCHA)) return { token: '', falta: '' };
      const token = captcha?.token() || '';
      return { token, falta: faltaCaptcha(captcha?.estado() || 'cargando', token) };
    },
    reiniciar: () => captcha?.reiniciar(),
  };
};
