// @ts-check
// Engagement: cuándo es confiable, cómo se lee el porcentaje que escribe el equipo, y dónde cae
// una cuenta contra la base (percentil y barra del histograma).

/** @typedef {import('./personas.js').Persona} Persona */

/**
 * La regla de "engagement confiable", en un solo lugar: la usan recalcER, el alta manual y el
 * editor. Medido, bajo el tope de la configuración y sin la marca de "a revisar".
 * @param {Persona} p
 * @param {{er_tope: number}} cfg
 * @returns {boolean}
 */
export const erOkDe = (p, cfg) => p.er != null && p.er <= cfg.er_tope && !p.er_dudoso;

// El campo de engagement se escribe siempre en %: "0,8" es 0,8 % y "4,5" es 4,5 %. Antes
// cualquier valor sobre 1 se dividía por 100, así que "0.8" terminaba guardado como 80 %.
// No pasa por numCL: en un porcentaje "3.456" es 3,456 %, no un número con punto de miles.
// Un negativo o algo que no sea un número da null.
/**
 * El engagement escrito como porcentaje ("4,5", "0.8 %"), como fracción (0,045).
 * @param {unknown} t
 * @returns {number|null}
 */
export const erDesdePct = t => { const s = String(t ?? '').replace(/[\s%]/g, '').replace(',', '.');
  return /^\d*\.?\d+$/.test(s) ? +s/100 : null; };

// histograma de engagement de nuestra propia base
// El último número no es un tope sino el piso de la última barra, que es abierta ("25%+"):
// así toda cuenta que entra al percentil cae en alguna barra y ninguna queda sin dibujar.
/** El piso de cada barra del histograma de engagement. */
export const ER_BINS = [0,.01,.02,.03,.04,.05,.06,.08,.10,.15,.25];
/**
 * La barra del histograma donde cae un engagement; -1 si no cae en ninguna.
 * @param {number|null|undefined} v
 * @returns {number}
 */
export const erBin = v => v == null ? -1 : ER_BINS.findIndex((lo,i) =>
  v >= lo && (i === ER_BINS.length-1 || v < ER_BINS[i+1]));

// Percentil empírico con la convención de rango medio: lo que está estrictamente por debajo
// más la mitad de los empates. Así una observación nunca se cuenta entera a sí misma y la
// más alta no da 100%. Devuelve el porcentaje ya truncado a entero, el que se muestra, y lo
// calcula con enteros: con la fracción, 29 de 50 daba 0,58 × 100 = 57,99… y truncaba a 57.
/**
 * Percentil empírico de v en datos, como entero de 0 a 100; null sin valor o sin datos.
 * @param {number|null|undefined} v
 * @param {number[]} datos
 * @returns {number|null}
 */
export const percentilEmp = (v, datos) => {
  if (v == null || !datos.length) return null;
  let menores = 0, iguales = 0;
  datos.forEach(x => { if (x < v) menores++; else if (x === v) iguales++; });
  return Math.floor((2*menores + iguales) * 50 / datos.length);
};
