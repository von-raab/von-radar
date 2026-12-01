// La campaña en marcha, tipo Lefty (S38): en qué estado va cada creador invitado (invitado, aceptó,
// publicó y, desde el 2026-11-17, no aceptó), las cifras de la campaña que salen de esos estados y las tareas a mano
// que nacen al ponerla en marcha. Lógica pura: los creadores, las fechas y "hoy" llegan por parámetro.
//
// "No aceptó" (`rechazo`): quien dijo que no queda en la campaña como historial, pero no cuenta en Invitados, Aceptaron
// ni en las piezas comprometidas (se cuenta aparte, `rechazaron`). Lo que se midió de esa fila (piezas publicadas,
// impresiones, EMV) se suma igual: si se midió, pasó. Lo pone el equipo en el selector o el formulario público cuando
// el creador responde que no (migración `no_acepto_y_quitar`).
import { cifrasConPiezas } from './piezas.js';
import { sumarDias } from './fechas.js';
//
// Cada creador de la campaña es una fila de campana_creadores; el adaptador la deja en p.hist con `act` (publicó,
// según el export), `pub` (piezas), `imp`, `emv` y lo de `extra` (S37: redes_seguir, piezas_por_formato, canje;
// S38: estado). El estado que pone el equipo manda; sin él, publicó si el export dice que publicó.

/** @typedef {'invitado' | 'acepto' | 'publico' | 'rechazo'} EstadoCreador */
/**
 * @typedef {{estado?: unknown, act?: number | boolean | null, pub?: number | null, imp?: number | null,
 *   emv?: number | null, piezas_por_formato?: Record<string, unknown> | null}} FilaCreador
 */

/** Los estados, en el orden en que avanza un creador; "No aceptó" (rechazo), que no avanza, al final. */
export const ESTADOS = /** @type {const} */ (['invitado', 'acepto', 'publico', 'rechazo']);

/** Cómo se muestra cada estado. */
export const ESTADO_LBL = Object.freeze({ invitado: 'Invitado', acepto: 'Aceptó', publico: 'Publicó', rechazo: 'No aceptó' });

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

/** ¿Quedó en "No aceptó"? Esa fila es historial: no cuenta como invitado. @param {FilaCreador} h */
export const noAcepto = h => estadoDe(h) === 'rechazo';

/** El usuario con una sola @ adelante, o "un creador" si no hay. @param {unknown} u */
const arroba = u => { const x = String(u ?? '').trim().replace(/^@+/, ''); return x ? '@' + x : 'un creador'; };
/**
 * 2026-11-17: cómo se nombra un cambio de estado en el historial de Deshacer ("Deshacer: estado de @ana a Aceptó").
 * @param {unknown} u el usuario @param {EstadoCreador} estado el estado al que pasó
 */
export const queCambioEstado = (u, estado) => `estado de ${arroba(u)} a ${ESTADO_LBL[estado] ?? estado}`;
/** 2026-11-17: cómo se nombra "Quitar de la campaña" en el historial de Deshacer. @param {unknown} u */
export const queQuitarCreador = u => `quitar a ${arroba(u)} de la campaña`;

/**
 * Cuántos no aceptaron, dicho en corto ("1 no aceptó", "2 no aceptaron"); con cero, nada.
 * @param {number} n
 */
export const rechazosTxt = n => !n ? '' : `${n.toLocaleString('es-CL')} ${n === 1 ? 'no aceptó' : 'no aceptaron'}`;

/** @param {unknown} v */
const n = v => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };

/**
 * Las piezas de un creador en la campaña, sin mezclar lo comprometido con lo publicado:
 *   * una invitación del Radar (S37: trae `piezas_por_formato`, aunque sea vacío) dice lo comprometido (la suma
 *     por formato o, sin formatos, sus piezas) y nada de lo publicado: eso no se ha medido (null);
 *   * una fila del export (sin `piezas_por_formato`) dice lo publicado, medido (`pub`), y no lo comprometido.
 * Marcar "Publicó" a mano cambia el estado, no las piezas medidas.
 * @param {FilaCreador} h
 * @returns {{comprometidas: number | null, publicadas: number | null}}
 */
export const piezasDe = h => {
  const pf = h?.piezas_por_formato;
  if (pf && typeof pf === 'object') {
    const porFormato = /** @type {number} */ (Object.values(pf).reduce((/** @type {number} */ a, v) => a + Math.floor(n(v)), 0));
    return { comprometidas: porFormato || Math.floor(n(h.pub)), publicadas: null };
  }
  return { comprometidas: null, publicadas: Math.floor(n(h?.pub)) };
};

