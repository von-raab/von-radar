// El cliente de Supabase de las páginas públicas (S53: publico.html, src/publico/). Es, con datos/cliente.js, el
// único archivo del frontend que importa supabase-js (eslint.config.js).
//
// Aparte del del Radar a propósito: quien abre /p/<tipo>/<token> no tiene sesión y no debe tomar la del equipo si
// alguien del equipo lo abre en su navegador. Sin guardar sesión, sin refrescarla, sin leerla de la URL y con
// otra clave de almacenamiento: solo la publishable key, que habla como `anon`. anon no lee ninguna tabla; solo
// ejecuta las RPC públicas (security definer), que validan el token.
import { createClient } from '@supabase/supabase-js';
import { codigoError } from '../calculo/enlaces.js';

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

/**
 * Llama a una RPC pública y devuelve sus datos; lanza si falla (red o base), sin el mensaje técnico. Si la RPC lanzó
 * uno de sus códigos (S77: 'demasiadas_respuestas', 'lista_no_disponible'…), el error lo trae en `codigo`.
 * @param {string} nombre @param {Record<string, unknown>} args
 */
export const rpcPublica = async (nombre, args) => {
  if (!supabasePublico) throw new Error('sin configuración');
  const { data, error } = await supabasePublico.rpc(nombre, args);
  if (error) throw Object.assign(new Error('la base no respondió'), { codigo: codigoError(error) });
  return data;
};
