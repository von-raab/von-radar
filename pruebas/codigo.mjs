// S76: ayudas de los E2E del código de verificación (TOTP) y las sesiones. Corre en Node, contra el Supabase local.
//
// - El código lo calcula el test con la clave que entrega Auth al activarlo (scripts/totp.js, RFC 6238): lo mismo que
//   haría la app del teléfono. `codigoNuevo` espera a la ventana siguiente de 30 s si el código ya se usó.
// - Las cuentas son sintéticas (e2e.s76.<algo>.<azar>@vonraab.com): las crea un admin por la función y se eliminan al
//   final. Nunca se cambia la clave ni se cierran las sesiones de los usuarios del seed (las comparten todos los tests).
import { expect } from '@playwright/test';
import { codigoTotp } from '../scripts/totp.js';
import { CLAVE_SESION, supabaseLocal, sesionDe, entrarPorApi } from './sesiones.mjs';
import { bloquearRedExterna } from './radar.mjs';

export const CLAVE_PRUEBA = 'clave-s76-prueba';

/** Un código que no sea `usado` (Auth puede rechazar el mismo código dos veces en la misma ventana). */
export const codigoNuevo = async (secreto, usado = '') => {
  for (;;) {
    const c = codigoTotp(secreto);
    if (c !== usado) return c;
    await new Promise(r => setTimeout(r, 30_000 - (Date.now() % 30_000) + 500));
  }
};

/** Llama a la función admin-usuarios con un access token (el de un rol del seed o uno cualquiera). */
export const funcion = async (rolOToken, cuerpo) => {
  const { url, clave } = supabaseLocal();
  const token = rolOToken.includes('.') ? rolOToken : sesionDe(rolOToken).access_token;
  const r = await fetch(`${url}/functions/v1/admin-usuarios`, {
    method: 'POST',
    headers: { apikey: clave, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  return { status: r.status, cuerpo: await r.json().catch(() => null) };
};

/** Lee o escribe la Data API con un access token cualquiera. */
export const api = async (ruta, token, { metodo = 'GET', cuerpo } = {}) => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/rest/v1/${ruta}`, {
    method: metodo,
    headers: { apikey: clave, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const filas = await r.json().catch(() => null);
  return { status: r.status, filas: Array.isArray(filas) ? filas : null };
};

/** Pide una sesión nueva con un refresh token: el status (200 si la sesión sigue viva). */
export const refrescar = async (refreshToken) => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST', headers: { apikey: clave, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  return { status: r.status, sesion: await r.json().catch(() => null) };
};

/**
 * Activa un código por la API de Auth (como haría la app), y devuelve la clave y la sesión aal2 que deja.
 * @param {{access_token: string}} sesion
 */
export const activarPorApi = async (sesion) => {
  const { url, clave } = supabaseLocal();
  const pedir = async (ruta, cuerpo) => {
    const r = await fetch(`${url}/auth/v1/${ruta}`, {
      method: 'POST',
      headers: { apikey: clave, Authorization: `Bearer ${sesion.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`Auth respondió ${r.status} a ${ruta.split('/')[0]}`);
    return j;
  };
  const f = await pedir('factors', { factor_type: 'totp', friendly_name: 'e2e s76' });
  const ch = await pedir(`factors/${f.id}/challenge`, {});
  const codigo = await codigoNuevo(f.totp.secret);
  const s = await pedir(`factors/${f.id}/verify`, { challenge_id: ch.id, code: codigo });
  if (!s.expires_at) s.expires_at = Math.floor(Date.now() / 1000) + (s.expires_in || 3600);
  return { factorId: f.id, secreto: f.totp.secret, usado: codigo, sesion: s };
};

/** El `aal` del payload de un access token. */
export const aalDe = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).aal;

