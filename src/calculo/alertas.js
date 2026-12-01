// Las alertas de las campañas (S32): lo que vence y lo manual que quedó sin hacer, para que el equipo se
// entere sin revisar campaña por campaña. Lógica pura: las campañas, los pasos y la fecha de hoy llegan por
// parámetro. "Hoy" es la fecha de Chile (hoyChile() de calculo/fechas.js, AAAA-MM-DD); las fechas se
// comparan como texto ISO y los días se cuentan en calendario (los fines de semana cuentan), en UTC para
// que el cambio de hora no sume ni reste un día.
import { estaArchivada, cerradaAMano, sePuedeCerrar } from './campanas.js';

/**
 * @typedef {{id: string, nombre?: string | null, tipo?: string | null, desde?: string | null, hasta?: string | null,
 *   piezas?: number | null, cerrada?: boolean}} CampanaAlerta
 * @typedef {{id: number, campana_id: string, paso: string, vence?: string | null, hecho_at?: string | null}} PasoAlerta
 * @typedef {'paso' | 'vencida' | 'termina' | 'empieza'} TipoAlerta
 * @typedef {{tipo: TipoAlerta, campanaId: string, nombre: string, fecha: string, dias: number, texto: string,
 *   pasoId?: number, paso?: string}} Alerta
 */

/** Con cuántos días de anticipación se avisa que una campaña empieza o termina. */
export const DIAS_AVISO = 3;

/** Cómo se llama cada tipo de alerta en la pantalla. */
export const TIPO_ALERTA_LBL = Object.freeze({
  paso: 'Paso vencido', vencida: 'Sin cerrar', termina: 'Termina pronto', empieza: 'Empieza pronto',
});

const utc = iso => { const [a, m, d] = iso.slice(0, 10).split('-').map(Number); return Date.UTC(a, m - 1, d); };

/**
 * Días de calendario entre dos fechas ISO: positivo si `b` es después de `a`.
 * @param {string} a AAAA-MM-DD
 * @param {string} b AAAA-MM-DD
 */
export const diasEntre = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);

/**
 * "hoy", "mañana", "en 3 días", "ayer", "hace 5 días": la distancia de una fecha a hoy, dicha en español.
 * @param {number} dias días desde hoy (negativo = ya pasó)
 */
export const enDias = dias => {
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  if (dias === -1) return 'ayer';
  return dias > 0 ? `en ${dias} días` : `hace ${-dias} días`;
};

/**
 * Una campaña está cerrada cuando ya tiene resultados cargados (el export de la plataforma de seguimiento
 * entró a la base: `piezas`) o cuando el equipo la cerró a mano (`cerrada`).
 * @param {CampanaAlerta} c
 */
export const estaCerrada = c => c.cerrada === true || c.piezas != null;

const ORDEN = { paso: 0, vencida: 1, termina: 2, empieza: 3 };

/**
 * Las alertas de hoy, de la más urgente a la menos: primero los pasos manuales vencidos y sin marcar (el
 * más atrasado primero; los de una campaña cerrada no), después las campañas vencidas sin cerrar, las que terminan en ≤ DIAS_AVISO días y
 * las que empiezan en ≤ DIAS_AVISO días (la más próxima primero). Los pools, las archivadas y las cerradas a mano
 * (2026-11-18) no cuentan; un paso sin fecha
 * no vence nunca; una campaña sin fechas no avisa.
 * @param {{campanas: CampanaAlerta[], pasos?: PasoAlerta[], hoy: string}} entrada hoy en AAAA-MM-DD
 * @returns {Alerta[]}
 */
