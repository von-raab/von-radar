// Fechas de Chile para la UI: la fachada de calculo/fechas.js (PT-1, S116), con "ahora" puesto. toISOString() a secas
// da la fecha UTC, y en Chile después de las 21:00 (20:00 en verano) eso ya es mañana; la fecha del aparato tampoco
// sirve: un computador con la hora de otro país (un viaje, uno en UTC) cambia de día a otra hora. Desde S108 (C6) "hoy"
// es la fecha de America/Santiago en toda la app. Lo que se guarda no cambia: fechas AAAA-MM-DD.
import { hoyChile, sumarDias } from '../calculo/fechas.js';

/**
 * La fecha de hoy en Chile, en ISO, cualquiera sea la zona del aparato.
 * @returns {string} AAAA-MM-DD
 */
export const hoyISO = () => hoyChile();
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
