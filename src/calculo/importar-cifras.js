// Importar cifras de las publicaciones de una campaña (CSV o Excel, S56): lo puro. La vista (vistas/publicaciones.js)
// lee el archivo, cruza las filas con las piezas (calculo/piezas.js: cruzarImportacion) y guarda; acá van las tandas,
// el texto del resultado y qué vuelve atrás "Deshacer". Ninguna fila que no se guardó queda en silencio.

/** Cuántos guardados van a la vez: con 67 filas no salen 67 PATCH juntos. */
export const TANDA = 6;

/**
 * Corre `f` sobre cada elemento, de a `n` a la vez (una tanda espera a la anterior), y devuelve los resultados en el
 * orden de entrada: así se sabe cuál falló.
 * @template T, R
 * @param {readonly T[]} items @param {number} n @param {(x: T, i: number) => Promise<R>} f
 * @returns {Promise<R[]>}
 */
export const enTandas = async (items, n, f) => {
  /** @type {R[]} */
  const r = [];
  for (let i = 0; i < items.length; i += n) {
    r.push(...await Promise.all(items.slice(i, i + n).map((x, j) => f(x, i + j))));
  }
  return r;
};

const linkCorto = (/** @type {string} */ l) => String(l).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/**
 * El texto bajo "Importar cifras": cuántas se actualizaron, cuántas no se guardaron (con qué hacer y hasta 3 links),
 * qué links no están registrados y qué filas tenían problemas. Las frases de siempre no cambian (s56 las busca).
 * @param {{ok: number, fallidas: readonly {id: number, link: string}[], sinPieza: readonly string[],
 *   errores: readonly {fila: number, motivo: string}[]}} r
 */
export const resumenImportacion = ({ ok, fallidas, sinPieza, errores }) => {
  const partes = [`${ok} ${ok === 1 ? 'publicación actualizada' : 'publicaciones actualizadas'}`];
  if (fallidas.length) {
    const n = fallidas.length;
    const vistos = fallidas.slice(0, 3).map(f => linkCorto(f.link)).join(', ');
    partes.push(`${n} ${n === 1 ? 'no se guardó' : 'no se guardaron'} (sin conexión o error): vuelve a importar el mismo archivo (${
      vistos}${n > 3 ? ` y ${n - 3} más` : ''})`);
  }
  if (sinPieza.length) partes.push(`${sinPieza.length} ${sinPieza.length === 1 ? 'link no está registrado' : 'links no están registrados'} en esta campaña (pégalos arriba primero)`);
  if (errores.length) partes.push(`${errores.length} ${errores.length === 1 ? 'fila con problemas' : 'filas con problemas'}: ${
    errores.slice(0, 3).map(e => `fila ${e.fila}, ${e.motivo}`).join(' · ')}`);
  return partes.join('. ') + '.';
};

/**
 * Lo que "Deshacer" de una importación vuelve atrás: las piezas que siguen en la campaña y con las cifras importadas.
 * Una que otra persona editó después (en vivo o en otra pestaña) o que ya no está, no se toca.
 * @template {{id: number}} P
 * @param {readonly {id: number, importado: Record<string, number | null>, antes: Record<string, number | null>}[]} entradas
 * @param {readonly P[]} actuales las piezas de la campaña como están ahora
 * @returns {{pieza: P, antes: Record<string, number | null>}[]}
 */
export const restaurables = (entradas, actuales) => {
  const porId = new Map(actuales.map(p => [p.id, p]));
  return entradas.flatMap(e => {
    const pieza = porId.get(e.id);
    if (!pieza) return [];
    const igual = Object.entries(e.importado).every(([k, v]) => (/** @type {any} */ (pieza)[k] ?? null) === (v ?? null));
    return igual ? [{ pieza, antes: e.antes }] : [];
  });
};
