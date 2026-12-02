// @ts-check
// Proyección: cuánto alcance cabe esperar de una persona y los números de una campaña armada
// (impresiones, EMV, costo y retorno). Las fórmulas editables llegan como una función `calc`.

/** @typedef {import('./personas.js').Persona} Persona */
/**
 * Los valores de la configuración que usa la proyección: el alcance por pieza de cada red
 * (imp_seg_INSTA, imp_seg_TIK_TOK…), el EMV por impresión, la activación y los costos.
 * @typedef {{[clave: string]: number|undefined, emv_imp?: number, activacion?: number,
 *   costo_creador?: number, costo_producto?: number, imp_seg_INSTA?: number}} CfgProyeccion
 */
/**
 * Calcula una fórmula editable por su nombre ('impresiones', 'emv'…) con esos valores.
 * @typedef {(formula: string, vals: Record<string, number>) => number} Calc
 */
/**
 * @typedef {{n: number, cuentas: number, seg: number, imp: number, emv: number, act: number,
 *   impR: number, emvR: number, costoTot: number, roi: number|null, cpm: number|null}} Proyeccion
 */

/**
 * Si el benchmark de la carga (`M.bench`) trae la campaña medida de la que sale y cuántas publicaciones midió: lo que
 * cita el pie de Crear campaña (2026-11-17; sin eso decía "undefined publicaciones").
 * @param {{campana_base?: unknown, n_posts?: unknown} | null | undefined} b
 * @returns {boolean}
 */
export const hayBench = b => !!(b && b.campana_base != null && String(b.campana_base).trim()
  && Number(b.n_posts) > 0);

// Con varias cuentas, el editor deja el total editado en p.seg y las cuentas con lo que trae
// la base: no hay cómo saber qué red creció. Acá se reparte el total a prorrata de lo que cada
// cuenta trae, para que el alcance use los seguidores que el equipo corrigió. Sin edición de
// seguidores, o con una sola cuenta (que el editor sí escribe), el factor es 1 y nada cambia.
/**
 * Por cuánto multiplicar los seguidores de cada cuenta de p.
 * @param {Persona} p
 * @returns {number}
 */
export const segFactor = p => {
  if (!p.editado?.includes('seg') || p.cuentas.length < 2) return 1;
  const s = p.cuentas.reduce((a,c) => a + (c.seg||0), 0);
  const seg = p.seg || 0;
  return (s > 0 && seg > 0) ? seg/s : 1;
};

/**
 * Alcance esperado por pieza, con el benchmark de CADA red que la persona tiene. Una red sin
 * benchmark no suma; si nada suma, null.
 * @param {Persona} p
 * @param {CfgProyeccion} cfg
 * @returns {number|null}
 */
export const alcanceEsperado = (p, cfg) => { let s = 0, ok = false;
  const f = segFactor(p);
  p.cuentas.forEach(c => { const b = cfg['imp_seg_'+c.red];
    if (b && c.seg) { s += c.seg*f*b; ok = true; } });
  return ok ? s : null; };

/**
 * El alcance por pieza de una red; sin benchmark propio, el de Instagram.
 * @param {string} red
 * @param {CfgProyeccion} cfg
 * @returns {number}
 */
const impSeg = (red, cfg) => cfg['imp_seg_'+red] ?? cfg.imp_seg_INSTA ?? 0.25;

/**
 * Los números de una campaña: impresiones, EMV, costo y retorno, si todos publican y ajustado
 * por la tasa de activación.
 * @param {Map<string, number>} sel id → piezas comprometidas
 * @param {Map<string, Persona>} personas las personas por id
 * @param {{red?: string, redes?: readonly string[], costo: number}} brief la red elegida ('' son
 *   todas) o, desde S36 en la versión B, las plataformas del brief (`redes`: una lista vacía
 *   también es todas), y el costo por creador del brief (0 usa el de la configuración)
 * @param {CfgProyeccion} cfg
 * @param {Calc} calc
 * @returns {Proyeccion}
 */
export const proyectar = (sel, personas, {red = '', redes, costo}, cfg, calc) => {
  let seg = 0, imp = 0, cuentas = 0;
  const cuenta = /** @param {string} r */ r => (!red || r === red) && (!redes?.length || redes.includes(r));
  for (const [id, pz] of sel) {
    const p = personas.get(id); if (!p) continue;
    const f = segFactor(p);
    for (const c of p.cuentas) {
      if (!cuenta(c.red)) continue;
      const bench = impSeg(c.red, cfg), cSeg = (c.seg || 0) * f;
      seg += cSeg; cuentas++;
      imp += calc('impresiones', {seguidores: cSeg, alcance: bench, piezas: pz});
    }
  }
  const emv = calc('emv', {impresiones: imp, emv_imp: cfg.emv_imp || 0});
  const act = cfg.activacion || 1;
  const costoTot = calc('costo_total', {
    costo_creador: costo || cfg.costo_creador || 0,
    costo_producto: cfg.costo_producto || 0, creadores: sel.size});
  const emvR = calc('emv_esperado', {emv, activacion: act});
  return {n:sel.size, cuentas, seg, imp, emv, act,
    impR: imp*act, emvR, costoTot,
    roi: costoTot ? calc('roi', {emv_esperado: emvR, costo_total: costoTot}) : null,
    cpm: imp ? calc('cpm', {costo_total: costoTot, impresiones: imp}) : null};
};
