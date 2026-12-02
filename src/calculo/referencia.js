// @ts-check
// La referencia de alcance por tamaño (hallazgo datos-y-calculos-4, 2026-11-18). El alcance por pieza de cada red
// (imp_seg_INSTA, imp_seg_TIK_TOK) se mide en una campaña cargada, que hasta hoy solo tuvo creadores Nano y Micro, y
// la proyección lo usaba igual para todos los tamaños. Un admin puede ajustarlo por tamaño en Ajustes y fórmulas: se
// guarda en config_equipo.cfg.ref_tramo ({Macro: {imp_seg_INSTA: 0.08}}), solo lo que se ajustó. Lo que nadie ajustó
// sigue al valor general (el de Ajustes, que a su vez sigue al medido): sin ajustes, nada cambia.
import { TRAMO_ORDEN, tramoDe } from './personas.js';

/** @typedef {import('./personas.js').Tramo} Tramo */
/** @typedef {{[tramo: string]: {[clave: string]: number}}} RefTramo */
/** @typedef {{[clave: string]: any, ref_tramo?: RefTramo}} CfgRef */
/** De dónde sale la referencia de un tamaño. @typedef {'medida'|'prestada'|'ajustes'|'tramo'} Origen */

/** Las redes con alcance por pieza propio: las que se pueden ajustar por tamaño. */
export const REF_REDES = /** @type {const} */ (['INSTA', 'TIK_TOK']);
/** El rango plausible de un alcance por pieza (el mismo de Ajustes para imp_seg_*). */
export const REF_RANGO = /** @type {const} */ ([0.001, 5]);

/** @param {unknown} v @returns {v is number} */
export const refEnRango = v => typeof v === 'number' && isFinite(v) && v >= REF_RANGO[0] && v <= REF_RANGO[1];

/**
 * El tramo con que se proyecta a una persona: el suyo o, si no lo trae, el de sus seguidores.
 * @param {{tramo?: unknown, seg?: number|null} | null | undefined} p
 * @returns {Tramo}
 */
export const tramoDePersona = p => {
  const t = /** @type {Tramo} */ (p?.tramo);
  return TRAMO_ORDEN.includes(t) ? t : tramoDe(p?.seg ?? 0);
};

/**
 * Los ajustes por tamaño tal como se pueden usar: solo tamaños y redes conocidos, con valores en rango.
 * @param {unknown} guardado lo que trae config_equipo.cfg.ref_tramo
 * @returns {RefTramo}
 */
export const refTramoDe = guardado => {
  /** @type {RefTramo} */
  const out = {};
  if (!guardado || typeof guardado !== 'object' || Array.isArray(guardado)) return out;
  const g = /** @type {Record<string, any>} */ (guardado);
  for (const t of TRAMO_ORDEN) {
    const x = g[t];
    if (!x || typeof x !== 'object') continue;
    /** @type {{[clave: string]: number}} */
    const o = {};
    for (const r of REF_REDES) if (refEnRango(x['imp_seg_' + r])) o['imp_seg_' + r] = x['imp_seg_' + r];
    if (Object.keys(o).length) out[t] = o;
  }
  return out;
};

/**
 * El ajuste de un tamaño para una red, si un admin lo puso.
 * @param {CfgRef | null | undefined} cfg @param {string} tramo @param {string} red
 * @returns {number|undefined}
 */
export const ajusteDeTramo = (cfg, tramo, red) => {
  const v = cfg?.ref_tramo?.[tramo]?.['imp_seg_' + red];
  return refEnRango(v) ? v : undefined;
};

/**
 * El alcance por pieza de una red para un tamaño: el ajustado para ese tamaño o, si no hay, el general.
 * @param {string} red @param {string} tramo @param {CfgRef} cfg
 * @returns {number|undefined}
 */
export const alcancePorPieza = (red, tramo, cfg) => ajusteDeTramo(cfg, tramo, red) ?? cfg['imp_seg_' + red];

/**
 * Los tamaños que tuvieron piezas en la campaña medida (M.eficiencia, del adaptador), de menor a mayor.
 * @param {{tramo?: string, piezas?: number|null, publicaron?: number|null}[] | null | undefined} eficiencia
 * @returns {Tramo[]}
 */
export const tramosMedidos = eficiencia => TRAMO_ORDEN.filter(t => (eficiencia || [])
  .some(e => e?.tramo === t && (Number(e.piezas) > 0 || Number(e.publicaron) > 0)));

/**
 * De dónde sale la referencia de un tamaño: 'tramo' (un admin la ajustó para ese tamaño), 'ajustes' (un admin cambió
 * el alcance general, que vale para todos), 'medida' (ese tamaño se midió, o no se sabe cuáles se midieron) o
 * 'prestada' (ese tamaño no se midió: usa lo medido en otros).
 * @param {string} tramo @param {CfgRef} cfg @param {{[k: string]: number|undefined}} def los valores medidos
 * @param {readonly string[]} medidos
 * @returns {Origen}
 */
export const origenReferencia = (tramo, cfg, def, medidos) => {
  if (REF_REDES.some(r => ajusteDeTramo(cfg, tramo, r) !== undefined)) return 'tramo';
  if (REF_REDES.some(r => Math.abs((cfg['imp_seg_' + r] ?? 0) - (def['imp_seg_' + r] ?? 0)) > 1e-9)) return 'ajustes';
  if (!medidos.length || medidos.includes(tramo)) return 'medida';
  return 'prestada';
};

/**
 * Los ajustes por tamaño desde los campos de Ajustes (en porcentaje): un campo escrito queda como ajuste, uno vaciado
 * vuelve al general y uno que nadie tocó queda como estaba (lo que muestra va redondeado). Lo que no se entiende o
 * queda fuera de rango va en `malos`, con su índice, y no entra.
 * @param {{tramo: string, red: string, texto: string, tocado: boolean}[]} campos
 * @param {RefTramo | undefined} actual lo que hay hoy (CFG.ref_tramo)
 * @param {(texto: string) => number} leer cómo leer un número escrito (numCL en la vista)
 * @returns {{ref: RefTramo, malos: {i: number, motivo: string}[]}}
 */
export const refDeCampos = (campos, actual, leer) => {
  /** @type {Record<string, Record<string, number>>} */
  const nuevo = {};
  /** @type {{i: number, motivo: string}[]} */
  const malos = [];
  campos.forEach(({ tramo, red, texto, tocado }, i) => {
    const k = 'imp_seg_' + red;
    let v;
    if (!tocado) v = actual?.[tramo]?.[k];
    else if (String(texto).trim() !== '') {
      const n = leer(texto);
      if (!isFinite(n)) { malos.push({ i, motivo: 'No es un número.' }); return; }
      v = n / 100;
      if (!refEnRango(v)) { malos.push({ i, motivo: 'Fuera de rango: no se guardó.' }); return; }
    }
    if (v !== undefined) (nuevo[tramo] ||= {})[k] = v;
  });
  return { ref: refTramoDe(nuevo), malos };
};