/**
 * Las cifras de la campaña: cuántos invitados, cuántos aceptaron (aceptó o ya publicó) y cuántos publicaron
 * (según el estado), las piezas publicadas medidas (null si no hay ninguna fila medida: se muestra "—"), las
 * comprometidas y el alcance (impresiones) y EMV medidos. Sin nada medido, `alcance` y `emv` son null (se
 * muestran como "—", no como cero). Desde el 2026-11-17, quien no aceptó no cuenta en invitados, aceptaron ni
 * comprometidas: va en `rechazaron`. Lo medido de su fila sí se suma. Desde S87, un creador con piezas comprometidas
 * (`piezas_plan`) compromete esas: `delPlan[i]` es cuántas tiene la fila `i` (comprometidasPorPlan); sin plan (null
 * o 0), lo de su invitación, como siempre.
 * @param {readonly FilaCreador[]} filas
 * @param {readonly (number | null | undefined)[]} [delPlan]
 * @returns {{invitados: number, rechazaron: number, aceptaron: number, publicaron: number, piezas: number | null,
 *   comprometidas: number, alcance: number | null, emv: number | null}}
 */
export const cifrasCampana = (filas, delPlan = []) => {
  let rechazaron = 0, aceptaron = 0, publicaron = 0, piezas = null, comprometidas = 0, alcance = 0, emv = 0;
  filas.forEach((h, i) => {
    const e = estadoDe(h);
    if (e === 'rechazo') rechazaron++;
    else if (e !== 'invitado') aceptaron++;
    if (e === 'publico') publicaron++;
    const pz = piezasDe(h);
    if (pz.publicadas != null) piezas = (piezas || 0) + pz.publicadas;
    if (e !== 'rechazo') comprometidas += Math.floor(n(delPlan[i])) || pz.comprometidas || 0;
    alcance += n(h.imp);
    emv += n(h.emv);
  });
  return { invitados: filas.length - rechazaron, rechazaron, aceptaron, publicaron, piezas, comprometidas,
    alcance: alcance || null, emv: emv || null };
};

/**
 * 2026-11-17, "Quitar de la campaña" (para quien se agregó por error): por qué NO se puede quitar a un creador, o null
 * si se puede. Solo en una campaña armada en el Radar ('importada': la próxima importación lo volvería a poner) y sin
 * publicaciones de esta campaña ('publicaciones': piezas en `p.top_posts` con esta campaña, o algo medido en su fila:
 * publicó, impresiones o EMV), porque se perderían. Lo comprometido, el estado y el formulario respondido no lo impiden: Deshacer vuelve a
 * crear la fila tal como estaba y las respuestas del formulario no se borran. La base lo vuelve a revisar
 * (RPC `quitar_creador`).
 * @param {{id: string, origen?: string | null}} camp
 * @param {{p: {top_posts?: any[]}, h: FilaCreador & {cid?: unknown}}} fila
 * @returns {'importada' | 'publicaciones' | null}
 */
export const motivoNoQuitar = (camp, { p, h }) => {
  if (camp?.origen !== 'radar') return 'importada';
  if ((p?.top_posts || []).some(t => t?.cid === camp.id)) return 'publicaciones';
  // en una campaña del Radar las piezas de la fila (`pub`) son lo comprometido: lo medido es act, imp y emv
  if (h?.act || n(h?.imp) || n(h?.emv)) return 'publicaciones';
  return null;
};

/**
 * Los creadores de una campaña: quien tiene en su historial (p.hist, como lo deja el adaptador) una
 * participación con el id de la campaña (`cid`). Una participación sin id (datos viejos) cuenta si tiene el
 * mismo nombre y, si las dos lo dicen, el mismo cliente. Ordenados por usuario, para que una fila no salte al
 * cambiarle el estado.
 * @template {{u?: unknown, hist?: any[]}} T
 * @param {readonly T[]} personas
 * @param {{id: string, nombre?: string | null, cliente?: string | null}} camp
 * @returns {{p: T, h: any}[]}
 */
export const creadoresDeCampana = (personas, camp) => personas.flatMap(p => {
  const h = (p.hist || []).find(x => x.cid != null ? x.cid === camp.id
    : x.c === camp.nombre && (!x.cli || !camp.cliente || x.cli === camp.cliente));
  return h ? [{ p, h }] : [];
}).sort((a, b) => String(a.p.u).localeCompare(String(b.p.u), 'es'));

