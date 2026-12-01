// La línea "Referencia de alcance" con el estado del Radar (hallazgo datos-y-calculos-4, 2026-11-18): de
// dónde sale el alcance por pieza con que se proyecta a estos creadores —medido (con cuántas piezas y de qué tamaño),
// prestado de otros tamaños o ajustado por un admin— para Crear campaña, la comparación y la propuesta de scouting.
// El texto lo arma lineaReferencia (vistas/proyeccion-textos.js); el cálculo, calculo/referencia.js.
import { esc } from '../ui/formato.js';
import { BENCH, M, CFG, CFG_DEF } from '../app/estado.js';
import { tramoDePersona, tramosMedidos } from '../calculo/referencia.js';
import { lineaReferencia } from './proyeccion-textos.js';

/**
 * La línea para estos creadores (sin creadores, para todos los tamaños), en texto plano.
 * @param {{tramo?: unknown, seg?: number|null}[]} gente @param {{paraCliente?: boolean}} [o]
 * @returns {string}
 */
export const referenciaDe = (gente, { paraCliente = false } = {}) => lineaReferencia({
  tramos: [...new Set(gente.map(tramoDePersona))], b: BENCH, cfg: CFG, def: CFG_DEF,
  medidos: tramosMedidos(M.eficiencia), paraCliente });

/** La misma línea como nota (HTML). @param {{tramo?: unknown, seg?: number|null}[]} gente */
export const notaReferencia = gente => `<p class="nota refalc" data-ref-alcance>${esc(referenciaDe(gente))}</p>`;
