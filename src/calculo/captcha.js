// S71 · El CAPTCHA del login (Cloudflare Turnstile, decisión P3 del PRD v4), sin DOM. Es un freno de volumen contra
// intentos masivos, no un cambio de la política de claves. Queda apagado mientras el build no traiga
// VITE_TURNSTILE_SITE_KEY: así la CI, el Supabase local y producción siguen igual hasta que se active en Supabase
// (docs/despliegue.md, "Activar el CAPTCHA"). El widget y la carga del script están en src/sesion/captcha.js.

/** El texto del slice para cuando el widget no carga (bloqueado, sin red, Cloudflare caído). */
export const CAPTCHA_SIN_CARGAR = 'No se pudo cargar la verificación. Recarga la página.';

/**
 * ¿El build trae la clave del sitio de Turnstile? Sin ella, todo es como antes de S71.
 * @param {string | null | undefined} sitio
 */
export const captchaActivo = sitio => Boolean(String(sitio ?? '').trim());

const POR_ESTADO = {
  cargando: 'Espera un momento: la verificación todavía está cargando.',
  error: CAPTCHA_SIN_CARGAR,
  vencido: 'La verificación venció. Márcala otra vez.',
};

/**
 * Qué falta para poder mandar el login (o el cambio de clave), en palabras, o '' si nada.
 * @param {'apagado' | 'cargando' | 'listo' | 'resuelto' | 'vencido' | 'error' | undefined} estado
 * @param {string | undefined} token el de Turnstile ('' si no hay)
 */
export const faltaCaptcha = (estado, token) => {
  if (estado === 'apagado' || token) return '';
  return POR_ESTADO[estado] || 'Completa la verificación de abajo antes de seguir.';
};

/**
 * Lo que se suma a signInWithPassword: el token en options.captchaToken, o nada (el pedido de siempre).
 * @param {string | undefined} token
 */
export const opcionesCaptcha = token => (token ? { options: { captchaToken: token } } : {});
