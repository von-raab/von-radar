// Las medidas nuevas de la plantilla en B (S34, docs/historia/PRD-v2-opcion-b.md §5): el engagement por cada
// 100 y por cada 1.000 seguidores, y los likes y comentarios promedio de las últimas piezas con
// nosotros. Lógica pura: recibe la persona (o sus piezas) y devuelve números o null cuando no hay dato.

/**
 * Una pieza publicada con nosotros, como llega en `p.top_posts` (tabla `piezas`, datos/adaptador.js).
 * @typedef {{fecha?: string|null, likes?: number|null, comentarios?: number|null}} Pieza
 */

/**
 * Interacciones promedio (likes + comentarios por publicación) por cada `base` seguidores.
 * Con engagement (`er`, ponderado por cuenta en una persona con varias redes) es esa razón: ER × base.
 * Así no se mezclan likes y comentarios promedio por cuenta con `seg`, que suma todas las cuentas
 * (también las de scouting). Una ficha de scouting trae su ER declarado y sale igual.
 * Sin ER, las interacciones se dividen por los seguidores de las cuentas medidas (`seg_med`, de
 * calculo/personas.js; si no viene, `seg`). Sin seguidores ni ER, null.
 * @param {{seg?: number|null, seg_med?: number|null, likes?: number|null, coms?: number|null, er?: number|null}} p
 * @param {number} base 100 o 1000
 * @returns {number|null}
 */
export const engPor = (p, base) => {
  if (!p) return null;
  if (p.er != null && Number.isFinite(Number(p.er))) return Number(p.er) * base;
  if (p.likes == null && p.coms == null) return null;
  const seg = Number(p.seg_med !== undefined ? p.seg_med : p.seg) || 0;
  if (seg <= 0) return null;
  return ((p.likes || 0) + (p.coms || 0)) / seg * base;
};
/** Eng por cada 100 seguidores: es el ER en puntos porcentuales. @param {Parameters<typeof engPor>[0]} p */
export const engPor100 = p => engPor(p, 100);
/** Eng por cada 1.000 seguidores. @param {Parameters<typeof engPor>[0]} p */
export const engPor1000 = p => engPor(p, 1000);

/**
 * Las últimas `n` piezas por fecha (la más nueva primero); las que no traen fecha van al final.
 * No muta la lista que recibe.
 * @param {Pieza[]|null|undefined} piezas
 * @param {number} [n]
 * @returns {Pieza[]}
 */
export const ultimasPiezas = (piezas, n = 5) => (piezas || []).slice()
  .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))
  .slice(0, n);

/**
 * Likes y comentarios promedio de las últimas `n` piezas con nosotros. Cada promedio cuenta solo las
 * piezas que traen ese dato; sin ninguna pieza (o sin ese dato en ninguna) queda null.
 * @param {Pieza[]|null|undefined} piezas
 * @param {number} [n]
 * @returns {{likes: number|null, coms: number|null, n: number}}
 */
export const promedioUltimas = (piezas, n = 5) => {
  const ult = ultimasPiezas(piezas, n);
  /** @param {'likes'|'comentarios'} campo */
  const prom = campo => {
    /** @type {number[]} */
    const v = [];
    ult.forEach(t => { const x = t[campo]; if (typeof x === 'number' && !Number.isNaN(x)) v.push(x); });
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  return { likes: prom('likes'), coms: prom('comentarios'), n: ult.length };
};
