// Leer todas las filas de una consulta de a 1.000 (el tope de la Data API): Eficiencia, Auditoría, los errores y los
// pasos de las campañas. La carga inicial tiene su propia paginación, en paralelo (datos/cargar.js).

export const POR_PAGINA = 1000;

/**
 * Trae todas las páginas de una consulta. `armar(desde, hasta)` devuelve la consulta ya ordenada y acotada; lo que
 * lance se propaga tal cual.
 * @template T
 * @param {(desde: number, hasta: number) => PromiseLike<{data: T[] | null, error: any}>} armar
 * @param {string} mensaje el del error si la base falla
 * @returns {Promise<T[]>}
 */
export const paginar = async (armar, mensaje) => {
  const filas = [];
  for (let i = 0; ; i += POR_PAGINA) {
    const { data, error } = await armar(i, i + POR_PAGINA - 1);
    if (error) throw new Error(mensaje);
    filas.push(...(data || []));
    if (!data || data.length < POR_PAGINA) return filas;
  }
};
