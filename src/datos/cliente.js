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

/** Antes de recargar tras cerrar una sesión que pasó sus días: la pantalla de entrar lo dice una vez. @param {number} dias */
export const anotarSesionVencida = (dias) => escribirLocal(CLAVE_AVISO_VENCIDA, String(dias));
/** Los días con que venció la sesión, o null. Lo dice una sola vez. @returns {number | null} */
export const tomarAvisoVencida = () => {
  const n = Number(leerLocal(CLAVE_AVISO_VENCIDA));
  if (!(n > 0)) return null;
  quitarLocal(CLAVE_AVISO_VENCIDA);
  return n;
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

/** El fetch de supabase-js: keepalive para la actividad y los errores, y el tope de tiempo de cada pedido. */
const conTopeYKeepalive = (entrada, opciones = {}) => {
  const url = String(typeof Request !== 'undefined' && entrada instanceof Request ? entrada.url : entrada);
  if (CON_KEEPALIVE.test(url)) return fetch(entrada, { ...opciones, keepalive: true });
  const ms = topeDe(url, opciones);
  if (!ms) return fetch(entrada, opciones);
  const control = new AbortController();
  const cortar = () => control.abort();
  const externa = opciones.signal;
  if (externa?.aborted) control.abort();
  else externa?.addEventListener('abort', cortar, { once: true });
  const reloj = setTimeout(cortar, ms);
  // La señal de quien llama sigue enganchada después de las cabeceras: fetch se resuelve con ellas y el cuerpo se lee
  // después con la señal propia. Si se soltara acá, la carga de 15 s de cargar.js no cortaría un cuerpo que quedó a
  // medias (revisión integral de mejoras). El listener es `once` y se va con la señal.
  return Promise.resolve()
    .then(() => fetch(entrada, { ...opciones, signal: control.signal }))
    .finally(() => { clearTimeout(reloj); });
};

/**
 * S76: un cliente aparte, sin persistencia ni renovación, para verificar la clave actual en "Cambiar mi contraseña"
 * (datos/sesion.js, cambiarMiClave). Si esa verificación (un signInWithPassword) se hiciera en `supabase`, supabase-js
 * guardaría la sesión nueva (aal1, solo la clave) en lugar de la que está en uso, y a quien tiene código Auth le
 * rechazaría el cambio (insufficient_aal) y la pestaña perdería lo de admin hasta volver a entrar. Otra storageKey:
 * no comparte el candado ni el canal entre pestañas con la sesión del Radar. Null sin configuración.
 * @returns {import('@supabase/supabase-js').SupabaseClient | null}
 */
export const clienteDesechable = () => configurado
  ? createClient(URL_SUPABASE, CLAVE_PUBLICA, {
    auth: { storageKey: `${CLAVE_SESION}-verificacion`, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  : null;

/** El cliente, o null si el build no trae la configuración. */
export const supabase = configurado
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
  : null;
