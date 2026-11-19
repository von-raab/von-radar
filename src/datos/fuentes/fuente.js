// @ts-check
// El enchufe para traer las métricas de las publicaciones desde un proveedor (S56). El "manual" no llama a nada externo:
// las cifras las escribe el equipo o las importa de un CSV. S99 suma "apify" (docs/captura-automatica.md): su clave
// nunca va en el frontend; el proveedor del navegador le pide la corrida a la Edge Function `captura`, que guarda el
// secreto, y solo está disponible con la captura configurada y encendida. Si no, se usa el manual.
import { manual } from './manual.js';
import { apify } from './apify.js';

/**
 * @typedef {{impresiones?: number | null, alcance?: number | null, likes?: number | null,
 *   comentarios?: number | null, compartidos?: number | null, fecha?: string | null}} Metricas
 */
/**
 * @typedef {{
 *   nombre: string,
 *   disponible: () => boolean,
 *   traerMetricas: (links: string[], o?: {campanaId?: string}) => Promise<{link: string, metricas: Metricas | null}[]>,
 * }} Fuente
 */

/** Los proveedores que hay, por nombre. @type {Record<string, Fuente>} */
export const PROVEEDORES = Object.freeze({ manual, apify });

/**
 * ¿Cumple la interfaz de una fuente? @param {unknown} f @returns {f is Fuente}
 */
export const esFuente = f => !!f && typeof f === 'object'
  && typeof (/** @type {any} */ (f).nombre) === 'string'
  && typeof (/** @type {any} */ (f).disponible) === 'function'
  && typeof (/** @type {any} */ (f).traerMetricas) === 'function';

/**
 * La fuente a usar: la pedida si existe y está disponible; si no, la manual.
 * @param {string} [nombre]
 * @returns {Fuente}
 */
export const fuenteActiva = (nombre = 'manual') => {
  const f = Object.prototype.hasOwnProperty.call(PROVEEDORES, nombre) ? PROVEEDORES[nombre] : null;
  return f && f.disponible() ? f : manual;
};