/**
 * Las cifras de una campaña tal como las muestra su vista (S38) y, desde S40, también la lista de Campañas:
 * una sola fuente, los creadores de la campaña (campana_creadores en p.hist) con el estado que les puso el equipo.
 * No usa el resumen del export (campanas.influencers / activos), que cuenta perfiles que no están en la base y no
 * se entera de los estados que se cambian a mano. Desde S56 suma las piezas registradas en el Radar (piezasRegistradas),
 * así la lista, la vista y el panel de Clientes (S58) dicen lo mismo. Desde S87, con `plan` (las filas de `piezas_plan`
 * en memoria), las comprometidas de quien tiene piezas comprometidas son esas (comprometidasPorPlan).
 * @param {readonly {id?: unknown, u?: unknown, hist?: any[], top_posts?: any[]}[]} personas
 * @param {{id: string, nombre?: string | null, cliente?: string | null}} camp
 * @param {readonly {campana_id: string, persona_id: string}[]} [plan]
 */
export const cifrasDeCampana = (personas, camp, plan = []) => {
  const filas = creadoresDeCampana(personas, camp);
  return cifrasConPiezas(cifrasCampana(filas.map(f => f.h), comprometidasPorPlan(filas, plan, camp.id)),
    piezasRegistradas(personas, camp.id), medidosDe(filas));
};

/**
 * S87: cuántas piezas comprometidas (`piezas_plan`) tiene en la campaña cada creador de `filas` (con cualquiera de sus
 * ids, si es una fundida), en el mismo orden; null si no tiene ninguna. Es el segundo argumento de cifrasCampana.
 * @param {readonly {p: {id?: unknown, ids?: readonly unknown[]}}[]} filas
 * @param {readonly {campana_id: string, persona_id: string}[] | null | undefined} plan
 * @param {string} campId
 * @returns {(number | null)[]}
 */
export const comprometidasPorPlan = (filas, plan, campId) => {
  /** @type {Map<string, number>} */
  const por = new Map();
  (plan || []).forEach(f => { if (f.campana_id === campId) por.set(String(f.persona_id), (por.get(String(f.persona_id)) || 0) + 1); });
  return filas.map(({ p }) => {
    const ids = Array.isArray(p.ids) && p.ids.length ? p.ids : [p.id];
    return ids.reduce((/** @type {number} */ a, id) => a + (por.get(String(id)) || 0), 0) || null;
  });
};

/**
 * S61 (H-bug 10): los creadores de la campaña cuya fila del export ya trae piezas publicadas medidas (`pub` > 0, sin
 * `piezas_por_formato`: piezasDe). Sus piezas registradas en el Radar no se suman encima (cifrasConPiezas), porque
 * las cifras del export ya las cuentan.
 * @param {readonly {p: {id?: unknown}, h: any}[]} filas las de creadoresDeCampana
 * @returns {Set<string>}
 */
export const medidosDe = filas => new Set(filas.filter(f => (piezasDe(f.h).publicadas || 0) > 0).map(f => String(f.p.id)));

/**
 * S56: las piezas registradas en el Radar ("Publicaciones" de la campaña) que están en memoria: las de `p.top_posts`
 * con esa campaña (`cid`) y `origen: 'radar'`. Las piezas del export no se cuentan: sus cifras ya vienen en
 * campana_creadores (p.hist), y sumarlas las contaría dos veces.
 * @param {readonly {id?: unknown, top_posts?: any[]}[]} personas
 * @param {string} campId
 * @returns {{persona_id: string, link: string | null, impresiones: number | null, emv: number | null}[]}
 */
export const piezasRegistradas = (personas, campId) => personas.flatMap(p => (p.top_posts || [])
  .filter(t => t?.cid === campId && t.origen === 'radar')
  .map(t => ({ persona_id: String(p.id), link: t.link ?? null, impresiones: t.impresiones ?? null, emv: t.emv_clp ?? null })));

/**
 * Las piezas que muestra Reportes → "Reporte de campaña" (revisión 2026-11-16, #13), de quienes participaron (las filas
 * de creadoresDeCampana): las de esta campaña (`cid`, S58), las sin campaña (las del export) publicadas dentro de su
 * período si lo declara (inclusive), y nunca las de otra campaña, aunque sean del mismo mes o de una homónima de otro
 * cliente. Cada pieza va con el usuario (`u`) de quien la publicó.
 * @template {{u?: unknown, top_posts?: any[]}} T
 * @param {readonly {p: T}[]} filas
 * @param {{id: string, desde?: string | null, hasta?: string | null}} camp
 * @returns {any[]}
 */
export const piezasDelReporte = (filas, camp) => {
  /** @param {any} t */
  const enPeriodo = t => { const f = String(t.fecha || '').slice(0, 10);
    return (!camp.desde || f >= camp.desde) && (!camp.hasta || f <= camp.hasta); };
  return filas.flatMap(({ p }) => (p.top_posts || [])
    .filter(t => t && (t.cid != null ? t.cid === camp.id : enPeriodo(t)))
    .map(t => ({ ...t, u: p.u })));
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
    { paso: 'Despachar los productos', vence: tope(sumarDias(inicio, DIAS_DESPACHO)) },
  ];
};

