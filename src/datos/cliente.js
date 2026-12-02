// El cliente de Supabase del Radar (S18). Es el ÚNICO archivo del frontend que importa supabase-js:
// ESLint lo exige (eslint.config.js). El resto de datos/ (sesion.js, cargar.js) usa `supabase` de acá.
//
// Solo usa la URL del proyecto y la publishable key (sb_publishable_…), que son públicas por diseño: lo
// que protege los datos es la RLS de cada tabla. La clave secreta nunca va al navegador (la usa solo el
// importador, en la máquina de quien lo corre).
//
// Las dos variables se leen al armar (Vite reemplaza import.meta.env): en Vercel van en Settings →
// Environment Variables; en local, en `.env` (ver .env.example y docs/supabase.md). Si faltan, el
// build igual se arma y la app avisa que falta configurarla, sin pedir nada a la red.
//
// S82: también decide DÓNDE queda la sesión en el navegador, según la casilla "Mantener mi sesión iniciada en este
// equipo" de la pantalla de acceso (marcada por defecto): marcada, en localStorage, como siempre; sin marcar, en
// sessionStorage, que se va al cerrar la pestaña. supabase-js recibe un `storage` propio (crearAlmacenSesion, de
// calculo/sesion.js) que delega en uno o en otro; la preferencia se lee acá, antes de crear el cliente, y
// arranque.js la cambia con elegirMantener justo antes de entrar. Por eso este archivo toca localStorage y
// sessionStorage (con las marcas del aparato de esa misma casilla), siempre con try/catch: arranque.js no importa ui/.
import { createClient } from '@supabase/supabase-js';
import {
  crearAlmacenSesion, mantenerDe, textoMantener, CLAVE_MANTENER, CLAVE_DESDE, CLAVE_AVISO_VENCIDA,
} from '../calculo/sesion.js';
import { MSJ_SESION_SIN_RENOVAR } from '../calculo/red.js';
/** @import { ClienteBase } from './tipos-de-la-base.js' */

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL || '';
const CLAVE_PUBLICA = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

/** Si el build trae la URL y la publishable key. Sin ellas no hay login posible. */
export const configurado = Boolean(URL_SUPABASE && CLAVE_PUBLICA);

// Dónde guarda supabase-js la sesión en el navegador. Con un nombre fijo (y no el que arma con el
// dominio del proyecto) los E2E saben dónde dejar la sesión de prueba (pruebas/sesiones.mjs).
export const CLAVE_SESION = 'radar-sesion';

/* ---------- S82: dónde queda la sesión ---------- */
const local = () => localStorage;
const pestana = () => sessionStorage;
const leerLocal = (k) => { try { return local().getItem(k); } catch { return null; } };
const escribirLocal = (k, v) => { try { local().setItem(k, v); } catch { /* sin almacenamiento */ } };
const quitarLocal = (k) => { try { local().removeItem(k); } catch { /* sin almacenamiento */ } };

/** El `storage` de la sesión para supabase-js: localStorage manteniendo, sessionStorage sin mantener. */
export const almacenSesion = crearAlmacenSesion({ local, pestana, mantener: mantenerDe(leerLocal(CLAVE_MANTENER)) });

/**
 * Borra la sesión de este navegador sin pasar por Auth, de los dos almacenamientos (S82) y con lo que supabase-js
 * guarda al lado. Para "Salir" cuando no se puede avisar a Auth (datos/sesion.js, salir).
 */
export const olvidarSesion = () => ['', '-user', '-code-verifier'].forEach(s => almacenSesion.removeItem(CLAVE_SESION + s));

/** ¿En este aparato se mantiene la sesión iniciada? (lo último elegido en la casilla; por defecto, sí) */
export const mantenerSesion = () => almacenSesion.mantener();

/** Antes de entrar con la clave: recuerda la casilla en el aparato y decide dónde queda la sesión nueva. @param {boolean} mantener */
export const elegirMantener = (mantener) => {
  almacenSesion.elegir(mantener);
  escribirLocal(CLAVE_MANTENER, textoMantener(mantener));
};

