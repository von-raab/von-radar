// @ts-check
// S99: el ER y el EMV de una pieza, la misma regla en el Radar (src/calculo/piezas.js lo reexporta) y en la función
// `captura` (que recalcula al traer cifras de Apify). JavaScript sin dependencias, sin DOM ni red.

/** @param {unknown} v @returns {v is number} */
const esNum = v => typeof v === 'number' && Number.isFinite(v);

/**
 * El ER (fracción: likes + comentarios + compartidos sobre los seguidores de la cuenta o, sin ellos, sobre el
 * alcance) y el EMV (la fórmula del equipo sobre las impresiones, `emvDe`) de una pieza. null lo que no se puede.
 * @param {{impresiones?: number | null, alcance?: number | null, likes?: number | null,
 *   comentarios?: number | null, compartidos?: number | null}} c
 * @param {number | null | undefined} seguidores
 * @param {(impresiones: number) => number} emvDe
 * @returns {{er: number | null, emv: number | null}}
 */
export const derivadas = (c, seguidores, emvDe) => {
  const inter = [c.likes, c.comentarios, c.compartidos].filter(esNum);
  const base = esNum(seguidores) && seguidores > 0 ? seguidores : esNum(c.alcance) && c.alcance > 0 ? c.alcance : null;
  const er = inter.length && base ? inter.reduce((a, b) => a + b, 0) / base : null;
  let emv = null;
  if (esNum(c.impresiones)) { const e = emvDe(c.impresiones); emv = esNum(e) ? e : null; }
  return { er, emv };
};

