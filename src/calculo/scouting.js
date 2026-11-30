// Scouting: a quién proponer para un brief. Quiénes calzan con el brief (calzanConBrief) y, de ellos, quiénes entran a
// la propuesta y en qué orden (seleccionar).
import { alcanceEsperado } from './proyeccion.js';

/** @typedef {import('./personas.js').Persona} Persona */
/** @typedef {import('./proyeccion.js').CfgProyeccion} CfgProyeccion */

/** Techo de la propuesta. */
export const SC_TOPE = 40;
/** Lista corta y trabajable: el canje nunca pasa de acá. */
export const SC_TOPE_CANJE = 12;

/**
 * Lo que se le paga a un creador: su tarifa declarada, o el costo por creador de Ajustes.
 * @param {Persona} p
 * @param {CfgProyeccion} cfg
 * @returns {number}
 */
export const costoDe = (p, cfg) => (p.contacto?.tarifa || cfg.costo_creador || 0);

/**
 * Los que calzan con el brief, en el orden en que vienen: seguidores mínimos, categorías (tramos), comuna, tipo de
 * contenido (nicho), red y, con `soloDesp`, solo quien tiene ficha de envío. Lo que el brief no pide no filtra.
 * @param {Persona[]} personas
 * @param {{min: number, tramos: string[], comuna: string, nicho: string, red: string, soloDesp: boolean}} B2 el brief
 * @returns {Persona[]}
 */
export const calzanConBrief = (personas, B2) => personas.filter(p => {
  if (B2.min && (p.seg || 0) < B2.min) return false;
  if (B2.tramos.length && !B2.tramos.includes(p.tramo)) return false;
  if (B2.comuna && p.comuna !== B2.comuna) return false;
  if (B2.nicho && (p.contacto?.nicho || '') !== B2.nicho) return false;
  if (B2.red && !p.redes.includes(B2.red)) return false;
  if (B2.soloDesp && !p.ficha_envio) return false;
  return true;
});

/**
 * Los ids que entran a la propuesta, en orden.
 * Con presupuesto, el que cobra compite por alcance por peso hasta agotarlo, y después entra
 * el canje (costo 0) por alcance, hasta SC_TOPE_CANJE. Sin presupuesto, canje puro: todos por
 * alcance, hasta SC_TOPE_CANJE. Nunca más de SC_TOPE.
 * @param {Persona[]} candidatos los que calzan con el brief
 * @param {{pres: number, pz: number}} brief presupuesto (0 si no hay) y piezas por creador
 * @param {CfgProyeccion} cfg
 * @returns {string[]}
 */
export const seleccionar = (candidatos, brief, cfg) => {
  const costo = (/** @type {Persona} */ p) => costoDe(p, cfg);
  // alcance con la ventaja de siempre: a favor de quien ya se puede despachar y de quien tiene
  // métricas medidas. Alcance y alcance por peso son escalas distintas (miles contra centésimas)
  // y no se pueden ordenar juntas: mezclarlas dejaba a los que cobran siempre al final.
  const puntaje = (/** @type {Persona} */ p) =>
    (alcanceEsperado(p, cfg) || 0) * (p.ficha_envio ? 1.15 : 1) * (p.sc ? 1 : 1.1);
  const porPeso = (/** @type {Persona} */ p) => puntaje(p) / costo(p);
  /** @type {string[]} */
  const sel = [];
  let gasto = 0;
  if (brief.pres > 0) {
    // con presupuesto, el que cobra compite por alcance por peso y se le llena hasta agotarlo
    const pagados = candidatos.filter(p => costo(p) > 0).sort((a,b) => porPeso(b) - porPeso(a));
    for (const p of pagados) {
      const c = costo(p) * brief.pz;
      if (gasto + c > brief.pres) continue;
      gasto += c; sel.push(p.id);
      if (sel.length >= SC_TOPE) break;
    }
    // el de costo 0 no gasta nada, así que compite por alcance y entra por cupo: sin tope
    // llenaría la propuesta gratis y el presupuesto no se gastaría en nadie.
    const canje = candidatos.filter(p => costo(p) <= 0).sort((a,b) => puntaje(b) - puntaje(a));
    for (const p of canje.slice(0, SC_TOPE_CANJE)) {
      if (sel.length >= SC_TOPE) break;
      sel.push(p.id);
    }
  } else {
    // canje puro: todos compiten por alcance y la tarifa declarada no penaliza a nadie
    for (const p of [...candidatos].sort((a,b) => puntaje(b) - puntaje(a))) {
      sel.push(p.id);
      if (sel.length >= SC_TOPE_CANJE) break;
    }
  }
  return sel;
};

/** S83: cuántas sugerencias muestra Scouting bajo la propuesta. */
export const SC_SUGERIDOS = 30;

/**
 * S83: las sugerencias de Scouting: los que calzan con el brief y no están en la propuesta (una persona fundida está
 * si cualquiera de sus ids está), del más alcance esperado al menos, hasta `max`.
 * @param {Persona[]} candidatos los que calzan con el brief
 * @param {readonly string[]} enPropuesta los ids de la propuesta
 * @param {(p: Persona) => number | null} alcance el alcance esperado de cada uno (la vista usa el de estado.js, con caché)
 * @param {number} [max]
 * @returns {Persona[]}
 */
export const sugeridos = (candidatos, enPropuesta, alcance, max = SC_SUGERIDOS) => {
  const estan = new Set(enPropuesta);
  return candidatos
    .filter(p => !(/** @type {any} */ (p).ids?.length ? /** @type {any} */ (p).ids : [p.id]).some((/** @type {string} */ x) => estan.has(x)))
    .map(p => ({ p, a: alcance(p) || 0 }))
    .sort((x, y) => y.a - x.a)
    .slice(0, max)
    .map(x => x.p);
};
