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
import { createClient } from '@supabase/supabase-js';

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL || '';
const CLAVE_PUBLICA = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

/** Si el build trae la URL y la publishable key. Sin ellas no hay login posible. */
export const configurado = Boolean(URL_SUPABASE && CLAVE_PUBLICA);

// Dónde guarda supabase-js la sesión en el navegador. Con un nombre fijo (y no el que arma con el
// dominio del proyecto) los E2E saben dónde dejar la sesión de prueba (pruebas/sesiones.mjs).
export const CLAVE_SESION = 'radar-sesion';

// La actividad (S20, datos/actividad.js) y los errores (S48, datos/errores.js) se mandan también al ocultar la
// pestaña o cerrarla: con `keepalive` el navegador termina el envío aunque la página se vaya. Solo para esas tablas:
// keepalive admite cuerpos chicos (64 KB).
const conKeepalive = (url, opciones) => fetch(url,
  /\/rest\/v1\/(actividad|errores_cliente)(\?|$)/.test(String(url)) ? { ...opciones, keepalive: true } : opciones);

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
    global: { fetch: conKeepalive },
    auth: {
      storageKey: CLAVE_SESION,
      persistSession: true,      // la sesión sobrevive a cerrar la pestaña, hasta "Salir"
      autoRefreshToken: true,
      // S65: sin recuperación por correo, ninguna sesión llega en la URL. Apagado, un enlace con tokens en el hash
      // no inicia sesión en el Radar.
      detectSessionInUrl: false,
    },
  })
  : null;
