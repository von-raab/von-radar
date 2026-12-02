// S76: los dos valores de seguridad del equipo, en config_equipo: "Exigir código a los admins" (exigir_codigo_admins)
// y las horas sin uso antes de cerrar la sesión (inactividad_horas). arranque.js los lee al entrar (antes de cargar
// los datos, para saber si pedir el código), y Ajustes → Seguridad (solo admin) los muestra y los guarda con
// configGuardar. Se leen aparte de la carga: si la base todavía no tiene las columnas, el Radar igual abre (exige el
// código y usa 12 horas, lo mismo que la migración deja por defecto).
// S82: suma los días que dura una sesión mantenida (sesion_dias, 30 por defecto). Si la base todavía no tiene esa
// columna (el frontend llegó antes que la migración), se leen las dos de S76 y valen 30 días: la exigencia del código
// no puede cambiar por eso.
import { supabase } from './cliente.js';
import { horasInactividad } from '../calculo/inactividad.js';
import { diasSesion } from '../calculo/sesion.js';

const COLUMNAS_S76 = 'exigir_codigo_admins, inactividad_horas';
const COLUMNAS = /** @type {const} */ (`${COLUMNAS_S76}, sesion_dias`);
/** La fila única de config_equipo con esas columnas. @template {typeof COLUMNAS | typeof COLUMNAS_S76} C @param {C} columnas */
const leer = columnas => supabase.from('config_equipo').select(columnas).eq('id', true).maybeSingle();

/**
 * @param {{exigir_codigo_admins?: boolean, inactividad_horas?: number, sesion_dias?: number} | null | undefined} fila
 * @returns {{exigir: boolean, horas: number, dias: number}}
 */
export const seguridadDe = (fila) => ({
  exigir: fila?.exigir_codigo_admins !== false,
  horas: horasInactividad(fila?.inactividad_horas),
  dias: diasSesion(fila?.sesion_dias),
});

let SEGURIDAD = seguridadDe(null);

/**
 * Lee la fila única de config_equipo. Nunca lanza: si falla, queda lo de por defecto.
 * `sinFila`: la base contestó bien pero sin la fila. La fila siempre existe, así que es que no lo deja leerla
 * (private.es_miembro: sesión cerrada o más vieja que sesion_dias, S118; o un admin que todavía no pone su código).
 * Un error de red no cuenta.
 * @returns {Promise<{exigir: boolean, horas: number, dias: number, sinFila: boolean}>}
 */
export const leerSeguridad = async () => {
  let sinFila = false;
  try {
    const conDias = await leer(COLUMNAS);
    const { data, error } = conDias.error ? await leer(COLUMNAS_S76) : conDias;
    SEGURIDAD = seguridadDe(error ? null : data);
    sinFila = !error && !data;
  } catch { SEGURIDAD = seguridadDe(null); }
  return { ...SEGURIDAD, sinFila };
};

/** Lo último leído o guardado. */
export const seguridadActual = () => SEGURIDAD;

/** Después de guardar en Ajustes. @param {{exigir_codigo_admins?: boolean, inactividad_horas?: number, sesion_dias?: number}} cambios */
export const anotarSeguridad = (cambios) => {
  SEGURIDAD = seguridadDe({ exigir_codigo_admins: SEGURIDAD.exigir, inactividad_horas: SEGURIDAD.horas,
    sesion_dias: SEGURIDAD.dias, ...cambios });
  return SEGURIDAD;
};