/** Desde cuándo corre la sesión mantenida de este aparato (ms), o null. */
export const inicioGuardado = () => { const n = Number(leerLocal(CLAVE_DESDE)); return n > 0 ? n : null; };
/** @param {number} ms */
export const anotarInicio = (ms) => escribirLocal(CLAVE_DESDE, String(ms));
export const olvidarInicio = () => quitarLocal(CLAVE_DESDE);

/**
 * Antes de recargar tras cerrar una sesión que pasó sus días ('cerrada': la cerró la base, S118): la pantalla de
 * entrar lo dice una vez. @param {number | 'cerrada'} dias
 */
export const anotarSesionVencida = (dias) => escribirLocal(CLAVE_AVISO_VENCIDA, String(dias));
/** Los días con que venció la sesión, 'cerrada', o null. Lo dice una sola vez. @returns {number | 'cerrada' | null} */
export const tomarAvisoVencida = () => {
  const v = leerLocal(CLAVE_AVISO_VENCIDA);
  const n = Number(v);
  if (v !== 'cerrada' && !(n > 0)) return null;
  quitarLocal(CLAVE_AVISO_VENCIDA);
  return v === 'cerrada' ? v : n;
};

// La actividad (S20, datos/actividad.js) y los errores (S48, datos/errores.js) se mandan también al ocultar la
// pestaña o cerrarla: con `keepalive` el navegador termina el envío aunque la página se vaya. Solo para esas tablas:
// keepalive admite cuerpos chicos (64 KB).
const CON_KEEPALIVE = /\/rest\/v1\/(actividad|errores_cliente)(\?|$)/;

/* ---------- Topes de tiempo (auditoría de fiabilidad, 2026-11-18) ----------
   supabase-js no pone ningún tope: un pedido que la red deja sin respuesta (wifi a medias, un notebook que se
   suspende) quedaba colgado para siempre. Un PATCH así dejaba la barra en "Guardando…" y trababa los guardados que
   venían detrás (la fila de Scouting, guardadosPendientes(), los cambios en vivo). Ahora cada pedido de la Data API,
   Storage y la Edge Function se corta a los N ms con un AbortController propio, abortado sin motivo: el error sale como
   AbortError, que postgrest-js no reintenta (un TimeoutError sí, hasta 3 veces) y que traducir() de trabajo.js ya toma
   como 'red' ("Sin conexión: no se guardó…"). Si el pedido trae su propia señal (la carga de 15 s de cargar.js), al
   abortarse aborta la nuestra: sin AbortSignal.any, que Safari trae recién desde la 17.4.
   - 20 s: las lecturas y los cambios chicos de la Data API (GET, HEAD, PATCH y los POST chicos a /rpc).
   - 60 s: Storage, la Edge Function y las escrituras de la Data API que pueden haber entrado aunque se corten (POST a
     una tabla, DELETE, un POST de más de ~50 KB como las altas o "Importar mis datos"): más margen antes de decir que
     no se guardó.
   - Sin tope: Auth (auth-js ya reintenta solo y un corte no borra la sesión) y la actividad y los errores (keepalive).
   Ningún pedido sano se acerca a 20 s. Ojo en los E2E con page.clock: el temporizador es un setTimeout de la página,
   así que adelantar el reloj más de 20 s con un pedido en vuelo lo corta. */
export const TOPE_CORTO_MS = 20_000;
export const TOPE_LARGO_MS = 60_000;
const CUERPO_GRANDE = 50_000;

const largoDe = cuerpo => (typeof cuerpo === 'string' ? cuerpo.length : Number(cuerpo?.size ?? cuerpo?.byteLength ?? 0));

/**
 * Cuánto puede tardar un pedido antes de cortarlo (ms), o null si va sin tope.
 * @param {string} url @param {{method?: string, body?: any}} [opciones]
 * @returns {number | null}
 */
