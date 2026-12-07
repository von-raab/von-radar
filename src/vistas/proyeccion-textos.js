// @ts-check
// Los textos de Crear campaña que explican la proyección: la nota "Cómo se calcula", los mensajes del cargador y el pie.
// Citan los valores con que se calcula (la configuración del equipo, CFG, la de Ajustes), no el benchmark medido (BENCH):
// si un admin cambia el EMV por impresión o la activación, el texto tiene que calzar con los KPI. Cuando un valor
// difiere del medido (CFG_DEF) lo dice, con el medido al lado, y las "medianas de N publicaciones" van aparte para no
// quedar pegadas a un valor que no salió de ellas (2026-11-18).
import { esc, nf, p0, pf, clp } from '../ui/formato.js';
import { hayBench } from '../calculo/proyeccion.js';
import { TRAMO_ORDEN } from '../calculo/personas.js';
import { alcancePorPieza, origenReferencia } from '../calculo/referencia.js';

/** @typedef {{[k: string]: number|undefined}} Valores */
/** @typedef {{campana_base?: unknown, n_posts?: unknown}} Bench */

const AJUSTADO = 'ajustado por el equipo';
const CLAVES = ['emv_imp', 'imp_seg_INSTA', 'imp_seg_TIK_TOK', 'activacion'];
const finito = (/** @type {unknown} */ n) => typeof n === 'number' && isFinite(n);

/**
 * Si el valor de Ajustes difiere del medido (el mismo criterio de Ajustes, que lo marca "modificado").
 * @param {string} k @param {Valores} cfg @param {Valores} def
 */
export const ajustado = (k, cfg, def) => Math.abs((cfg[k] ?? 0) - (def[k] ?? 0)) > 1e-9;

// Porcentaje entero o pesos enteros; si el redondeo deja iguales el ajustado y el medido, con decimales.
/** @param {'pct'|'clp'} tipo @param {number|undefined} n @param {boolean} fino */
const fmt = (tipo, n, fino) => tipo === 'pct'
  ? (fino ? pf(n, 1) : p0(n))
  : (fino && finito(n) ? '$' + /** @type {number} */ (n).toLocaleString('es-CL', { maximumFractionDigits: 2 }) : clp(n));

// Si el redondeo deja iguales el ajustado y el medido, los dos van con decimales.
/** @param {string} k @param {'pct'|'clp'} tipo @param {Valores} cfg @param {Valores} def */
const conDecimales = (k, tipo, cfg, def) => ajustado(k, cfg, def) && finito(def[k])
  && fmt(tipo, cfg[k], false) === fmt(tipo, def[k], false);
/**
 * El valor con que se calcula `k`, formateado.
 * @param {string} k @param {'pct'|'clp'} tipo @param {Valores} cfg @param {Valores} def
 * @returns {string}
 */
export const valorDe = (k, tipo, cfg, def) => fmt(tipo, cfg[k], conDecimales(k, tipo, cfg, def));
/**
 * Lo que va después del valor (y de su unidad) si difiere del medido: " (ajustado por el equipo; medido: 30)"; con
 * `corto`, solo " (ajustado por el equipo)", para el cargador. Si no difiere, nada.
 * @param {string} k @param {'pct'|'clp'} tipo @param {Valores} cfg @param {Valores} def
 * @param {{corto?: boolean}} [o]
 * @returns {string}
 */
export const marcaAjuste = (k, tipo, cfg, def, { corto = false } = {}) => {
  if (!ajustado(k, cfg, def)) return '';
  if (corto || !finito(def[k])) return ` (${AJUSTADO})`;
  return ` (${AJUSTADO}; medido: ${fmt(tipo, def[k], conDecimales(k, tipo, cfg, def))})`;
};
/**
 * El valor con su marca de ajuste, cuando no hay unidad que poner entre medio.
 * @param {string} k @param {'pct'|'clp'} tipo @param {Valores} cfg @param {Valores} def
 * @param {{corto?: boolean}} [o]
 * @returns {string}
 */
export const valorUsado = (k, tipo, cfg, def, o) => valorDe(k, tipo, cfg, def) + marcaAjuste(k, tipo, cfg, def, o);

/**
 * La nota "Cómo se calcula" bajo los KPI de la proyección (HTML).
 * @param {Bench} b el benchmark de la carga @param {Valores} cfg @param {Valores} def
 * @param {{imp: number, emv: number}} r la proyección (lo que daría si todos publicaran)
 * @param {{kf: (n: number) => string, clpk: (n: number) => string}} [f] los formatos compactos de la vista
 * @returns {string}
 */
