// Estadística: la normal, la mediana, el ajuste log-normal y la recta de tamaño contra
// engagement. Todo recibe sus datos por parámetro: nada lee la base ni la configuración.

import { erConfiable } from './engagement.js';

/** @typedef {import('./personas.js').Persona} Persona */
/** @typedef {{lx: number, ly: number}} Punto */
/** @typedef {{a: number, b: number, sr: number, r2: number, n: number}} Ajuste */
/**
 * @typedef {{n: number, corto: true, datos: number[]}
 *   | {n: number, corto?: undefined, mu: number, sg: number, gm: number, gsd: number, asim: number,
 *      asimCru: number, media: number, sd: number, datos: number[]}} LogStats
 */

// Las métricas de alcance y engagement son LOG-normales, no normales: sobre los valores crudos
// la asimetría es +2,3 y una campana normal daría límites inferiores negativos. En logaritmos la
// asimetría cae a ~+0,2. Por eso todo se ajusta sobre log(x) y las bandas se multiplican y dividen.
/**
 * Función error (Abramowitz & Stegun 7.1.26, error menor a 1,5·10⁻⁷).
 * @param {number} x
 * @returns {number}
 */
export const erf = x => {
  const sg = x < 0 ? -1 : 1; x = Math.abs(x);
  const t = 1/(1 + 0.3275911*x);
  const y = 1 - (((((1.061405429*t - 1.453152027)*t) + 1.421413741)*t - 0.284496736)*t
            + 0.254829592)*t*Math.exp(-x*x);
  return sg*y;
};
/**
 * Normal estándar acumulada: la probabilidad de quedar bajo z.
 * @param {number} z
 * @returns {number}
 */
export const Phi = z => 0.5*(1 + erf(z/Math.SQRT2));
// mediana de un arreglo en cualquier orden (ordena una copia: el de quien llama no se toca);
// con n par promedia los dos del medio
/**
 * @param {number[]} arr
 * @returns {number|null} null sin datos
 */
export const mediana = arr => {
  if (!arr.length) return null;
  const o = arr.slice().sort((a,b) => a-b), m = o.length/2;
  return o.length % 2 ? o[(o.length-1)/2] : (o[m-1] + o[m])/2;
};
/**
 * Ajuste log-normal de los valores positivos y finitos (los nulos, ceros, negativos, NaN e Infinity se
 * ignoran: un Infinity dejaba la media y las bandas en Infinity, revisión 2026-11-16 #21). Con
 * menos de 3 no ajusta y devuelve {n, corto: true, datos}.
 * @param {Array<number|null|undefined>} vals
 * @returns {LogStats}
 */
export const logStats = vals => {
  const v = /** @type {number[]} */ (vals.filter(x => x != null && x > 0 && Number.isFinite(x)));
  if (v.length < 3) return {n: v.length, corto: true, datos: v};
  const n = v.length;                      // acá n siempre es 3 o más: n-1 nunca es cero
  const lg = v.map(Math.log);
  const mu = lg.reduce((a,b)=>a+b,0)/n;
  const sc = lg.reduce((a,b)=>a+(b-mu)**2,0);
  // σ muestral: se divide por n-1 (corrección de Bessel). Lo que tenemos son muestras —las
  // piezas medidas de las campañas cargadas, pocas por categoría—, no el universo completo:
  // dividir por n subestimaba σ, y con σ chico las bandas quedaban angostas y el tarifario
  // pagaba de más.
  const sg = Math.sqrt(sc/(n-1)) || 1e-6;
  // La asimetría es un coeficiente de momentos y va con la σ poblacional: se lee contra
  // umbrales fijos ("muy sesgada", "acampanada") y no debe cambiar de definición con σ.
  const sgP = Math.sqrt(sc/n) || 1e-6;
  const asim = lg.reduce((a,b)=>a+((b-mu)/sgP)**3,0)/n;
  const cru = v.reduce((a,b)=>a+b,0)/n;
  const scc = v.reduce((a,b)=>a+(b-cru)**2,0);
  const sdc = Math.sqrt(scc/(n-1));
  const sdcP = Math.sqrt(scc/n);
  const asimCru = sdcP ? v.reduce((a,b)=>a+((b-cru)/sdcP)**3,0)/n : 0;
  return {n, mu, sg, gm:Math.exp(mu), gsd:Math.exp(sg), asim, asimCru,
          media:cru, sd:sdc, datos:v.slice().sort((a,b)=>a-b)};
};

/**
 * Una cifra de cada pieza medida dividida por los seguidores de la cuenta que la publicó: "Alcance por pieza, sobre sus
 * seguidores" (`impresiones`) y "EMV por seguidor" (`emv_clp`) de Estadística. Una pieza de una cuenta con 0 seguidores,
 * sin el dato o con un número raro queda fuera (revisión 2026-11-16, #21): la razón sería Infinity o NaN.
 * @param {readonly {red?: string, followers?: number | null, [campo: string]: unknown}[] | null | undefined} piezas
 *   las de `M.universo` (datos/adaptador.js)
 * @param {string} campo
 * @returns {{v: number, red: string | undefined, seg: number}[]}
 */
