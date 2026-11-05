// @ts-check
// El enchufe para traer las métricas de las publicaciones desde un proveedor (S56). Hoy solo existe el proveedor
// "manual": no llama a nada externo, y las cifras las escribe el equipo o las importa de un CSV. Un proveedor
// automático (ver docs/captura-automatica.md) se agrega acá como otro objeto con la misma forma; su clave nunca va en
// el frontend: el proveedor del navegador llamaría a una Edge Function de Supabase, que guarda el secreto.
import { manual } from './manual.js';

/**
 * @typedef {{impresiones?: number | null, alcance?: number | null, likes?: number | null,
 *   comentarios?: number | null, compartidos?: number | null, fecha?: string | null}} Metricas
 */
/**
 * @typedef {{
 *   nombre: string,
 *   disponible: () => boolean,
 *   traerMetricas: (links: string[]) => Promise<{link: string, metricas: Metricas | null}[]>,
 * }} Fuente
 */

/** Los proveedores que hay, por nombre. @type {Record<string, Fuente>} */
export const PROVEEDORES = Object.freeze({ manual });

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
