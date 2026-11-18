// El cliente anónimo CON Auth de la página pública de crear la clave (crear-clave.html: verifyOtp, mfa y
// updateUser; datos/crear-clave.js). Es, con datos/cliente.js, el único archivo del frontend que importa
// supabase-js (eslint.config.js). Las páginas de /p/ (lista, reporte, formulario) no lo usan: hablan con la base
// por datos/cliente-publico.js, con fetch, para no bajar supabase-js entero.
//
// Aparte del del Radar a propósito: quien abre el enlace no tiene sesión y no debe tomar la del equipo si alguien
// del equipo lo abre en su navegador. Sin guardar sesión, sin refrescarla, sin leerla de la URL y con otra clave
// de almacenamiento: solo la publishable key, que habla como `anon`.
import { createClient } from '@supabase/supabase-js';

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL || '';
const CLAVE_PUBLICA = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

/** El cliente anónimo, o null si el build no trae la configuración. */
export const supabasePublico = URL_SUPABASE && CLAVE_PUBLICA
  ? createClient(URL_SUPABASE, CLAVE_PUBLICA, {
    auth: {
      storageKey: 'radar-publico',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
  : null;
