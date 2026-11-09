// S22 · Las cabeceras de vercel.json, para reproducirlas fuera de Vercel: `npm run preview` (vite.config.js) y el
// E2E de la CSP (pruebas/s22-csp.spec.mjs). vercel.json es la única fuente: acá solo se lee.
//
// S70: la CSP va en modo enforce en todo host salvo los de preview del equipo (`PREVIEWS`): producción y cualquier
// dominio propio la reciben igual, sin tocar vercel.json. Los previews y la URL propia de cada despliegue (todo lo
// que protege Vercel) la reciben en Report-Only: así la barra de Vercel de los previews sigue funcionando y lo que la
// CSP bloquearía queda a la vista en la consola. Ver docs/despliegue.md.
//
// S71: la CSP de vercel.json deja cargar Cloudflare Turnstile (el CAPTCHA del login: su script en `script-src` y su
// iframe en `frame-src`, lo que pide la doc de Cloudflare; `connect-src` no hace falta fuera del modo pre-clearance).
// vercel.json no puede depender de una variable de build, así que en Vercel ese permiso está siempre. `vite preview`
// (y los E2E) lo sacan cuando el build se armó sin VITE_TURNSTILE_SITE_KEY (`cspConCaptcha`): sin la clave, la CSP
// del build no nombra a Cloudflare.
import { readFileSync } from 'node:fs';

/** El dominio de producción en Vercel (un dominio propio recibe lo mismo). */
export const PRODUCCION = 'von-radar.vercel.app';
/** Los hosts de preview del equipo `vonraab` de Vercel (la condición `has` de vercel.json): los únicos en Report-Only. */
export const PREVIEWS = 'von-radar-.*-vonraab\\.vercel\\.app';
/** El Supabase del proyecto real, el que nombra la CSP de vercel.json. */
export const SUPABASE = 'https://fxnohhtyhchxvjhpedzd.supabase.co';

/** El origen de Cloudflare Turnstile (S71): de ahí vienen su script y su iframe. */
export const TURNSTILE = 'https://challenges.cloudflare.com';

/** @returns {any} vercel.json, tal cual */
export const leerVercel = () => JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

/** ¿La condición `has`/`missing` de Vercel calza con este host? Vercel compara el host entero (como regex). */
const calza = (cond, host) => {
  if (cond.type !== 'host') throw new Error(`cabecerasPara solo entiende condiciones de host, no "${cond.type}"`);
  return new RegExp(`^(?:${cond.value})$`).test(host);
};

/** Todas las rutas: la regla que vale para cualquier pedido. */
const TODAS = '/(.*)';

/**
 * El `source` de una regla como regex de la ruta entera. Solo entiende texto literal y grupos `(.*)` (S70: `/`,
 * `/assets/(.*)`, `/p/(.*)`…); con `:param`, comodines u otros grupos falla, para que nadie crea que se reproduce.
 * @param {string} source
 */
const rutaDe = (source) => {
  const partes = String(source).split('(.*)');
  if (!source.startsWith('/') || partes.some(p => /[():*+?{}[\]\\|^$]/.test(p))) {
    throw new Error(`cabecerasPara solo entiende source con texto y (.*), no "${source}"`);
  }
  return new RegExp(`^${partes.map(p => p.replace(/[.]/g, '\\.')).join('(.*)')}$`);
};

/**
 * Las cabeceras que Vercel le manda a `host` según los `headers` de vercel.json. Con `ruta`, las de las reglas cuyo
 * `source` calza con ella; sin `ruta`, solo las de `/(.*)`, las que valen en cualquier ruta (lo que sirve `vite
 * preview`). Solo entiende condiciones de host: si aparece otra cosa falla.
 * @param {{headers: any[]}} config @param {string} host @param {string} [ruta]
 * @returns {Record<string, string>}
 */
export const cabecerasPara = (config, host, ruta) => {
  const fuera = {};
  for (const regla of config.headers) {
    const calzaRuta = ruta === undefined ? regla.source === TODAS : rutaDe(regla.source).test(ruta);
    if (!calzaRuta) continue;
    const tiene = (regla.has || []).every(c => calza(c, host));
    const falta = (regla.missing || []).every(c => !calza(c, host));
    if (!tiene || !falta) continue;
    for (const { key, value } of regla.headers) {
      if (key in fuera) throw new Error(`dos reglas de vercel.json le mandan ${key} a ${host}`);
      fuera[key] = value;
    }
  }
  return fuera;
};

/**
 * La CSP con el Supabase del proyecto real cambiado por otro (el local de los E2E): el https por el origen de
 * `url` y el wss por su par (ws para http, wss para https). Sin `url`, o con la del proyecto real, queda igual.
 * @param {string} csp @param {string | undefined} url
 */
export const cspConSupabase = (csp, url) => {
  if (!url) return csp;
  const origen = new URL(url).origin;
  return csp.replaceAll(SUPABASE, origen)
    .replaceAll(SUPABASE.replace(/^https/, 'wss'), origen.replace(/^http/, 'ws'));
};

/**
 * S71 · La CSP según el build: con la clave del sitio de Turnstile queda igual; sin ella se saca Cloudflare (y la
 * directiva que quede vacía), y queda la CSP de antes del CAPTCHA.
 * @param {string} csp @param {string | undefined} sitioTurnstile
 */
export const cspConCaptcha = (csp, sitioTurnstile) => {
  if (String(sitioTurnstile || '').trim()) return csp;
  return String(csp).split(';').map(d => d.trim()).filter(Boolean)
    .map(d => d.split(/\s+/).filter(f => f !== TURNSTILE))
    .filter(partes => partes.length > 1)
    .map(partes => partes.join(' ')).join('; ');
};

/**
 * Las cabeceras de `vite preview`: las de producción, con la CSP apuntando al Supabase con que se armó el build y,
 * desde S71, con Cloudflare solo si el build trae la clave del sitio de Turnstile.
 * @param {{headers: any[]}} config @param {string | undefined} urlSupabase @param {string} [sitioTurnstile]
 */
export const cabecerasDePreview = (config, urlSupabase, sitioTurnstile) => {
  const c = cabecerasPara(config, PRODUCCION);
  return { ...c, 'Content-Security-Policy':
    cspConCaptcha(cspConSupabase(c['Content-Security-Policy'], urlSupabase), sitioTurnstile) };
};

/**
 * Una CSP como objeto: directiva → fuentes.
 * @param {string} csp @returns {Record<string, string[]>}
 */
export const directivas = csp => Object.fromEntries(String(csp).split(';').map(d => d.trim()).filter(Boolean)
  .map(d => { const [nombre, ...fuentes] = d.split(/\s+/); return [nombre, fuentes]; }));
