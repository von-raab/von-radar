// S71 · El widget de Cloudflare Turnstile (el CAPTCHA del login). Lo importan con import() la pantalla de acceso
// (arranque.js) y "Cambiar mi contraseña" (vistas/mi-clave.js), y solo si el build trae VITE_TURNSTILE_SITE_KEY:
// sin la clave este archivo ni se pide, y el build no nombra a Cloudflare. Lo que decide qué falta y qué se le dice
// a la persona está en calculo/captcha.js.
//
// El script se pide una sola vez, recién cuando se muestra un formulario que lo necesita, con `render=explicit` (lo
// dibuja este archivo, no Turnstile al cargar). Si no carga (bloqueado, sin red, Cloudflare caído) o tarda más de
// 20 s, el estado queda en 'error' y el formulario dice "No se pudo cargar la verificación. Recarga la página.".
// El token es de un solo uso: después de cada intento se llama a reiniciar(). La CSP: script-src y frame-src con
// https://challenges.cloudflare.com (vercel.json, scripts/cabeceras-vercel.js).

const SITIO = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const ESPERA_MS = 20000;

let carga = null;
/** @returns {Promise<any>} window.turnstile, cuando el script cargó */
const cargarTurnstile = () => {
  if (!carga) {
    carga = new Promise((ok, falla) => {
      const w = /** @type {Window & {turnstile?: any}} */ (window);   // el script de Cloudflare lo agrega
      if (w.turnstile) return ok(w.turnstile);
      const s = document.createElement('script');
      s.src = SCRIPT;
      s.async = true;
      const tope = setTimeout(() => falla(new Error('turnstile: tardó demasiado')), ESPERA_MS);
      s.onload = () => { clearTimeout(tope); w.turnstile ? ok(w.turnstile) : falla(new Error('turnstile: sin API')); };
      s.onerror = () => { clearTimeout(tope); falla(new Error('turnstile: no cargó')); };
      document.head.append(s);
    });
    // Si falló, el próximo formulario lo vuelve a intentar.
    carga.catch(() => { carga = null; });
  }
  return carga;
};

/** @typedef {'cargando' | 'listo' | 'resuelto' | 'vencido' | 'error'} EstadoCaptcha */

/**
 * Dibuja el widget en `contenedor` (que se muestra) y avisa cada cambio de estado.
 * @param {HTMLElement} contenedor
 * @param {(estado: EstadoCaptcha) => void} [alCambiar]
 * @returns {{token: () => string, estado: () => EstadoCaptcha, reiniciar: () => void}}
 */
export const crearCaptcha = (contenedor, alCambiar = () => {}) => {
  /** @type {EstadoCaptcha} */
  let estado = 'cargando';
  let token = '', id = null, api = null;
  /** @param {EstadoCaptcha} e @param {string} [t] */
  const poner = (e, t = '') => { estado = e; token = t; alCambiar(e); };
  contenedor.hidden = false;
  cargarTurnstile().then((ts) => {
    api = ts;
    id = ts.render(contenedor, {
      sitekey: SITIO,
      language: 'es',
      theme: 'auto',
      'response-field': false,
      callback: (t) => poner('resuelto', t),
      'expired-callback': () => poner('vencido'),
      'timeout-callback': () => poner('vencido'),
      // true: el error queda manejado acá (Turnstile no lo relanza a la consola).
      'error-callback': () => { poner('error'); return true; },
    });
    if (estado === 'cargando') poner('listo');
  }, () => poner('error'));
  return {
    token: () => token,
    estado: () => estado,
    reiniciar: () => {
      if (api && id !== null) { poner('listo'); api.reset(id); }
    },
  };
};
