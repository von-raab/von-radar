// Las piezas comprometidas con fecha (S87): lo puro. Cada fila de `piezas_plan` es una pieza que un creador
// se comprometió a publicar en una campaña (formato, red y fecha). La base la deja `publicada` cuando se registra su
// publicación (el vínculo vive en la migración piezas_plan); acá se arman las filas desde la invitación (S37:
// `campana_creadores.extra.piezas_por_formato`), se dice en qué estado está cada una respecto de hoy y se agrupan
// para la vista de la campaña y el calendario. Las fechas son texto AAAA-MM-DD; los días se cuentan en UTC.
import { estadoDe } from './seguimiento.js';
import { FORMATOS, fechaISOValida } from './brief.js';
import { diasEntre } from './alertas.js';

/**
 * @typedef {{id?: number, campana_id: string, persona_id: string, red?: string | null, formato: string,
 *   fecha?: string | null, estado?: string | null, pieza_id?: number | null, orden?: number | null}} FilaPlan
 */
/** @typedef {'publicada' | 'vencida' | 'hoy' | 'proxima' | 'sin_fecha'} EstadoPlan */

/** @param {unknown} v */
const n = v => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0; };

/** La fecha `dias` días después (o antes) de `iso`. Sin fecha, null. @param {string | null | undefined} iso @param {number} dias */
export const moverFecha = (iso, dias) => {
  if (!iso || !fechaISOValida(iso)) return null;
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
};

/**
 * `n` fechas repartidas parejo dentro del período, sin el primer ni el último día (nadie publica el día que empieza la
 * campaña): con 1 pieza, la mitad; con 3, a un cuarto, la mitad y tres cuartos. Sin las dos fechas (o con un período
 * al revés), todas sin fecha.
 * @param {string | null | undefined} desde @param {string | null | undefined} hasta @param {number} cuantas
 * @returns {(string | null)[]}
 */
export const fechasRepartidas = (desde, hasta, cuantas) => {
  const k = n(cuantas);
  if (!fechaISOValida(desde) || !fechaISOValida(hasta) || hasta < desde) return Array(k).fill(null);
  const largo = diasEntre(desde, hasta);
  return Array.from({ length: k }, (_, i) => moverFecha(desde, Math.round(largo * (i + 1) / (k + 1))));
};

/** Los formatos que son de una sola red. */
const RED_DEL_FORMATO = /** @type {Record<string, string>} */ ({
  Reel: 'INSTA', Story: 'INSTA', Carrusel: 'INSTA', 'Video TikTok': 'TIK_TOK', Short: 'YOUTUBE',
});
/**
 * La red de una pieza: la del formato si es de una sola (un Reel es de Instagram); si no (un Post, un Live), la única
 * red del creador o de la campaña, o sin decir.
 * @param {string} formato @param {readonly string[] | null | undefined} redes
 * @returns {string | null}
 */
export const redDeFormato = (formato, redes) => RED_DEL_FORMATO[formato]
  || (Array.isArray(redes) && redes.length === 1 ? redes[0] : null);

/** Los ids de una persona del Radar (una fundida tiene varios). @param {{id: string, ids?: readonly string[]}} p */
const idsDe = p => new Set((Array.isArray(p.ids) && p.ids.length ? p.ids : [p.id]).map(String));

/**
 * Las piezas comprometidas que se arman desde la invitación (S37): por cada creador de la campaña que no dijo que no
 * (invitado, aceptó o ya publicó: lo publicado se vincula solo al crear) y que todavía no tiene piezas comprometidas en
 * esta campaña, una fila por pieza de `piezas_por_formato` (en el orden de FORMATOS), con las fechas repartidas
 * parejo en el período. Una invitación con piezas pero sin formatos usa el primer formato del brief. Las filas del
 * export (sin `piezas_por_formato`) no arman nada: sus piezas son las publicadas.
 * @param {readonly {p: {id: string, ids?: readonly string[]}, h: any}[]} creadores los de creadoresDeCampana
 * @param {{id: string, desde?: string | null, hasta?: string | null, plataformas?: readonly string[] | null,
 *   formatos?: readonly string[] | null}} campana
 * @param {readonly FilaPlan[]} [plan] las piezas comprometidas que ya hay (de cualquier campaña)
 * @returns {FilaPlan[]}
 */
export const planDesdeInvitacion = (creadores, campana, plan = []) => {
  const conPlan = new Set(plan.filter(f => f.campana_id === campana.id).map(f => String(f.persona_id)));
  const primerFormato = (campana.formatos || []).find(f => FORMATOS.includes(f)) || 'Post';
  return creadores.flatMap(({ p, h }) => {
    if (estadoDe(h) === 'rechazo') return [];
    if ([...idsDe(p)].some(id => conPlan.has(id))) return [];
    const pf = h?.piezas_por_formato;
    if (!pf || typeof pf !== 'object') return [];
    /** @type {string[]} */
    let formatos = FORMATOS.flatMap(f => Array(n(pf[f])).fill(f));
    if (!formatos.length && !Object.values(pf).some(v => n(v))) formatos = Array(n(h.pub)).fill(primerFormato);
    const redes = Array.isArray(h.redes_seguir) && h.redes_seguir.length ? h.redes_seguir : campana.plataformas;
    const fechas = fechasRepartidas(campana.desde, campana.hasta, formatos.length);
    return formatos.map((formato, i) => ({
      campana_id: campana.id, persona_id: String(p.id), red: redDeFormato(formato, redes), formato,
      fecha: fechas[i], orden: i,
    }));
  });
};

