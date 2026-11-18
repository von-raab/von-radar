// Cómo hablan con la base las páginas públicas de /p/ (S53: publico.html, src/publico/): solo rpcPublica, un POST a
// PostgREST hecho con fetch. Sin supabase-js a propósito: pesaba 155 KB en gzip, el 88 % del JS de /p/lista, y estas
// páginas las abren clientes y creadores en el celular. El cliente con Auth de crear-clave vive aparte
// (datos/cliente-auth-publico.js) y eslint.config.js impide que supabase-js vuelva acá.
//
// Sin sesión: solo la publishable key, que habla como `anon`. anon no lee ninguna tabla; solo ejecuta las RPC
// públicas (security definer), que validan el token.
import { codigoError } from '../calculo/enlaces.js';

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL || '';
const CLAVE_PUBLICA = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

/** Cuánto se espera a la base antes de dar el pedido por perdido (con la base colgada no hay otra salida). */
export const TOPE_RPC_MS = 15_000;

const fallo = codigo => Object.assign(new Error('la base no respondió'), { codigo });

/**
 * Llama a una RPC pública y devuelve sus datos; lanza si falla (red, base o tope de tiempo), sin el mensaje
 * técnico. Si la RPC lanzó uno de sus códigos (S77: 'demasiadas_respuestas', 'lista_no_disponible'…), el error lo
 * trae en `codigo`; si no, `codigo` es null. Sin reintentos: las RPC de escritura (responder_lista,
 * confirmar_lista, enviar_formulario) no son idempotentes.
 * @param {string} nombre @param {Record<string, unknown>} [args]
 */
export const rpcPublica = async (nombre, args) => {
  if (!URL_SUPABASE || !CLAVE_PUBLICA) throw new Error('sin configuración');
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TOPE_RPC_MS);
  let ok, texto;
  try {
    const res = await fetch(`${URL_SUPABASE}/rest/v1/rpc/${nombre}`, {
      method: 'POST',
      headers: {
        apikey: CLAVE_PUBLICA,
        Authorization: `Bearer ${CLAVE_PUBLICA}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(args ?? {}),
      signal: control.signal,
    });
    ok = res.ok;
    texto = await res.text();
  } catch {
    throw fallo(null); // red caída o tope de tiempo
  } finally {
    clearTimeout(temporizador);
  }
  let cuerpo = null, legible = true;
  if (texto) {
    try { cuerpo = JSON.parse(texto); } catch { legible = false; }
  }
  if (!ok) throw fallo(codigoError(cuerpo));
  if (!legible) throw fallo(null); // un 200 que no es JSON (un proxy, un portal cautivo) no son datos
  return cuerpo;
};
