// S76: el cierre de sesión por inactividad. Lo puro: cuántas horas valen (config_equipo.inactividad_horas, entre 1 y
// 72) y si una sesión ya pasó ese tope sin clics ni teclas. El reloj y la marca de la última actividad llegan por
// parámetro (src/sesion/inactividad.js las lee del navegador).

/** Horas sin uso antes de cerrar la sesión, si nadie eligió otra cosa. */
export const HORAS_INACTIVIDAD = 12;
export const HORAS_MIN = 1;
export const HORAS_MAX = 72;

/** Lo que se muestra en la pantalla de entrar después del cierre. */
export const AVISO_INACTIVIDAD = 'Cerramos tu sesión por inactividad. Vuelve a entrar para seguir.';

/**
 * @param {unknown} valor
 * @returns {number} horas enteras entre 1 y 72 (12 si no es un número)
 */
export const horasInactividad = (valor) => {
  const n = Number(valor);
  if (valor === null || valor === undefined || valor === '' || !Number.isFinite(n)) return HORAS_INACTIVIDAD;
  return Math.min(HORAS_MAX, Math.max(HORAS_MIN, Math.round(n)));
};

/**
 * ¿Pasaron más de `horas` desde la última actividad? Sin marca (primera vez en el aparato) o con una marca del futuro
 * (reloj cambiado), no.
 * @param {number | null} ultima ms
 * @param {number} ahora ms
 * @param {unknown} horas
 * @returns {boolean}
 */
export const vencioInactividad = (ultima, ahora, horas) => {
  if (ultima === null || !Number.isFinite(ultima) || ultima > ahora) return false;
  return ahora - ultima > horasInactividad(horas) * 3600 * 1000;
};

/**
 * Lo que escribe un admin en Ajustes → Seguridad: horas enteras entre 1 y 72. Lo que no sirve se dice, no se sanea.
 * @param {string} texto
 * @returns {{ok: true, horas: number} | {ok: false, mensaje: string}}
 */
export const validarHoras = (texto) => {
  const t = String(texto ?? '').trim();
  if (/^\d+[.,]\d+$/.test(t)) return { ok: false, mensaje: 'Escribe horas enteras, sin decimales.' };
  if (!/^\d+$/.test(t)) return { ok: false, mensaje: `Escribe cuántas horas: entre ${HORAS_MIN} y ${HORAS_MAX}.` };
  const n = Number(t);
  if (n < HORAS_MIN || n > HORAS_MAX) return { ok: false, mensaje: `Tiene que ser entre ${HORAS_MIN} y ${HORAS_MAX} horas.` };
  return { ok: true, horas: n };
};
