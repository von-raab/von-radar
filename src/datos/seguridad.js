// S76: los dos valores de seguridad del equipo, en config_equipo: "Exigir código a los admins" (exigir_codigo_admins)
// y las horas sin uso antes de cerrar la sesión (inactividad_horas). arranque.js los lee al entrar (antes de cargar
// los datos, para saber si pedir el código), y Ajustes → Seguridad (solo admin, en B) los muestra y los guarda con
// configGuardar. Se leen aparte de la carga: si la base todavía no tiene las columnas, el Radar igual abre (exige el
// código y usa 12 horas, lo mismo que la migración deja por defecto).
import { supabase } from './cliente.js';
import { horasInactividad } from '../calculo/inactividad.js';

/**
 * @param {{exigir_codigo_admins?: boolean, inactividad_horas?: number} | null | undefined} fila
 * @returns {{exigir: boolean, horas: number}}
 */
export const seguridadDe = (fila) => ({
  exigir: fila?.exigir_codigo_admins !== false,
  horas: horasInactividad(fila?.inactividad_horas),
});

let SEGURIDAD = seguridadDe(null);

/** Lee la fila única de config_equipo. Nunca lanza: si falla, queda lo de por defecto. */
export const leerSeguridad = async () => {
  try {
    const { data, error } = await supabase.from('config_equipo')
      .select('exigir_codigo_admins, inactividad_horas').eq('id', true).maybeSingle();
    SEGURIDAD = seguridadDe(error ? null : data);
  } catch { SEGURIDAD = seguridadDe(null); }
  return SEGURIDAD;
};

/** Lo último leído o guardado. */
export const seguridadActual = () => SEGURIDAD;

/** Después de guardar en Ajustes. @param {{exigir_codigo_admins?: boolean, inactividad_horas?: number}} cambios */
export const anotarSeguridad = (cambios) => {
  SEGURIDAD = seguridadDe({ exigir_codigo_admins: SEGURIDAD.exigir, inactividad_horas: SEGURIDAD.horas, ...cambios });
  return SEGURIDAD;
};
