// @ts-check
// Engagement: cuándo es confiable, cómo se lee el porcentaje que escribe el equipo, y dónde cae
// una cuenta contra la base (percentil y barra del histograma).

/** @typedef {import('./personas.js').Persona} Persona */

// Mejoras (er-imposible-a-revisar, hallazgos datos-y-calculos-2 y hueco-entregables-al-cliente-3): en producción 72
// personas tienen guardado un engagement de 100 % o más (hasta 3.075 %), casi siempre un porcentaje que se guardó sin
// dividir por 100 (2,23 por 2,23 %). No se borra nada: el Radar lo marca "a revisar" con el porqué, el cliente ve «—»
// (la lista pública, su Excel, la propuesta) y no entra en promedios, rankings ni ajustes, aunque un admin suba el tope
// de Ajustes (llega hasta 500 %). Entre el tope y 100 % sigue como siempre: el asterisco ("mirar con lupa").
/** Desde acá un engagement no es posible: 100 % (1 en fracción), incluido. */
export const ER_IMPOSIBLE = 1;

/**
 * Si el engagement guardado es imposible (100 % o más). Sin dato, o algo que no es un número, no lo es.
 * @param {unknown} er
 * @returns {boolean}
 */
export const erImposible = er => typeof er === 'number' && er >= ER_IMPOSIBLE;

/**
 * Un engagement que sirve para promedios, rankings y ajustes: un número desde 0, hasta el tope de la configuración
 * (incluido) y bajo 100 %.
 * @param {unknown} er
 * @param {number} tope `CFG.er_tope`
 * @returns {boolean}
 */
export const erConfiable = (er, tope) => typeof er === 'number' && Number.isFinite(er) && er >= 0 && er <= tope
  && !erImposible(er);

/**
 * La regla de "engagement confiable", en un solo lugar: la usan recalcER, el alta manual y el
 * editor. Medido, bajo el tope de la configuración (y bajo 100 %) y sin la marca de "a revisar".
 * @param {Persona} p
 * @param {{er_tope: number}} cfg
 * @returns {boolean}
 */
export const erOkDe = (p, cfg) => erConfiable(p.er, cfg.er_tope) && !p.er_dudoso;

/**
 * El engagement que ve el cliente (la lista pública, el Excel de Creadores, la propuesta): el guardado si es posible;
 * desde 100 %, sin dato o con algo que no es un número, null (se escribe «—» o la celda vacía). Sobre el tope del Radar
 * pero bajo 100 % sí lo ve: es posible (una pieza viral) y el equipo lo mira con lupa antes de proponerlo.
 * @param {unknown} er
 * @returns {number|null}
 */
export const erParaCliente = er => (typeof er === 'number' && Number.isFinite(er) && er >= 0 && !erImposible(er)
  ? er : null);

/** Lo que dice el Radar en lugar de un engagement imposible. */
export const ER_A_REVISAR = 'a revisar';

/**
 * El porqué de la marca "a revisar" (el title que se lee al pasar el mouse).
 * @param {string} guardado el engagement guardado, ya escrito ("3.075,0%")
 * @returns {string}
 */
export const porQueErImposible = guardado => `Guardado: ${guardado}. Un engagement de 100 % o más no es `
  + 'posible: suele ser un porcentaje que se guardó sin dividir por 100. Mientras no se corrija en la fuente, no entra '
  + 'en promedios ni rankings y el cliente ve «—».';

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

/**
 * Quién va en la observación "Engagement … fuera de rango" del Home: el engagement más alto de los que no son
 * confiables (`erOk === false`, como antes). Desde las mejoras (er-imposible-a-revisar) también dice si ese es
 * imposible (100 % o más) y cuántos imposibles hay, para que el texto diga la causa correcta: no es una pieza viral.
 * @template {{er?: number|null, erOk?: boolean}} T
 * @param {readonly T[]} personas
 * @returns {{p: T, imposible: boolean, cuantos: number} | null}
 */
export const erFueraDeRango = personas => {
  const fuera = personas.filter(p => p.er != null && p.erOk === false);
  if (!fuera.length) return null;
  const p = fuera.reduce((a, b) => ((b.er || 0) > (a.er || 0) ? b : a));
  return { p, imposible: erImposible(p.er), cuantos: fuera.filter(x => erImposible(x.er)).length };
};