export const alertasDe = ({ campanas, pasos = [], hoy }) => {
  /** @type {Alerta[]} */
  const out = [];
  const porId = new Map(campanas.map(c => [c.id, c]));
  const nombreDe = id => { const c = porId.get(id); return (c && c.nombre) || id; };

  for (const p of pasos) {
    if (!p.vence || p.hecho_at) continue;
    const c = porId.get(p.campana_id);
    if (c && (estaCerrada(c) || estaArchivada(c))) continue;   // cerrada o archivada (S68): ya no pide sus pasos
    const dias = diasEntre(hoy, p.vence);
    if (dias >= 0) continue;
    out.push({ tipo: 'paso', campanaId: p.campana_id, nombre: nombreDe(p.campana_id), fecha: p.vence, dias,
      pasoId: p.id, paso: p.paso,
      texto: `"${p.paso}" de ${nombreDe(p.campana_id)} venció ${enDias(dias)}` });
  }
  for (const c of campanas) {
    // S68: una archivada no avisa; 2026-11-18: una cerrada a mano tampoco (ni "termina" ni "empieza")
    if (c.tipo === 'pool_scouting' || estaArchivada(c) || cerradaAMano(c)) continue;
    const nombre = c.nombre || c.id;
    if (c.hasta) {
      const dias = diasEntre(hoy, c.hasta);
      if (dias < 0 && !estaCerrada(c)) {
        out.push({ tipo: 'vencida', campanaId: c.id, nombre, fecha: c.hasta, dias,
          texto: `${nombre} terminó ${enDias(dias)} y sigue sin cerrar` });
      } else if (dias >= 0 && dias <= DIAS_AVISO) {
        out.push({ tipo: 'termina', campanaId: c.id, nombre, fecha: c.hasta, dias,
          texto: `${nombre} termina ${enDias(dias)}` });
      }
    }
    if (c.desde) {
      const dias = diasEntre(hoy, c.desde);
      if (dias >= 0 && dias <= DIAS_AVISO) {
        out.push({ tipo: 'empieza', campanaId: c.id, nombre, fecha: c.desde, dias,
          texto: `${nombre} empieza ${enDias(dias)}` });
      }
    }
  }
  return out.sort((a, b) => ORDEN[a.tipo] - ORDEN[b.tipo] || a.fecha.localeCompare(b.fecha)
    || a.nombre.localeCompare(b.nombre) || (a.pasoId || 0) - (b.pasoId || 0));
};

/**
 * 2026-11-18: si la alerta trae "Cerrar campaña" en el banner del Home: la de "sigue sin cerrar" de una campaña que se
 * cierra a mano (armada en el Radar; las del export se cierran solas con sus resultados).
 * @param {Alerta} alerta
 * @param {any} campana la de `alerta.campanaId`
 */
export const ofreceCerrar = (alerta, campana) => alerta.tipo === 'vencida' && sePuedeCerrar(campana);

/**
 * Lo que dice el banner: la alerta más urgente y cuántas hay ("1 alerta", "4 alertas").
 * @param {Alerta[]} alertas ya ordenadas por alertasDe
 * @returns {{n: number, principal: Alerta | null, cuantas: string}}
 */
export const resumenAlertas = alertas => ({
  n: alertas.length,
  principal: alertas[0] || null,
  cuantas: alertas.length === 1 ? '1 alerta' : `${alertas.length} alertas`,
});

/** @typedef {'sin-leer' | 'leyendo' | 'ok' | 'error'} EstadoPasos cómo va la lectura de campana_pasos */

/**
 * El aviso del banner sobre las tareas manuales cuando no se han podido leer: null si ya se leyeron.
 * @param {EstadoPasos} estado
 * @returns {string | null}
 */
export const avisoPasos = estado => estado === 'ok' ? null
  : estado === 'error' ? 'No se pudieron leer las tareas manuales.' : 'Leyendo las tareas manuales…';

/**
 * Lo que dice el banner sin alertas: que no hay pasos atrasados solo si los pasos se leyeron.
 * @param {EstadoPasos} estado
 */
export const sinAlertasTxt = estado => estado === 'ok'
  ? 'Sin alertas: nada vence en los próximos 3 días y no hay pasos manuales atrasados.'
  : 'Sin alertas de fechas: nada vence en los próximos 3 días.';

/**
 * 2026-11-17: cómo se nombra "Marcar como hecha" en el historial de Deshacer, igual desde el banner del Home y desde
 * la vista de la campaña ("Deshacer: tarea «Despachar los productos» marcada como hecha").
 * @param {unknown} paso el texto de la tarea
 */
export const queTareaHecha = paso => `tarea «${String(paso ?? '').trim() || 'sin nombre'}» marcada como hecha`;
/** Por qué no se deshizo "Marcar como hecha": otro la desmarcó o la volvió a marcar después. */
export const MOTIVO_TAREA_CAMBIADA = 'Alguien la cambió después: queda como esa persona la dejó.';
