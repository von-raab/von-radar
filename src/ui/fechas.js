// Fechas de Chile. toISOString() a secas da la fecha UTC, y en Chile después de las 21:00 (20:00 en verano) eso ya es
// mañana; la fecha del aparato tampoco sirve: un computador con la hora de otro país (un viaje, uno en UTC) cambia de
// día a otra hora. Desde S108 (C6) "hoy" es la fecha de America/Santiago en toda la app, como partesChile y diaDeChile
// de calculo/. Lo que se guarda no cambia: fechas AAAA-MM-DD.

const FECHA_CHILE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });
/** AAAA-MM-DD + n días de calendario (en UTC, sin cambios de hora). @param {string} iso @param {number} n */
const sumarDias = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/**
 * La fecha de hoy en Chile, en ISO, cualquiera sea la zona del aparato.
 * @returns {string} AAAA-MM-DD
 */
export const hoyISO = () => FECHA_CHILE.format(new Date());
/**
 * Hoy (en Chile) + n días en ISO.
 * @param {number} n
 * @returns {string} AAAA-MM-DD
 */
export const isoMas = n => sumarDias(hoyISO(), n);
/**
 * Hoy (en Chile) + n días, como el mediodía de ese día en el reloj del aparato (lejos de los cambios de hora): se lee
 * como ese día con toLocaleDateString.
 * @param {number} n
 * @returns {Date}
 */
export const diaMas = n => new Date(isoMas(n) + 'T12:00:00');
