// Fechas locales. toISOString() a secas da la fecha UTC, y en Chile después de las 21:00 (20:00
// en verano) eso ya es mañana: acá todo se calcula en la fecha local.

/** La fecha local de `d` en ISO. @param {Date} d @returns {string} AAAA-MM-DD */
const isoLocal = d => new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10);
/**
 * Fecha local de hoy en ISO (sin el salto de día que da toISOString() en UTC después de las 21:00).
 * @returns {string} AAAA-MM-DD
 */
export const hoyISO = () => isoLocal(new Date());
/**
 * Hoy + n días, como fecha local (al mediodía, lejos de los cambios de hora).
 * @param {number} n
 * @returns {Date}
 */
export const diaMas = n => {
  const d = new Date(hoyISO() + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d;
};
/**
 * Hoy + n días en ISO, en fecha local.
 * @param {number} n
 * @returns {string} AAAA-MM-DD
 */
export const isoMas = n => isoLocal(diaMas(n));