export const notaComoSeCalcula = (b, cfg, def, r, f = { kf: nf, clpk: clp }) => {
  const bench = hayBench(b);
  const medianas = bench ? `medianas de ${nf(Number(b.n_posts))} publicaciones en ${esc(b.campana_base)}` : '';
  const alcAjustado = ajustado('imp_seg_INSTA', cfg, def) || ajustado('imp_seg_TIK_TOK', cfg, def);
  const ig = valorDe('imp_seg_INSTA', 'pct', cfg, def), tt = valorDe('imp_seg_TIK_TOK', 'pct', cfg, def);
  const igM = marcaAjuste('imp_seg_INSTA', 'pct', cfg, def), ttM = marcaAjuste('imp_seg_TIK_TOK', 'pct', cfg, def);
  const alcance = alcAjustado
    ? `Se calcula que cada pieza de Instagram alcanza el <b>${ig}</b> de los seguidores${igM} y cada pieza de TikTok
      el <b>${tt}</b>${ttM}.${bench ? ` Lo medido son las ${medianas}.` : ''}`
    : `Cada pieza de Instagram alcanzó el <b>${ig}</b> de los seguidores y cada pieza de TikTok el <b>${tt}</b>${
      bench ? ` (${medianas})` : ''}.`;
  const emvV = valorDe('emv_imp', 'clp', cfg, def);
  const emv = ajustado('emv_imp', cfg, def)
    ? `El EMV sale de <b>${emvV} por impresión</b>${marcaAjuste('emv_imp', 'clp', cfg, def)}.`
    : `El EMV sale de <b>${emvV} por impresión</b>, la tarifa que aplica la industria.`;
  const act = valorDe('activacion', 'pct', cfg, def);
  const deCada10 = `de cada 10 invitados, ${Math.round((cfg.activacion ?? 0) * 10)} publican`;
  const activacion = ajustado('activacion', cfg, def)
    ? `Y el resultado se ajusta por una <b>tasa de activación de ${act}</b>${marcaAjuste('activacion', 'pct', cfg, def)}:
      ${deCada10}.`
    : `Y el resultado se ajusta por la <b>tasa de activación real de ${act}</b>: ${deCada10}.`;
  return `<p class="nota" style="margin:0">
      <b>Cómo se calcula.</b> No es una promesa: es lo que dicen nuestros propios datos.
      ${alcance} ${emv} ${activacion}
      <br>Si todos publicaran: ${f.kf(r.imp)} impresiones y ${f.clpk(r.emv)} de EMV.
      <br><b>Ojo:</b> los seguidores alcanzables se suman entre cuentas, así que hay superposición —
      no son personas únicas.</p>`;
};

/**
 * Los mensajes del cargador mientras se proyecta: se arman al mostrarse, con la configuración de ese momento.
 * @param {{n: number, cuentas: number, b: Bench, cfg: Valores, def: Valores}} o
 * @returns {[string, string][]}
 */
const corto = { corto: true };
export const msgsProyectar = ({ n, cuentas, b, cfg, def }) => [
  ['Leyendo la base de creadores', `${nf(n)} personas · ${nf(cuentas)} cuentas`],
  ['Cruzando audiencias por red', 'Instagram y TikTok se comportan distinto'],
  hayBench(b) ? ['Aplicando el benchmark propio', `medido en ${String(b.campana_base)}`]
    : ['Aplicando los valores de Ajustes', 'todavía no hay una campaña medida'],
  ['Estimando impresiones', `IG ${valorDe('imp_seg_INSTA', 'pct', cfg, def)} de los seguidores` +
    `${marcaAjuste('imp_seg_INSTA', 'pct', cfg, def, corto)} · TikTok ${valorUsado('imp_seg_TIK_TOK', 'pct', cfg, def, corto)}`],
  ['Calculando EMV', `${valorDe('emv_imp', 'clp', cfg, def)} por impresión${marcaAjuste('emv_imp', 'clp', cfg, def, corto)}`],
  ['Ajustando por activación', `${valorDe('activacion', 'pct', cfg, def)} de los invitados publica` +
    marcaAjuste('activacion', 'pct', cfg, def, corto)],
];

/**
 * La frase del pie de Crear campaña sobre los números de la proyección (HTML).
 * @param {Bench} b @param {Valores} cfg @param {Valores} def
 * @returns {string}
 */