/* ---------- S84: el lote en la campaña ----------
   La tabla de creadores de la campaña lleva casillas (S83) y una barra: Cambiar estado a…, Asignar a…, Quitar de la
   campaña y Copiar cuentas. Lo puro: los grupos que van a la base (los ids de cada persona fundida) y las frases. */

const milesCL = (/** @type {number} */ x) => Math.round(x).toLocaleString('es-CL');

/**
 * Los grupos para guardar_estado_creadores: por cada elegido que está en la campaña, todos sus ids (una persona
 * fundida tiene una fila por id), en el orden de la tabla. Copias: se pueden cambiar sin tocar a la persona.
 * @param {readonly {p: {id: string, ids?: readonly string[]}}[]} creadores los de creadoresDeCampana
 * @param {Iterable<string>} idsElegidos
 * @returns {string[][]}
 */
export const gruposDeLote = (creadores, idsElegidos) => {
  const elegidos = new Set(idsElegidos);
  return creadores.filter(f => elegidos.has(f.p.id)).map(f => (f.p.ids?.length ? [...f.p.ids] : [f.p.id]));
};

/**
 * La frase del estado en lote: "5 pasaron a «Aceptó»; 2 ya estaban".
 * @param {number} n los que cambiaron @param {EstadoCreador} estado @param {number} [yaEstaban]
 */
export const textoLoteEstado = (n, estado, yaEstaban = 0) => {
  const e = `«${ESTADO_LBL[estado] ?? estado}»`;
  if (!n) return `Ninguno cambió: ${yaEstaban === 1 ? 'ya estaba' : `los ${milesCL(yaEstaban)} ya estaban`} en ${e}`;
  return `${milesCL(n)} ${n === 1 ? 'pasó' : 'pasaron'} a ${e}${yaEstaban
    ? `; ${milesCL(yaEstaban)} ${yaEstaban === 1 ? 'ya estaba' : 'ya estaban'}` : ''}`;
};

/**
 * La frase de "Quitar de la campaña" en lote: cuántos salieron y, de los que no, por qué (con publicaciones en la
 * campaña no se puede: se ofrece cambiarlos a "No aceptó").
 * @param {{quitados: number, conPublicaciones?: number, otros?: number}} o
 */
export const textoLoteQuitar = ({ quitados, conPublicaciones = 0, otros = 0 }) => {
  const partes = [quitados ? `${milesCL(quitados)} ${quitados === 1 ? 'quitado' : 'quitados'} de la campaña` : 'No se quitó ninguno'];
  if (conPublicaciones) partes.push(conPublicaciones === 1 ? '1 tiene publicaciones: cámbialo a «No aceptó»'
    : `${milesCL(conPublicaciones)} tienen publicaciones: cámbialos a «No aceptó»`);
  if (otros) partes.push(`${milesCL(otros)} ${otros === 1 ? 'no se pudo quitar' : 'no se pudieron quitar'}: vuelve a intentarlo`);
  return partes.join('. ');
};

/**
 * BUG-5 (S117): Deshacer "Quitar" en lote cuando la red falló con algunos: la nota del Deshacer, el aviso de la entrada
 * nueva que los trae y cómo se nombra esa entrada en el botón Deshacer.
 * @param {number} n los que no volvieron
 * @returns {{nota: string, aviso: string, que: string}}
 */
export const textosNoVolvieron = n => ({
  nota: n === 1 ? '1 no volvió: falló la conexión. Deshacer lo vuelve a intentar.'
    : `${milesCL(n)} no volvieron: falló la conexión. Deshacer los vuelve a intentar.`,
  aviso: `${milesCL(n)} ${n === 1 ? 'sigue' : 'siguen'} fuera de la campaña: falló la conexión`,
  que: `${milesCL(n)} ${n === 1 ? 'quitado' : 'quitados'} de la campaña`,
});

/**
 * Lo que dice Deshacer cuando no volvió a algunos porque otra persona los cambió después ('' si no hubo).
 * @param {number} n
 */
export const textoCambiadosDespues = n => !n ? ''
  : n === 1 ? '1 lo cambió otra persona después: queda como lo dejó.'
    : `${milesCL(n)} los cambió otra persona después: quedan como los dejó.`;

/**
 * Pulido v5: quitar a un creador de la campaña se lleva sus piezas comprometidas y Deshacer las vuelve a crear. Si el
 * creador volvió pero ellas no (la base no las aceptó), esto lo dice. '' si volvieron todas.
 * @param {number} n cuántos volvieron sin su plan
 */
export const textoSinPlan = n => !n ? ''
  : n === 1 ? 'Volvió sin sus piezas comprometidas: ármalas de nuevo.'
    : `${milesCL(n)} volvieron sin sus piezas comprometidas: ármalas de nuevo.`;