/** ¿Ya tiene su publicación? @param {FilaPlan} f */
const publicada = f => f.estado === 'publicada' || f.pieza_id != null;

/**
 * El estado de una pieza comprometida respecto de hoy: publicada, vencida (su fecha pasó y sigue pendiente), hoy,
 * próxima o sin fecha.
 * @param {FilaPlan} fila @param {string} hoy
 * @returns {EstadoPlan}
 */
export const estadoPlan = (fila, hoy) => {
  if (publicada(fila)) return 'publicada';
  if (!fila.fecha) return 'sin_fecha';
  if (fila.fecha < hoy) return 'vencida';
  return fila.fecha === hoy ? 'hoy' : 'proxima';
};

/** Las pendientes cuya fecha ya pasó. @param {readonly FilaPlan[]} plan @param {string} hoy */
export const vencidasDe = (plan, hoy) => plan.filter(f => estadoPlan(f, hoy) === 'vencida');

/**
 * El estado dicho en palabras (la vista no lo dice solo con color): "Publicada", "Vencida hace 3 días", "Vencida
 * ayer", "Vence hoy", "Pendiente" o "Pendiente · sin fecha".
 * @param {FilaPlan} fila @param {string} hoy
 */
export const textoEstadoPlan = (fila, hoy) => {
  const e = estadoPlan(fila, hoy);
  if (e === 'publicada') return 'Publicada';
  if (e === 'hoy') return 'Vence hoy';
  if (e === 'sin_fecha') return 'Pendiente · sin fecha';
  if (e === 'proxima') return 'Pendiente';
  const d = diasEntre(String(fila.fecha), hoy);
  return d === 1 ? 'Vencida ayer' : `Vencida hace ${d} días`;
};

/**
 * Por fecha (sin fecha al final), después por orden y por id. Una lista nueva.
 * @template {{id?: number, fecha?: string | null, orden?: number | null}} T @param {readonly T[]} filas @returns {T[]}
 */
export const ordenarPlan = filas => [...filas].sort((a, b) =>
  (a.fecha ? 0 : 1) - (b.fecha ? 0 : 1) || String(a.fecha || '').localeCompare(String(b.fecha || ''))
  || (a.orden ?? 0) - (b.orden ?? 0) || (a.id ?? 0) - (b.id ?? 0));

/** Las piezas comprometidas de una campaña, ordenadas. @param {readonly FilaPlan[]} plan @param {string} cid */
export const planDeCampana = (plan, cid) => ordenarPlan(plan.filter(f => f.campana_id === cid));

/**
 * Las de un creador en una campaña (con cualquiera de sus ids, si es una fundida), ordenadas.
 * @param {readonly FilaPlan[]} plan @param {{id: string, ids?: readonly string[]}} p @param {string} cid
 */
export const planDeCreador = (plan, p, cid) => {
  const ids = idsDe(p);
  return planDeCampana(plan, cid).filter(f => ids.has(String(f.persona_id)));
};

/** Cuántas hay, cuántas se publicaron y cuántas vencieron. @param {readonly FilaPlan[]} filas @param {string} hoy */
export const cuentasDelPlan = (filas, hoy) => ({
  total: filas.length,
  publicadas: filas.filter(publicada).length,
  vencidas: vencidasDe(filas, hoy).length,
});

/**
 * Para el calendario de Campañas (S32): por campaña, los días del mes con piezas comprometidas, cuántas y cuántas de
 * esas vencieron sin publicar.
 * @param {readonly FilaPlan[]} plan @param {{anio: number, mes: number}} mes @param {string} hoy
 * @returns {Map<string, {dia: number, n: number, vencidas: number}[]>}
 */
export const piezasPlanDelMes = (plan, { anio, mes }, hoy) => {
  const prefijo = `${anio}-${String(mes).padStart(2, '0')}-`;
  /** @type {Map<string, Map<number, {dia: number, n: number, vencidas: number}>>} */
  const por = new Map();
  for (const f of plan) {
    if (!f.fecha || !f.fecha.startsWith(prefijo)) continue;
    const dia = Number(f.fecha.slice(8, 10));
    const dias = por.get(f.campana_id) || new Map();
    por.set(f.campana_id, dias);
    const x = dias.get(dia) || { dia, n: 0, vencidas: 0 };
    x.n++;
    if (estadoPlan(f, hoy) === 'vencida') x.vencidas++;
    dias.set(dia, x);
  }
  return new Map([...por].map(([cid, dias]) => [cid, [...dias.values()].sort((a, b) => a.dia - b.dia)]));
};

