// La campaña en marcha, tipo Lefty (S38, solo en B): en qué estado va cada creador invitado (invitado, aceptó,
// publicó), las cifras de la campaña que salen de esos estados y las tareas a mano que nacen al ponerla en
// marcha. Lógica pura: los creadores, las fechas y "hoy" llegan por parámetro.
//
// Cada creador de la campaña es una fila de campana_creadores; el adaptador la deja en p.hist con `act` (publicó,
// según el export), `pub` (piezas), `imp`, `emv` y lo de `extra` (S37: redes_seguir, piezas_por_formato, canje;
// S38: estado). El estado que pone el equipo manda; sin él, publicó si el export dice que publicó.

/** @typedef {'invitado' | 'acepto' | 'publico'} EstadoCreador */
/**
 * @typedef {{estado?: unknown, act?: number | boolean | null, pub?: number | null, imp?: number | null,
 *   emv?: number | null, piezas_por_formato?: Record<string, unknown> | null}} FilaCreador
 */

/** Los estados, en el orden en que avanza un creador. */
export const ESTADOS = /** @type {const} */ (['invitado', 'acepto', 'publico']);

/** Cómo se muestra cada estado. */
export const ESTADO_LBL = Object.freeze({ invitado: 'Invitado', acepto: 'Aceptó', publico: 'Publicó' });

/**
 * El estado de un creador en la campaña: el que guardó el equipo (`extra.estado`) si es uno válido; si no,
 * "publicó" cuando el export dice que publicó (`act`) e "invitado" en cualquier otro caso.
 * @param {FilaCreador} h
 * @returns {EstadoCreador}
 */
export const estadoDe = h => {
  if (ESTADOS.includes(/** @type {any} */ (h?.estado))) return /** @type {EstadoCreador} */ (h.estado);
  return h?.act ? 'publico' : 'invitado';
};

/** @param {unknown} v */
const n = v => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };

/**
 * Las cifras de la campaña: cuántos invitados, cuántos aceptaron (aceptó o ya publicó), cuántos publicaron, las
 * piezas de quienes publicaron (y las comprometidas de todos), y el alcance (impresiones) y EMV medidos. Sin
 * nada medido, `alcance` y `emv` son null (se muestran como "—", no como cero).
 * @param {readonly FilaCreador[]} filas
 * @returns {{invitados: number, aceptaron: number, publicaron: number, piezas: number, comprometidas: number,
 *   alcance: number | null, emv: number | null}}
 */
export const cifrasCampana = filas => {
  let aceptaron = 0, publicaron = 0, piezas = 0, comprometidas = 0, alcance = 0, emv = 0;
  for (const h of filas) {
    const e = estadoDe(h);
    if (e !== 'invitado') aceptaron++;
    if (e === 'publico') { publicaron++; piezas += n(h.pub); }
    comprometidas += n(h.pub);
    alcance += n(h.imp);
    emv += n(h.emv);
  }
  return { invitados: filas.length, aceptaron, publicaron, piezas, comprometidas,
    alcance: alcance || null, emv: emv || null };
};

/**
 * Las piezas de un creador, dichas en corto: "1 Reel · 2 Story" con las piezas por formato (S37), o "3 piezas".
 * Sin piezas, "—".
 * @param {FilaCreador} h
 */
export const piezasTxt = h => {
  const pf = Object.entries(h?.piezas_por_formato || {}).filter(([, v]) => n(v) > 0);
  if (pf.length) return pf.map(([f, v]) => `${Math.floor(n(v))} ${f}`).join(' · ');
  const p = Math.floor(n(h?.pub));
  return p ? `${p} ${p === 1 ? 'pieza' : 'piezas'}` : '—';
};

/** @param {string} iso @param {number} dias */
const masDias = (iso, dias) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
};

/** Cuántos días después del inicio vence el despacho de los productos. */
export const DIAS_DESPACHO = 3;

/**
 * Las tareas a mano que nacen al poner en marcha una campaña (van a campana_pasos y S32 las alerta si vencen sin
 * marcar): dejarla bajo seguimiento en Lefty antes de que empiece y despachar los productos a los pocos días.
 * Ninguna vence antes de hoy ni después del término.
 * @param {{desde?: string | null, hasta?: string | null}} c fechas AAAA-MM-DD
 * @param {string} hoy AAAA-MM-DD
 * @returns {{paso: string, vence: string}[]}
 */
export const pasosIniciales = (c, hoy) => {
  const inicio = c.desde && c.desde > hoy ? c.desde : hoy;
  /** @param {string} v */
  const tope = v => (c.hasta && v > c.hasta ? (c.hasta > hoy ? c.hasta : hoy) : v);
  return [
    { paso: 'Dejar la campaña bajo seguimiento en Lefty', vence: tope(inicio) },
    { paso: 'Despachar los productos', vence: tope(masDias(inicio, DIAS_DESPACHO)) },
  ];
};
