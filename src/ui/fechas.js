// Fechas locales. toISOString() a secas da la fecha UTC, y en Chile después de las 21:00 (20:00
// en verano) eso ya es mañana: acá todo se calcula en la fecha local.

/**
 * Fecha local de hoy en ISO (sin el salto de día que da toISOString() en UTC después de las 21:00).
 * @returns {string} AAAA-MM-DD
 */
export const hoyISO = () => { const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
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
// hoy + n días en ISO, siempre en fecha local: toISOString() a secas da la fecha UTC y
// adelanta o atrasa el día según la zona horaria.
/**
 * @param {number} n
 * @returns {string} AAAA-MM-DD
 */
export const isoMas = n => { const d = diaMas(n);
  return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
