// S93 · El tablero de la campaña (solo en B): lo puro. La campaña vista como columnas, una por estado de ESTADOS
// (Invitado, Aceptó, Publicó, No aceptó), con una tarjeta por creador: usuario, red, tarifa (o canje), la fecha que
// importa (la próxima pieza comprometida pendiente, S87, o la de la última publicada) y el responsable (S84). Además, a
// qué columna lleva cada tecla al mover una tarjeta con el teclado y las frases que oye el lector de pantalla. El DOM,
// arrastrar y soltar y los guardados están en vistas/tablero.js.
import { ESTADOS, ESTADO_LBL, estadoDe } from './seguimiento.js';
import { respuestaFormulario } from './formulario.js';
import { responsableDeCreador } from './responsables.js';
import { planDeCreador, estadoPlan } from './plan.js';

/** @typedef {import('./seguimiento.js').EstadoCreador} EstadoCreador */
/**
 * @typedef {{pid: string, usuario: string, red: string | null, tarifa: number | null, canje: number | null,
 *   proximaFecha: string | null, fechaTipo: 'proxima' | 'publicada' | null, vencida: boolean,
 *   responsable: string | null, formulario: 'si' | 'no' | null}} Tarjeta
 * @typedef {{estado: EstadoCreador, titulo: string, n: number, tarjetas: Tarjeta[]}} Columna
 */

/** Cómo se ve la lista de creadores de una campaña: la tabla de siempre o el tablero. */
export const MODOS_CAMPANA = /** @type {const} */ (['tabla', 'tablero']);
/**
 * El modo guardado en el aparato, si es uno válido; si no, la tabla.
 * @param {unknown} v @returns {'tabla' | 'tablero'}
 */
export const modoCampana = v => (v === 'tablero' ? 'tablero' : 'tabla');

/** @param {unknown} v */
const positivo = v => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : null; };
/** @param {unknown} u */
const arroba = u => '@' + String(u ?? '').trim().replace(/^@+/, '');

/**
 * La fecha de la tarjeta: la primera pieza comprometida pendiente con fecha (vencida si ya pasó); si no queda ninguna
 * pendiente, la de la última publicada (del plan o, sin plan, la última pieza de esta campaña en `top_posts`).
 * @param {readonly any[]} plan @param {any} p @param {string} cid @param {string} hoy
 * @returns {{proximaFecha: string | null, fechaTipo: 'proxima' | 'publicada' | null, vencida: boolean}}
 */
const fechaDe = (plan, p, cid, hoy) => {
  const suyas = planDeCreador(plan, p, cid);
  const pendiente = suyas.find(f => f.fecha && estadoPlan(f, hoy) !== 'publicada');
  if (pendiente) return { proximaFecha: String(pendiente.fecha), fechaTipo: 'proxima', vencida: estadoPlan(pendiente, hoy) === 'vencida' };
  const publicadas = [
    ...suyas.filter(f => f.fecha && estadoPlan(f, hoy) === 'publicada').map(f => String(f.fecha)),
    ...(p.top_posts || []).filter((/** @type {any} */ t) => t?.cid === cid && t.fecha).map((/** @type {any} */ t) => String(t.fecha).slice(0, 10)),
  ].sort();
  const ultima = publicadas[publicadas.length - 1];
  return ultima ? { proximaFecha: ultima, fechaTipo: 'publicada', vencida: false } : { proximaFecha: null, fechaTipo: null, vencida: false };
};

/**
 * La tarjeta de un creador de la campaña.
 * @param {{p: any, h: any}} f @param {readonly any[]} plan @param {string} hoy @returns {Tarjeta}
 */
