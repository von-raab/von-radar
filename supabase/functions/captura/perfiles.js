// @ts-check
// S101 · Captura automática: a quién se le leen los seguidores esta semana (docs/captura-automatica.md §1 y §6). Puro:
// las cuentas, las lecturas anteriores y el día llegan por parámetro (manejador.js los lee de la base).
//
//   * Primero los **activos**: las cuentas de los creadores de campañas activas y de propuestas abiertas (prioridad 4),
//     sin repetir cuentas y sin las leídas en los últimos 7 días (si el job corre dos veces la misma semana, no se paga
//     dos veces).
//   * Después la **rotación de la base** (prioridad 5, apagada salvo que un admin la encienda): las demás cuentas, la
//     lectura más vieja primero (las nunca leídas, antes que todas), hasta el cupo de la semana (un treceavo de la base:
//     toda cada ~90 días) y solo las que ya cumplen su vuelta (84 días o más desde la última lectura).
//   * El tope (cuentas por red y semana) cuenta las dos juntas: los activos primero.

/** La base completa se recorre en 13 semanas (~90 días). */
export const SEMANAS_BASE = 13;
/** Un activo leído hace menos de esto no se repite. */
const DIAS_SEMANA = 7;
/** Una cuenta de la base vuelve a leerse en la semana en que cumple 90 días (13 semanas = 91 días; 84 = 12 semanas). */
const DIAS_VUELTA = 84;

/** 'YYYY-MM-DD' + n días. @param {string} dia @param {number} n */
const sumarDias = (dia, n) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Cuántas cuentas de la base tocan por semana. @param {number} total */
export const cupoBase = total => (total > 0 ? Math.ceil(total / SEMANAS_BASE) : 0);

/**
 * @template {{id: number}} C
 * @param {{activos: readonly C[], base: readonly C[], ultimas: ReadonlyMap<number, string>, cupo: number, tope: number,
 *   hoy: string}} o `ultimas`: el día de la última lectura de cada cuenta (por id); `hoy`: 'YYYY-MM-DD' (Chile)
 * @returns {{activos: C[], base: C[]}}
 */
export const elegirPerfiles = ({ activos, base, ultimas, cupo, tope, hoy }) => {
  const semana = sumarDias(hoy, -DIAS_SEMANA);
  const vuelta = sumarDias(hoy, -DIAS_VUELTA);
  const vistos = new Set();
  /** @type {C[]} */
  const act = [];
  for (const k of activos) {
    if (vistos.has(k.id)) continue;
    vistos.add(k.id);
    const u = ultimas.get(k.id);
    if (u && u > semana) continue;
    act.push(k);
  }
  const elegidosAct = act.slice(0, Math.max(0, tope));
  const quedan = Math.max(0, Math.min(cupo, tope - elegidosAct.length));
  const candidatas = base.filter(k => !vistos.has(k.id) && (!ultimas.get(k.id) || /** @type {string} */ (ultimas.get(k.id)) <= vuelta));
  const orden = [...new Map(candidatas.map(k => [k.id, k])).values()].sort((a, b) => {
    const x = ultimas.get(a.id) || '', y = ultimas.get(b.id) || '';
    return x < y ? -1 : x > y ? 1 : a.id - b.id;
  });
  return { activos: elegidosAct, base: orden.slice(0, quedan) };
};