/** El usuario con una sola @ adelante. @param {unknown} u */
const arroba = u => '@' + String(u ?? '').trim().replace(/^@+/, '');
/** Cómo se nombra en Deshacer armar las piezas. @param {number} k */
export const queArmarPlan = k => `armar ${k} ${k === 1 ? 'pieza comprometida' : 'piezas comprometidas'}`;
/** Cambiar la fecha de una pieza. @param {unknown} u @param {string} formato */
export const queFechaPlan = (u, formato) => `fecha del ${formato} de ${arroba(u)}`;
/** Quitar una pieza. @param {unknown} u @param {string} formato */
export const queQuitarPieza = (u, formato) => `quitar el ${formato} de ${arroba(u)}`;
/** Agregar una pieza. @param {unknown} u @param {string} formato */
export const queAgregarPieza = (u, formato) => `agregar un ${formato} a ${arroba(u)}`;

/** S111 (BUG-1): por qué se queda una pieza (quitar_piezas_creadas), en orden, con cómo se dice: una y varias. */
const SE_QUEDA = /** @type {const} */ ([['publicada', 'publicada', 'publicadas'],
  ['revision', 'aprobada o en revisión', 'aprobadas o en revisión'], ['comentarios', 'con comentarios', 'con comentarios'],
  ['borrador', 'con borrador', 'con borrador']]);
/**
 * S111 (BUG-1): el Deshacer de "Armar las piezas comprometidas" y "Agregar pieza" quita solo las que siguen como se
 * crearon (RPC quitar_piezas_creadas). Esto dice qué sale de la vista (las quitadas y las que ya no estaban), cuántas
 * se quitaron y, si alguna se queda, el porqué con el conteo por motivo ('' si no se queda ninguna):
 * - "Se quitó 1. Quedan 3 piezas: 1 publicada, 1 aprobada o en revisión y 1 con comentarios."
 * - "Se quitaron 2. Queda 1 pieza publicada."
 * - sin ninguna quitada: "Queda la pieza con comentarios." / "Quedan las 3 piezas: 2 publicadas y 1 con comentarios."
 * @param {readonly {id: number, motivo: string | null}[] | null | undefined} lista lo que devolvió la base
 * @returns {{fuera: number[], quitadas: number, nota: string}}
 */
export const deshacerCreadas = lista => {
  const filas = Array.isArray(lista) ? lista : [];
  const fuera = filas.filter(x => x.motivo == null || x.motivo === 'no_esta').map(x => x.id);
  const quitadas = filas.filter(x => x.motivo == null).length;
  const partes = SE_QUEDA.map(([k, una, varias]) => {
    const n = filas.filter(x => x.motivo === k).length;
    return { n, texto: n === 1 ? una : varias };
  }).filter(x => x.n);
  const quedan = partes.reduce((a, x) => a + x.n, 0);
  if (!quedan) return { fuera, quitadas, nota: '' };
  const dichas = partes.map(x => `${x.n} ${x.texto}`);
  const detalle = partes.length === 1 ? ` ${partes[0].texto}`
    : `: ${dichas.slice(0, -1).join(', ')} y ${dichas[dichas.length - 1]}`;
  const se = `Se ${quitadas === 1 ? 'quitó' : 'quitaron'} ${quitadas}. `;
  const nota = quitadas
    ? `${se}${quedan === 1 ? 'Queda 1 pieza' : `Quedan ${quedan} piezas`}${detalle}.`
    : `${quedan === 1 ? 'Queda la pieza' : `Quedan las ${quedan} piezas`}${detalle}.`;
  return { fuera, quitadas, nota };
};

/**
 * "Mover fechas…" (con la selección de S83): a las piezas elegidas que tienen fecha les suma (o resta) `dias`; las sin
 * fecha se saltan. Devuelve lo que cambia, con la fecha de antes para Deshacer. Con 0 o un número que no es entero,
 * nada.
 * @param {readonly FilaPlan[]} plan @param {Iterable<string | number>} ids @param {number} dias
 * @returns {{id: number, antes: string, despues: string}[]}
 */
export const moverFechasPlan = (plan, ids, dias) => {
  if (!Number.isInteger(dias) || dias === 0) return [];
  const elegidas = new Set([...ids].map(String));
  return plan.filter(f => f.id != null && elegidas.has(String(f.id)) && f.fecha && fechaISOValida(f.fecha))
    .map(f => ({ id: /** @type {number} */ (f.id), antes: String(f.fecha), despues: String(moverFecha(f.fecha, dias)) }));
};
/** Mover fechas, en Deshacer. @param {number} k cuántas @param {number} dias */
export const queMoverFechas = (k, dias) => `mover ${k} ${k === 1 ? 'fecha' : 'fechas'} ${Math.abs(dias)} ${
  Math.abs(dias) === 1 ? 'día' : 'días'} ${dias > 0 ? 'después' : 'antes'}`;
