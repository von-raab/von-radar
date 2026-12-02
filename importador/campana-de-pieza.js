// La campaña de una pieza NUEVA, solo cuando no hay duda (mejoras 2026-11-18).
//
// El JSON no dice de qué campaña es cada pieza (top_posts no la trae), y por eso las piezas importadas quedaban sin
// campaña (en producción, 28). Al crear una pieza, el importador le asigna `campana_id` solo si, de las campañas en
// que está el creador (sus filas de campana_creadores, del JSON y de la base), exactamente UNA tiene un período que
// incluye la fecha de la pieza (desde y hasta inclusive). No se asigna si:
//   · la pieza no tiene fecha;
//   · ninguna campaña del creador incluye la fecha, o más de una la incluye;
//   · alguna campaña del creador no declara su período completo (sin desde o sin hasta): podría ser la suya.
// Las piezas que ya están en la base no pasan por acá: su campana_id es del equipo y el importador no lo toca.
//
// Función pura: devuelve copias de las piezas con `campana_id` (la campaña o null) y los conteos.

/**
 * @param {any[]} piezas filas nuevas de `piezas` (persona_id, fecha AAAA-MM-DD o null)
 * @param {{campanas: {id: any, desde?: string | null, hasta?: string | null}[],
 *   creadores: {campana_id: any, persona_id: any}[]}} contexto campañas y participaciones (del JSON y de la base;
 *   si una campaña viene dos veces, vale la última)
 * @returns {{filas: any[], asignadas: number, sinAsignar: number}}
 */
export const asignarCampanas = (piezas, { campanas = [], creadores = [] } = {}) => {
  const porId = new Map(campanas.map(c => [String(c.id), c]));
  /** @type {Map<string, Set<string>>} persona → sus campañas */
  const deCreador = new Map();
  for (const f of creadores) {
    const k = String(f.persona_id);
    if (!deCreador.has(k)) deCreador.set(k, new Set());
    deCreador.get(k).add(String(f.campana_id));
  }
  let asignadas = 0, sinAsignar = 0;
  const filas = piezas.map(p => {
    const fecha = typeof p.fecha === 'string' ? p.fecha.slice(0, 10) : null;
    let campana = null;
    if (fecha) {
      const suyas = [...(deCreador.get(String(p.persona_id)) || [])].map(id => porId.get(id)).filter(Boolean);
      const dudosas = suyas.filter(c => !c.desde || !c.hasta);
      const incluyen = suyas.filter(c => c.desde && c.hasta && c.desde <= fecha && fecha <= c.hasta);
      if (!dudosas.length && incluyen.length === 1) campana = incluyen[0].id;
    }
    if (campana === null) sinAsignar += 1; else asignadas += 1;
    return { ...p, campana_id: campana };
  });
  return { filas, asignadas, sinAsignar };
};
