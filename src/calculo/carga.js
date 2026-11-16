// S75 · Qué mensaje ve la persona cuando la carga de los datos falla (lo usa datos/cargar.js). Puro: si el aparato
// tiene red llega por parámetro (navigator.onLine).

/** Supabase no contesta aunque el aparato tiene red: puede ser la base en pausa (plan gratis) o caída. */
export const MSJ_SIN_RESPUESTA = 'El Radar no está respondiendo. Si sigue así, avísale a un admin '
  + '(puede que la base esté en pausa).';

/**
 * El tipo y el mensaje de un error de carga: `tiempo` (pasaron los 15 s), `red` (el aparato no tiene conexión),
 * `sin-respuesta` (con red, la petición no llegó a la base o la base contestó 5xx) o `base` (la base contestó con un
 * error propio, por ejemplo un permiso).
 * @param {{porTiempo: boolean, enLinea: boolean, error: any}} falla
 * @returns {{tipo: 'tiempo' | 'red' | 'sin-respuesta' | 'base', mensaje: string}}
 */
export const errorDeCarga = ({ porTiempo, enLinea, error }) => {
  if (porTiempo) return { tipo: 'tiempo', mensaje: 'La base tardó más de 15 segundos en responder.' };
  if (!enLinea) return { tipo: 'red', mensaje: 'No pudimos conectar con la base. Revisa tu conexión.' };
  const sinLlegar = /fetch|network|abort/i.test(String(error?.message || error?.name || ''));
  if (sinLlegar || Number(error?.status) >= 500) return { tipo: 'sin-respuesta', mensaje: MSJ_SIN_RESPUESTA };
  return { tipo: 'base', mensaje: 'La base respondió con un error al cargar los datos.' };
};

/**
 * S81: si el error de una lectura es "esa tabla no existe" (Postgres 42P01; PostgREST PGRST205 cuando no la tiene
 * en su esquema). Una tabla opcional de la carga (`responsables`) se da entonces por vacía.
 * @param {any} error @returns {boolean}
 */
export const faltaLaTabla = error => ['42P01', 'PGRST205'].includes(String(error?.code || ''));
