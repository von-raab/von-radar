// Un índice para buscar personas por texto sin rehacer todo en cada tecla (2026-11-17). El selector de creador de
// Audiencia normalizaba las 6.504 personas, filtraba y ordenaba todo con cada letra. Con el índice, el texto
// normalizado y el orden se arman una vez (quien lo usa lo rearma cuando cambian las personas) y cada tecla recorre
// el índice en orden hasta llenar el tope: da lo mismo que filtrar y después ordenar, porque el orden es estable.
// Sin DOM: la normalización (sinAc de ui/formato.js) va dentro de `texto`, que llega por parámetro.

/** @template T @typedef {{p: T, t: string}} EntradaIndice */

/**
 * Arma el índice: cada persona con su texto ya normalizado y, si se pasa `orden`, ordenadas (sort estable: los
 * empates quedan en el orden de la lista). No cambia la lista que recibe.
 * @template T
 * @param {T[]} personas @param {(p: T) => string} texto el texto donde se busca, ya normalizado
 * @param {(a: T, b: T) => number} [orden]
 * @returns {EntradaIndice<T>[]}
 */
export const armarIndice = (personas, texto, orden) => {
  const indice = personas.map(p => ({ p, t: texto(p) }));
  if (orden) indice.sort((a, b) => orden(a.p, b.p));
  return indice;
};

/**
 * Las primeras `tope` personas del índice cuyo texto contiene la consulta (ya normalizada), en el orden del índice.
 * Sin consulta, las primeras `tope`. Se detiene al llenar el tope.
 * @template T
 * @param {EntradaIndice<T>[]} indice @param {string} consulta @param {number} [tope]
 * @returns {T[]}
 */
export const buscarEnIndice = (indice, consulta, tope = Infinity) => {
  const out = [];
  if (out.length >= tope) return out;
  for (const x of indice) {
    if (consulta && !x.t.includes(consulta)) continue;
    out.push(x.p);
    if (out.length >= tope) break;
  }
  return out;
};
