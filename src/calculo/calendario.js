// El calendario mensual de campañas (S32): qué barras van en qué columnas. Lógica pura: las campañas, las
// alertas y la fecha de hoy llegan por parámetro; el mes se nombra como {anio, mes} con el mes de 1 a 12.
// Las fechas son texto ISO (AAAA-MM-DD) y el día de la semana se calcula en UTC: así el cambio de hora de
// Chile no corre ningún día.
import { estadoPropio, estaArchivada } from './campanas.js';

/** @typedef {{anio: number, mes: number}} Mes */
/**
 * @typedef {{id: string, nombre?: string | null, cliente?: string | null, tipo?: string | null,
 *   desde?: string | null, hasta?: string | null}} CampCal
 */
/** @typedef {{dia: number, iso: string, finde: boolean, dow: number}} DiaCal dow: 0 = domingo */
/**
 * @typedef {{id: string, nombre: string, cliente: string | null, ini: number, fin: number, sigueAntes: boolean,
 *   sigueDespues: boolean, estado: import('./campanas.js').EstadoPropio, alerta: boolean,
 *   marcas: {dia: number, tipo: import('./alertas.js').TipoAlerta, texto: string}[]}} FilaCal
 */

export const MESES = Object.freeze(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre']);
export const DIAS_SEMANA = Object.freeze(['do', 'lu', 'ma', 'mi', 'ju', 'vi', 'sá']);

const dos = n => String(n).padStart(2, '0');   // el formato ISO del mes y el día, no una numeración decorativa
const isoDe = (anio, mes, dia) => `${anio}-${dos(mes)}-${dos(dia)}`;

/** El mes de una fecha ISO. @param {string} iso @returns {Mes} */
export const mesDe = iso => ({ anio: Number(iso.slice(0, 4)), mes: Number(iso.slice(5, 7)) });

/** El mes `n` meses después (o antes, con n negativo). @param {Mes} m @param {number} n @returns {Mes} */
export const mesMas = ({ anio, mes }, n) => {
  const t = anio * 12 + (mes - 1) + n;
  return { anio: Math.floor(t / 12), mes: (t % 12 + 12) % 12 + 1 };
};

/** "octubre 2026" @param {Mes} m */
export const nombreMes = ({ anio, mes }) => `${MESES[mes - 1]} ${anio}`;

/**
 * Los días de un mes, con su fecha ISO, su día de la semana y si es fin de semana.
 * @param {Mes} m
 * @returns {DiaCal[]}
 */
export const diasDelMes = ({ anio, mes }) => {
  const n = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => {
    const dia = i + 1, dow = new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay();
    return { dia, iso: isoDe(anio, mes, dia), finde: dow === 0 || dow === 6, dow };
  });
};

/**
 * Una fila por campaña que pasa por el mes (sin pools ni campañas sin fecha de inicio), ordenadas por
 * inicio. `ini` y `fin` son días del mes (1..n) ya recortados al mes; `sigueAntes` y `sigueDespues`
 * dicen si la barra viene de antes o sigue después. Una campaña sin término sigue hasta el final del mes.
 * Las alertas de la campaña cuyo día cae en el mes quedan como marcas; `alerta` dice si tiene alguna
 * (de cualquier fecha), para pintarla en rojo.
 * @param {{campanas: CampCal[], alertas?: import('./alertas.js').Alerta[], mes: Mes, hoy: string}} entrada
 * @returns {FilaCal[]}
 */
export const filasCalendario = ({ campanas, alertas = [], mes, hoy }) => {
  const dias = diasDelMes(mes);
  const primero = dias[0].iso, ultimo = dias[dias.length - 1].iso;
  const diaDe = iso => Number(iso.slice(8, 10));
  const enMes = iso => iso >= primero && iso <= ultimo;
  // El primer filtro deja solo las que tienen `desde`.
  return /** @type {(CampCal & {desde: string})[]} */ (campanas
    .filter(c => c.tipo !== 'pool_scouting' && c.desde && !estaArchivada(c)))   // S68: sin las archivadas
    .filter(c => c.desde <= ultimo && (!c.hasta || c.hasta >= primero))
    .sort((a, b) => a.desde.localeCompare(b.desde) || String(a.nombre || '').localeCompare(String(b.nombre || '')))
    .map(c => {
      const mias = alertas.filter(a => a.campanaId === c.id);
      return {
        id: c.id, nombre: c.nombre || c.id, cliente: c.cliente || null,
        ini: c.desde < primero ? 1 : diaDe(c.desde),
        fin: !c.hasta || c.hasta > ultimo ? dias.length : diaDe(c.hasta),
        sigueAntes: c.desde < primero,
        sigueDespues: !c.hasta || c.hasta > ultimo,
        estado: estadoPropio(c, hoy),
        alerta: mias.length > 0,
        marcas: mias.filter(a => enMes(a.fecha)).map(a => ({ dia: diaDe(a.fecha), tipo: a.tipo, texto: a.texto })),
      };
    });
};