export const porSeguidor = (piezas, campo) => (piezas || []).flatMap(x => {
  const seg = Number(x.followers), v = Number(x[campo]) / seg;
  return x.followers != null && seg > 0 && Number.isFinite(v) ? [{ v, red: x.red, seg }] : [];
});

/**
 * Qué tan bien calza la campana con el dato real (Estadística, "El modelo contra el dato real"): cuántos valores caen
 * a ±1σ y a ±2σ del centro, en logaritmos (la teoría dice 68,3 % y 95,5 %), y la mediana real.
 * @param {Extract<LogStats, {mu: number}>} S un ajuste que no es corto
 * @returns {{n1: number, n2: number, p1: number, p2: number, med: number|null, N: number}}
 */
export const calceDelModelo = S => {
  const d = S.datos, N = d.length;
  const dentro = (/** @type {number} */ k) => d.filter(v => Math.abs(Math.log(v) - S.mu) <= k*S.sg).length;
  const med = mediana(d);
  return {n1: dentro(1), n2: dentro(2), p1: dentro(1)/N, p2: dentro(2)/N, med, N};
};

/**
 * El tarifario sugerido de una categoría: invierte la distribución del alcance por pieza (sobre los seguidores). Toma
 * el alcance del percentil (1 − confianza), con `z` el de esa confianza, y lo que ese alcance vale en EMV por cada
 * 1.000 seguidores. Con menos de 3 piezas medidas no hay tarifa (null).
 * @param {Array<number|null|undefined>} valores el alcance de cada pieza, sobre los seguidores de su cuenta
 * @param {number} z
 * @param {number} emvImp el EMV de una impresión (CFG.emv_imp)
 * @returns {{alcance: number, porMil: number, n: number, centro: number} | null}
 */
export const tarifaSugerida = (valores, z, emvImp) => {
  const st = logStats(valores);
  if (st.corto) return null;
  const alcance = Math.exp(st.mu - z*st.sg);        // percentil (1-conf) del alcance
  return {alcance, porMil: 1000*alcance*emvImp, n: st.n, centro: st.gm};
};

/**
 * La concentración del resultado: los valores (el EMV de cada pieza) de mayor a menor, y qué parte del total hacen los
 * primeros k. Sin valores, el total cuenta como 1 (no divide por cero).
 * @param {number[]} valores
 * @returns {{orden: number[], acum: (k: number) => number}}
 */
export const concentracion = valores => {
  const orden = valores.slice().sort((a,b)=>b-a);
  const total = orden.reduce((a,b)=>a+b,0) || 1;
  return {orden, acum: k => orden.slice(0,k).reduce((a,b)=>a+b,0)/total};
};

// ---- dispersión: tamaño contra engagement, con la línea de tendencia
// Aquí el dato útil no es la distribución sino la RELACIÓN: cuánto engagement cabe esperar
// según el tamaño, y quién se sale de esa expectativa para arriba o para abajo.
/**
 * Mínimos cuadrados de ly contra lx. sr es el residuo típico (dividido por n) y r² nunca baja de 0.
 * @param {Punto[]} pts
 * @returns {Ajuste}
 */
export const ajusteLineal = pts => {
  const n = pts.length;
  const mx = pts.reduce((a,p)=>a+p.lx,0)/n, my = pts.reduce((a,p)=>a+p.ly,0)/n;
  const sxy = pts.reduce((a,p)=>a+(p.lx-mx)*(p.ly-my),0);
  const sxx = pts.reduce((a,p)=>a+(p.lx-mx)**2,0) || 1e-9;
  const b = sxy/sxx, a0 = my - b*mx;
  const res = pts.map(p => p.ly - (a0 + b*p.lx));
  const sy = Math.sqrt(pts.reduce((s,p)=>s+(p.ly-my)**2,0)/n) || 1e-9;
  const sr = Math.sqrt(res.reduce((s,r)=>s+r*r,0)/n);
  return {a:a0, b, sr, r2: Math.max(0, 1 - sr*sr/(sy*sy)), n};
};

/**
 * Ajuste tamaño→engagement de toda la base, en logaritmos: solo cuentas medidas (no fichas de
 * scouting), con seguidores y engagement, y engagement confiable (bajo el tope y bajo 100 %, erConfiable). Con menos
 * de 6 puntos no hay.
 * @param {Persona[]} personas
 * @param {{er_tope: number}} cfg
 * @returns {Ajuste|null}
 */
export const fitER = (personas, cfg) => {
  /** @type {Punto[]} */
  const pts = [];
  personas.filter(p => !p.sc).forEach(pp => pp.cuentas.forEach(c => {
    if (c.seg && c.er && erConfiable(c.er, cfg.er_tope)) pts.push({lx: Math.log(c.seg), ly: Math.log(c.er)});
  }));
  return pts.length >= 6 ? ajusteLineal(pts) : null;
};