const topeDe = (url, opciones = {}) => {
  if (CON_KEEPALIVE.test(url)) return null;
  if (/\/(storage|functions)\/v1\//.test(url)) return TOPE_LARGO_MS;
  if (!/\/rest\/v1\//.test(url)) return null;   // Auth y lo demás
  const metodo = String(opciones.method || 'GET').toUpperCase();
  if (['GET', 'HEAD', 'PATCH'].includes(metodo)) return TOPE_CORTO_MS;
  if (metodo === 'POST' && /\/rest\/v1\/rpc\//.test(url) && largoDe(opciones.body) <= CUERPO_GRANDE) return TOPE_CORTO_MS;
  return TOPE_LARGO_MS;
};

/* ---------- S106 (R8): nada sale como anónimo habiendo sesión guardada ----------
   Si la renovación del token falla con un error reintentable (Auth con 5xx, la red que vuelve a medias) y el token ya
   venció, supabase-js manda el pedido con la clave publicable en Authorization: como anónimo. La base lo rechazaba como
   permiso, que la barra de guardado da por definitivo (sin Reintentar ni aviso al cerrar la pestaña), y el cambio se
   perdía. Ahora un pedido así a la Data API o a Storage no sale: se rechaza como falta de red (calculo/red.js), que se
   puede reintentar y avisa al cerrar. La actividad y los errores (keepalive) no pasan por acá. */
const autorizacionDe = (entrada, opciones) => {
  const deOpciones = new Headers(opciones.headers || undefined).get('Authorization');
  if (deOpciones) return deOpciones;
  return typeof Request !== 'undefined' && entrada instanceof Request ? entrada.headers.get('Authorization') : null;
};
const comoAnonimoConSesion = (url, entrada, opciones) =>
  /\/(rest|storage)\/v1\//.test(url) && autorizacionDe(entrada, opciones) === `Bearer ${CLAVE_PUBLICA}`
  && almacenSesion.getItem(CLAVE_SESION) !== null;

/* ---------- S106 (R10): el tope cubre también el cuerpo ----------
   fetch se resuelve con las cabeceras y el cuerpo se lee después: antes el reloj se limpiaba ahí y un cuerpo que se
   quedaba a medias (una conexión medio abierta en la relectura grande tras reconectar los cambios en vivo) esperaba
   para siempre. Ahora la respuesta lleva el cuerpo por un TransformStream que suelta el reloj al terminar; si el reloj
   salta antes, aborta la señal propia y la lectura del cuerpo falla con un AbortError. */
const SIN_CUERPO = new Set([101, 204, 205, 304]);
const soltarAlTerminar = (respuesta, soltar) => {
  if (!respuesta.body || SIN_CUERPO.has(respuesta.status) || typeof TransformStream === 'undefined') {
    soltar();
    return respuesta;
  }
  const cuerpo = respuesta.body.pipeThrough(new TransformStream({ flush: soltar }));
  return new Response(cuerpo, { status: respuesta.status, statusText: respuesta.statusText, headers: respuesta.headers });
};

/** El fetch de supabase-js: keepalive para la actividad y los errores, y el tope de tiempo de cada pedido. */
const conTopeYKeepalive = (entrada, opciones = {}) => {
  const url = String(typeof Request !== 'undefined' && entrada instanceof Request ? entrada.url : entrada);
  if (CON_KEEPALIVE.test(url)) return fetch(entrada, { ...opciones, keepalive: true });
  if (comoAnonimoConSesion(url, entrada, opciones))
    return Promise.reject(Object.assign(new Error(MSJ_SESION_SIN_RENOVAR), { name: 'SesionSinRenovar' }));
  const ms = topeDe(url, opciones);
  if (!ms) return fetch(entrada, opciones);
  const control = new AbortController();
  const cortar = () => control.abort();
  const externa = opciones.signal;
  if (externa?.aborted) control.abort();
  else externa?.addEventListener('abort', cortar, { once: true });
  const reloj = setTimeout(cortar, ms);
  const soltar = () => clearTimeout(reloj);
  control.signal.addEventListener('abort', soltar, { once: true });
  // La señal de quien llama sigue enganchada después de las cabeceras: fetch se resuelve con ellas y el cuerpo se lee
  // después con la señal propia. Si se soltara acá, la carga de 15 s de cargar.js no cortaría un cuerpo que quedó a
  // medias (revisión integral de mejoras). El listener es `once` y se va con la señal.
  return Promise.resolve()
    .then(() => fetch(entrada, { ...opciones, signal: control.signal }))
    .then(respuesta => soltarAlTerminar(respuesta, soltar), e => { soltar(); throw e; });
};

/* ---------- S106 (R1): la sonda de la base ----------
   Ante una carga o un acceso que tardó (o sin red) con el aparato en línea, el arranque pregunta acá si la base
   responde: /auth/v1/health con un tope de 5 s. Si no llega, o contesta 540 (proyecto en pausa) u otro 5xx, la base no
   responde y el arranque dice que puede estar en pausa (calculo/carga.js, trasSonda). */
export const TOPE_SONDA_MS = 5_000;
/** @returns {Promise<'responde' | 'sin-respuesta'>} */
export const sondearBase = async () => {
  if (!configurado) return 'responde';
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), TOPE_SONDA_MS);
  try {
    const r = await fetch(`${URL_SUPABASE}/auth/v1/health`,
      { headers: { apikey: CLAVE_PUBLICA }, signal: control.signal, cache: 'no-store' });
    return r.status >= 500 ? 'sin-respuesta' : 'responde';
  } catch {
    return 'sin-respuesta';
  } finally { clearTimeout(reloj); }
};

/**
 * S76: un cliente aparte, sin persistencia ni renovación, para verificar la clave actual en "Cambiar mi contraseña"
 * (datos/sesion.js, cambiarMiClave). Si esa verificación (un signInWithPassword) se hiciera en `supabase`, supabase-js
 * guardaría la sesión nueva (aal1, solo la clave) en lugar de la que está en uso, y a quien tiene código Auth le
 * rechazaría el cambio (insufficient_aal) y la pestaña perdería lo de admin hasta volver a entrar. Otra storageKey:
 * no comparte el candado ni el canal entre pestañas con la sesión del Radar. Null sin configuración (para el typecheck,
 * sin null, como `supabase`: solo se usa con la sesión iniciada).
 * @returns {ClienteBase}
 */
export const clienteDesechable = () => /** @type {ClienteBase} */ (configurado
  ? createClient(URL_SUPABASE, CLAVE_PUBLICA, {
    auth: { storageKey: `${CLAVE_SESION}-verificacion`, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  : null);

/**
 * El cliente, o null si el build no trae la configuración. Para el typecheck es un ClienteBase (la forma de la base,
 * datos/tipos-de-la-base.js) sin null: sin configuración arranque.js se queda en la pantalla que lo dice y la app no
 * se monta, y lo poco que puede correr antes lo mira igual (`if (!supabase)`).
 */
export const supabase = /** @type {ClienteBase} */ (configurado
  ? createClient(URL_SUPABASE, CLAVE_PUBLICA, {
    global: { fetch: conTopeYKeepalive },
    auth: {
      storageKey: CLAVE_SESION,
      storage: almacenSesion,    // S82: localStorage manteniendo la sesión; sessionStorage sin mantener
      persistSession: true,      // la sesión sobrevive a recargar; a cerrar la pestaña, solo manteniéndola
      autoRefreshToken: true,
      // S65: sin recuperación por correo, ninguna sesión llega en la URL. Apagado, un enlace con tokens en el hash
      // no inicia sesión en el Radar.
      detectSessionInUrl: false,
    },
  })
  : null);