const tarjetaDe = ({ p, h }, plan, hoy) => {
  const redes = Array.isArray(h?.redes_seguir) && h.redes_seguir.length ? h.redes_seguir
    : Array.isArray(p.redes) && p.redes.length ? p.redes : [];
  const tarifa = positivo(p.contacto?.tarifa);
  const r = respuestaFormulario(h);
  return {
    pid: String(p.id), usuario: String(p.u ?? ''), red: redes[0] ?? null,
    tarifa, canje: tarifa == null ? positivo(h?.canje) : null,
    ...fechaDe(plan, p, String(h?.cid ?? ''), hoy),
    responsable: responsableDeCreador(h), formulario: r ? (r.acepta ? 'si' : 'no') : null,
  };
};

/**
 * Las columnas del tablero, en el orden de ESTADOS, cada una con sus tarjetas en el orden en que llegan los creadores
 * (creadoresDeCampana los ordena por usuario: una tarjeta no salta al moverla).
 * @param {readonly {p: any, h: any}[]} creadores los de creadoresDeCampana (o los visibles, con "Solo los míos")
 * @param {{plan?: readonly any[] | null, hoy: string}} o `plan`: las filas de piezas_plan en memoria
 * @returns {Columna[]}
 */
export const columnasTablero = (creadores, { plan, hoy }) => ESTADOS.map(estado => {
  const tarjetas = creadores.filter(f => estadoDe(f.h) === estado).map(f => tarjetaDe(f, plan || [], hoy));
  return { estado, titulo: ESTADO_LBL[estado], n: tarjetas.length, tarjetas };
});

/**
 * Los ids en el orden del tablero, columna por columna: el orden de la selección (Shift + clic, Ctrl/⌘ A) cuando se ve
 * el tablero.
 * @param {readonly {p: {id: unknown}, h: any}[]} creadores @returns {string[]}
 */
export const idsPorColumna = creadores => ESTADOS.flatMap(e => creadores.filter(f => estadoDe(f.h) === e).map(f => String(f.p.id)));

/**
 * A qué columna lleva una tecla con la tarjeta levantada: ← y → la de al lado (sin dar la vuelta), Inicio y Fin la
 * primera y la última. null si la tecla no mueve o ya está ahí.
 * @param {EstadoCreador} columna @param {string} tecla el `key` del evento
 * @returns {EstadoCreador | null}
 */
export const destinoPorTecla = (columna, tecla) => {
  const i = ESTADOS.indexOf(columna);
  if (i < 0) return null;
  const j = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: ESTADOS.length - 1 }[tecla];
  return j === undefined || j === i || j < 0 || j >= ESTADOS.length ? null : ESTADOS[j];
};

/** @param {EstadoCreador} e */
const col = e => `«${ESTADO_LBL[e] ?? e}»`;
/**
 * Lo que dice el aviso (y el lector de pantalla) al soltar: "Moviste a @ana a «Aceptó»", o cuántos.
 * @param {number} n @param {EstadoCreador} estado @param {unknown} [usuario] con uno solo, a quién
 */
export const textoMovido = (n, estado, usuario) => {
  if (n === 1 && usuario != null && String(usuario).trim()) return `Moviste a ${arroba(usuario)} a ${col(estado)}`;
  return `Moviste ${Math.round(n).toLocaleString('es-CL')} ${n === 1 ? 'creador' : 'creadores'} a ${col(estado)}`;
};
/** Al levantar una tarjeta con Espacio. @param {unknown} usuario @param {EstadoCreador} estado */
export const textoLevantada = (usuario, estado) =>
  `Levantaste la tarjeta de ${arroba(usuario)}, en ${col(estado)}. Muévela con ← → y suéltala con Espacio. Esc cancela.`;
/** Al pasar a otra columna con la tarjeta levantada. @param {EstadoCreador} estado */
export const textoSobre = estado => `Sobre ${col(estado)}, columna ${ESTADOS.indexOf(estado) + 1} de ${ESTADOS.length}`;
/** Al cancelar con Esc (o soltar donde estaba). @param {unknown} usuario @param {EstadoCreador} estado */
export const textoCancelado = (usuario, estado) => `${arroba(usuario)} sigue en ${col(estado)}`;
