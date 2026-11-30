// El paginador de Creadores (vistas/creadores/resultados.js): con miles de plantillas no se pintan todos los números
// de página, solo la primera, algunas alrededor de la actual y la última.

/**
 * Los números de página que se muestran, de menor a mayor: la primera, la última, la actual y sus vecinas; cerca de una
 * punta, también las tres siguientes hacia adentro. Nunca una página que no existe.
 * @param {number} actual la página a la vista (desde 1)
 * @param {number} paginas cuántas hay
 * @returns {number[]}
 */
export const paginasAMostrar = (actual, paginas) => {
  const nums = new Set([1, paginas, actual, actual-1, actual+1]);
  if (actual <= 3) [2,3,4].forEach(n => nums.add(n));
  if (actual >= paginas-2) [paginas-1, paginas-2, paginas-3].forEach(n => nums.add(n));
  return [...nums].filter(n => n >= 1 && n <= paginas).sort((a,b) => a-b);
};
