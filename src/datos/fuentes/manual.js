// @ts-check
// El proveedor "manual" (S56): el que se usa mientras no se elija uno automático. No trae cifras ni llama a nada:
// devuelve cada link sin métricas y el equipo las escribe en la tabla o las importa de un CSV.

/** @type {import('./fuente.js').Fuente} */
export const manual = Object.freeze({
  nombre: 'manual',
  disponible: () => true,
  traerMetricas: async links => links.map(link => ({ link, metricas: null })),
});