export const pieProyeccion = (b, cfg, def) => {
  if (!hayBench(b)) return 'La proyección usa los valores de Ajustes mientras no haya una campaña medida en la base.';
  const valores = `alcance por pieza de
    ${valorDe('imp_seg_INSTA', 'pct', cfg, def)} de los seguidores en Instagram${marcaAjuste('imp_seg_INSTA', 'pct', cfg, def)}
    y ${valorUsado('imp_seg_TIK_TOK', 'pct', cfg, def)} en TikTok,
    ${valorDe('emv_imp', 'clp', cfg, def)} de EMV por impresión${marcaAjuste('emv_imp', 'clp', cfg, def)} y una tasa de
    activación de ${valorUsado('activacion', 'pct', cfg, def)}.`;
  if (!CLAVES.some(k => ajustado(k, cfg, def)))
    return `La proyección usa lo medido en ${esc(b.campana_base)}: ${nf(Number(b.n_posts))} publicaciones, ${valores}`;
  return `La proyección usa los valores de Ajustes: ${valores} Lo medido sale de ${nf(Number(b.n_posts))} publicaciones en
    ${esc(b.campana_base)}.`;
};

/* ---------- de dónde sale la referencia de alcance (hallazgo datos-y-calculos-4, 2026-11-18) ----------
   El alcance por pieza se midió con las piezas de una campaña (hasta hoy, solo de creadores Nano y Micro) y la
   proyección lo usaba para todos los tamaños sin decirlo. Esta línea lo dice para los tamaños que importan en esa
   proyección: medida (con cuántas piezas y de qué tamaño), prestada de otros tamaños, o ajustada por un admin, en
   general (Ajustes) o para ese tamaño (calculo/referencia.js). Es texto plano: la vista lo escapa. */
const pct1 = (/** @type {number|undefined} */ v) => finito(v)
  ? (/** @type {number} */ (v) * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 }) + '%' : '—';
const lista = (/** @type {readonly string[]} */ l) => l.length < 2 ? (l[0] || '') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`;
const mayuscula = (/** @type {string} */ t) => t.charAt(0).toUpperCase() + t.slice(1);
/** @param {Valores} cfg @param {string} tramo */
const valoresDe = (cfg, tramo) => `Instagram ${pct1(alcancePorPieza('INSTA', tramo, cfg))} y TikTok `
  + `${pct1(alcancePorPieza('TIK_TOK', tramo, cfg))} de los seguidores por pieza`;

/**
 * La línea "Referencia de alcance: …" de una proyección (texto plano, sin escapar).
 * @param {{tramos: readonly string[], b: Bench, cfg: Valores & {ref_tramo?: any}, def: Valores,
 *   medidos: readonly string[], paraCliente?: boolean}} o `tramos`: los de las personas proyectadas (vacío = todos);
 *   `medidos`: los que tuvieron piezas en la campaña medida (tramosMedidos de M.eficiencia); `paraCliente`: lo que lee
 *   el cliente (la propuesta de scouting) dice "la agencia" en vez de "un admin" y no manda a Ajustes
 * @returns {string}
 */
export const lineaReferencia = ({ tramos, b, cfg, def, medidos, paraCliente = false }) => {
  const quien = paraCliente ? 'la agencia' : 'un admin';
  const enJuego = TRAMO_ORDEN.filter(t => !tramos.length || tramos.includes(t));
  const origen = new Map(enJuego.map(t => [t, origenReferencia(t, cfg, def, medidos)]));
  const de = (/** @type {string} */ o) => enJuego.filter(t => origen.get(t) === o);
  const conAjuste = de('tramo'), prestadas = de('prestada'), generales = enJuego.filter(t => origen.get(t) !== 'tramo');
  const bench = hayBench(b);
  const medida = bench ? `${nf(Number(b.n_posts))} piezas${medidos.length ? ` de creadores ${lista(medidos)}` : ''} en `
    + String(b.campana_base) : '';
  const ajustesGeneral = generales.some(t => origen.get(t) === 'ajustes');
  /** @type {string[]} */
  const partes = [];
  if (generales.length) {
    if (ajustesGeneral) partes.push(`ajustada por ${quien} para ${conAjuste.length ? 'los demás' : 'todos los'} tamaños: `
      + valoresDe(cfg, ''));
    else partes.push(bench ? `medida con ${medida}` : 'los valores de Ajustes, porque todavía no hay una campaña medida');
  }
  conAjuste.forEach(t => partes.push(`en ${t}, ajustada por ${quien}: ${valoresDe(cfg, t)}`));
  if (prestadas.length) {
    const una = prestadas.length === 1;
    partes.push(`${lista(prestadas)} no ${una ? 'tiene' : 'tienen'} medición propia: ${una ? 'usa' : 'usan'} la de `
      + `${lista(medidos)}${paraCliente ? '' : '. Un admin la puede ajustar por tamaño en Ajustes y fórmulas'}`);
  }
  if (bench && (ajustesGeneral || !generales.length)) partes.push(`lo medido sale de ${medida}`);
  return `Referencia de alcance: ${partes.map((p, i) => i ? mayuscula(p) : p).join('. ')}.`;
};