/** Cuentas sintéticas: las crea un admin (rol del seed o token aal2) y las elimina `eliminarCuentas`. */
export const crearCuentas = (prefijo) => {
  const azar = Math.random().toString(36).slice(2, 8);
  const creados = [];
  return {
    nueva: async (sufijo, { rol = 'equipo', admin = 'admin' } = {}) => {
      const usuario = `e2e.s76.${prefijo}.${sufijo}.${azar}`;
      const r = await funcion(admin, { accion: 'crear', usuario, clave: CLAVE_PRUEBA, rol });
      expect(r.status, 'crear la cuenta de prueba').toBe(201);
      creados.push(usuario);
      return { usuario, email: `${usuario}@vonraab.com`, entrar: () => entrarPorApi(`${usuario}@vonraab.com`, CLAVE_PRUEBA) };
    },
    eliminar: async (admin = 'admin') => {
      for (const usuario of creados.splice(0)) await funcion(admin, { accion: 'eliminar', usuario }).catch(() => null);
    },
  };
};

/**
 * Abre el Radar con una sesión cualquiera (no la del globalSetup). La sesión se pone una sola vez por pestaña
 * (sessionStorage): un reload no la vuelve a poner si la app la borró. `ultimaActividad`: la marca de inactividad.
 * S82: `mantener: false` la deja como quien entró sin "Mantener mi sesión iniciada" (la sesión en sessionStorage y
 * `radar_mantener_sesion = '0'`): solo así corre el cierre por inactividad. `desde`: la marca de cuándo se entró
 * (`radar_sesion_desde`), para una sesión mantenida.
 */
export const abrirConSesion = async (page, sesion, { diseno = 'b', esperarHome = true, ultimaActividad = null, mantener = true, desde = null } = {}) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  await page.addInitScript(([k, s, d, ultima, mantener, desde]) => {
    if (!sessionStorage.getItem('s76-puesta')) {
      (mantener ? localStorage : sessionStorage).setItem(k, s);
      if (!mantener) localStorage.setItem('radar_mantener_sesion', '0');
      if (ultima) localStorage.setItem('radar_ultima_actividad', String(ultima));
      if (desde) localStorage.setItem('radar_sesion_desde', String(desde));
      sessionStorage.setItem('s76-puesta', '1');
    }
    localStorage.setItem('radar_intro_modo', 'nunca');
    localStorage.setItem('radar_diseno_clasico', d === 'a' ? '1' : '0');
  }, [CLAVE_SESION, JSON.stringify(sesion), diseno, ultimaActividad, mantener, desde]);
  await page.goto('/');
  if (esperarHome) await page.waitForSelector('#hKpis .hk');
  return errores;
};

/** Entra por la pantalla de acceso con usuario y clave (sin sesión previa). S82: `mantener: false` desmarca la casilla. */
export const entrarPorPantalla = async (page, usuario, { diseno = 'b', mantener = true } = {}) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  await page.addInitScript((d) => {
    localStorage.setItem('radar_intro_modo', 'nunca');
    localStorage.setItem('radar_diseno_clasico', d === 'a' ? '1' : '0');
  }, diseno);
  await page.goto('/');
  await page.fill('#accEmail', usuario);
  await page.fill('#accClave', CLAVE_PRUEBA);
  if (!mantener) await page.uncheck('#accMantener');
  await page.click('#accEntrarBtn');
  return errores;
};

/** La sesión que supabase-js dejó en la página (S82: en localStorage manteniéndola; si no, en sessionStorage). */
export const sesionDeLaPagina = (page) => page.evaluate(
  (k) => JSON.parse(localStorage.getItem(k) || sessionStorage.getItem(k) || 'null'), CLAVE_SESION);

/** S82: en cuál de los dos almacenamientos quedó la sesión: 'local', 'pestana', 'los dos' o null. */
export const dondeQuedoLaSesion = (page) => page.evaluate((k) => {
  const l = localStorage.getItem(k) !== null, p = sessionStorage.getItem(k) !== null;
  return l && p ? 'los dos' : l ? 'local' : p ? 'pestana' : null;
}, CLAVE_SESION);
