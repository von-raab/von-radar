// Cambiar de vista. La que sabe pintar cada vista es irA, en main.js (NAVEGACIÓN). Las vistas de
// vistas/ no importan main.js: cambian de vista con este irA, y main.js le entrega el suyo al
// arrancar con fijarIrA. En el puente de pruebas, irA es el de main.js.
let destino = null;

/** @param {(vista: string, quien?: object) => Promise<void>} f */
export const fijarIrA = f => { destino = f; };

/**
 * Va a la vista `v` (home, busca, aud…); `quien` es la persona que se abre en Audiencia.
 * @param {string} v
 * @param {object} [quien]
 */
export const irA = (v, quien) => destino(v, quien);
