// Recordatorios (S89): lo puro. Un recordatorio es personal y es sobre una ficha (un creador, una campaña o una
// propuesta); `para` es el instante en que aparece (timestamptz de la base, en ISO) y `pospuesto` cuántas veces se
// corrió. Todo se piensa en la hora de Chile (America/Santiago, con Intl): "mañana a las 9:00" es a las 9:00 de Chile,
// también los días en que cambia la hora (primer domingo de abril y de septiembre). "Ahora" llega por parámetro.
import { diasEntre } from './alertas.js';

/**
 * @typedef {{id: number | string, owner?: string | null, persona_id?: string | null, campana_id?: string | null,
 *   propuesta_id?: number | string | null, texto?: string | null, para: string, pospuesto?: number | null,
 *   hecho_en?: string | null}} Recordatorio
 * @typedef {'persona' | 'campana' | 'propuesta'} TipoFicha
 * @typedef {{tipo: TipoFicha, id: string | number, ids?: readonly (string | number)[] | null}} Ficha
 * @typedef {'tarde' | 'manana' | 'tres' | 'lunes' | 'elegir' | 'hora'} ClaveOpcion
 * @typedef {{clave: ClaveOpcion, texto: string, para: string | null}} Opcion
 * @typedef {'vencido' | 'hoy' | 'proximo' | 'hecho'} EstadoRecordatorio
 */

export const ZONA = 'America/Santiago';
/** El largo máximo del texto (la base lo revisa). */
export const TEXTO_MAX = 280;
/** La hora de "mañana", "en 3 días" y "el lunes". */
export const HORA_MANANA = 9;
/** La hora de "esta tarde", que se ofrece solo antes de las 17:00. */
export const HORA_TARDE = 18;
const TARDE_HASTA = 17;

const PARTES = new Intl.DateTimeFormat('en-US', { timeZone: ZONA, hourCycle: 'h23', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' });
const DIAS_SEMANA = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
/** @param {Date | number} t */
const leer = t => {
  /** @type {Record<string, string>} */
  const p = {};
  PARTES.formatToParts(t).forEach(x => { p[x.type] = x.value; });
  return p;
};
/** Los minutos que Chile va adelante de UTC en ese instante (−180 en verano, −240 en invierno). @param {number} t */
const desfase = t => {
  const p = leer(t);
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(t / 1000) * 1000) / 60000;
};

/**
 * La fecha (AAAA-MM-DD), la hora, los minutos y el día de la semana (0 = domingo) de un instante, en Chile.
 * @param {Date | number} t
 */
export const partesChile = t => {
  const p = leer(t);
  return { fecha: `${p.year}-${p.month}-${p.day}`, h: +p.hour % 24, mi: +p.minute, dia: DIAS_SEMANA[/** @type {keyof typeof DIAS_SEMANA} */ (p.weekday)] ?? 0 };
};

/**
 * El instante de una hora de Chile: "2026-11-19 a las 9:00 de Chile" → el Date de ese momento.
 * @param {string} fecha AAAA-MM-DD @param {number} h @param {number} [mi]
 * @returns {Date}
 */
export const instanteChile = (fecha, h, mi = 0) => {
  const [y, m, d] = fecha.split('-').map(Number);
  const reloj = Date.UTC(y, m - 1, d, h, mi);
  // dos vueltas: el desfase de la hora pedida puede no ser el de la hora UTC con los mismos números (el día del cambio)
  const t1 = reloj - desfase(reloj) * 60000;
  return new Date(reloj - desfase(t1) * 60000);
};

/** @param {string} fecha AAAA-MM-DD @param {number} n */
const sumarDias = (fecha, n) => {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/** El próximo lunes después de hoy (un lunes, el de la otra semana). @param {string} fecha @param {number} dia */
const lunesDesde = (fecha, dia) => sumarDias(fecha, ((8 - dia) % 7) || 7);
/** @param {string} fecha @param {number} h */
const a = (fecha, h) => instanteChile(fecha, h).toISOString();

/**
 * Las opciones de "Recordarme": esta tarde a las 18:00 (si es antes de las 17:00), mañana a las 9:00, en 3 días (a
 * las 9:00), el lunes a las 9:00 (si no es mañana) y "Elegir fecha y hora…" (sin instante: lo eligen los campos).
 * @param {Date | number} ahora
 * @returns {Opcion[]}
 */
export const opcionesRecordar = ahora => {
  const { fecha, h, dia } = partesChile(ahora);
  const manana = sumarDias(fecha, 1), lunes = lunesDesde(fecha, dia);
  /** @type {Opcion[]} */
  const o = [];
  if (h < TARDE_HASTA) o.push({ clave: 'tarde', texto: 'Esta tarde (18:00)', para: a(fecha, HORA_TARDE) });
  o.push({ clave: 'manana', texto: 'Mañana a las 9:00', para: a(manana, HORA_MANANA) });
  o.push({ clave: 'tres', texto: 'En 3 días', para: a(sumarDias(fecha, 3), HORA_MANANA) });
  if (lunes !== manana) o.push({ clave: 'lunes', texto: 'El lunes a las 9:00', para: a(lunes, HORA_MANANA) });
  o.push({ clave: 'elegir', texto: 'Elegir fecha y hora…', para: null });
  return o;
};

/**
 * Las opciones de "Posponer": en 1 hora, mañana a las 9:00, en 3 días y el lunes (si no es mañana).
 * @param {Date | number} ahora
 * @returns {Opcion[]}
 */
export const opcionesPosponer = ahora => {
  const t = typeof ahora === 'number' ? ahora : ahora.getTime();
  return [{ clave: /** @type {ClaveOpcion} */ ('hora'), texto: '1 hora', para: new Date(t + 3600000).toISOString() },
    ...opcionesRecordar(ahora).filter(x => x.clave !== 'tarde' && x.clave !== 'elegir')];
};

/**
 * Lo que cambia al posponer: el nuevo `para` y una vez más en `pospuesto`. `opcion` es la clave de opcionesPosponer
 * o un instante elegido a mano (`{para}`). Una clave que no existe: null.
 * @param {Pick<Recordatorio, 'pospuesto'>} rec @param {string | {para: string}} opcion @param {Date | number} ahora
 * @returns {{para: string, pospuesto: number} | null}
 */
export const posponer = (rec, opcion, ahora) => {
  const para = typeof opcion === 'string' ? opcionesPosponer(ahora).find(x => x.clave === opcion)?.para : opcion?.para;
  return para ? { para, pospuesto: (Number(rec.pospuesto) || 0) + 1 } : null;
};

/**
 * hecho (tiene hecho_en), vencido (era para un día anterior), hoy o próximo: por el día de Chile.
 * @param {Pick<Recordatorio, 'para' | 'hecho_en'>} rec @param {Date | number} ahora
 * @returns {EstadoRecordatorio}
 */
export const estadoRecordatorio = (rec, ahora) => {
  if (rec.hecho_en) return 'hecho';
  const d = diasEntre(partesChile(ahora).fecha, partesChile(new Date(rec.para)).fecha);
  return d < 0 ? 'vencido' : d === 0 ? 'hoy' : 'proximo';
};

/** Los sin hacer. @template {Pick<Recordatorio, 'hecho_en'>} R @param {readonly R[]} lista @returns {R[]} */
export const sinHacer = lista => lista.filter(r => !r.hecho_en);

/** Cuántos sin hacer se pospusieron al menos una vez (el chip de Mi día). @param {readonly Recordatorio[]} lista */
export const contarPospuestos = lista => sinHacer(lista).filter(r => (Number(r.pospuesto) || 0) >= 1).length;

/** "pospuesto 1 vez", "pospuesto 3 veces"; sin posponer, ''. @param {number | null | undefined} n */
export const pospuestoTxt = n => (!n ? '' : `pospuesto ${n} ${n === 1 ? 'vez' : 'veces'}`);
/** "1 pospuesto", "3 pospuestos". @param {number} n */
export const pospuestosTxt = n => `${n} ${n === 1 ? 'pospuesto' : 'pospuestos'}`;

const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
/** "9:00", "18:30". @param {number} h @param {number} mi */
const horaTxt = (h, mi) => `${h}:${String(mi).padStart(2, '0')}`;
/**
 * Cuándo, en palabras y con la hora de Chile: "hoy 18:00", "mañana 9:00", "ayer 9:30", "el lunes 9:00" (en la semana
 * que viene) o "el 2 dic 9:00".
 * @param {string} para @param {Date | number} ahora
 */
export const cuandoRecordatorio = (para, ahora) => {
  const p = partesChile(new Date(para));
  const d = diasEntre(partesChile(ahora).fecha, p.fecha);
  const hora = horaTxt(p.h, p.mi);
  if (d === 0) return `hoy ${hora}`;
  if (d === 1) return `mañana ${hora}`;
  if (d === -1) return `ayer ${hora}`;
  if (d > 1 && d < 7) return `el ${SEMANA[p.dia]} ${hora}`;
  const [, m, dd] = p.fecha.split('-').map(Number);
  return `el ${dd} ${MESES[m - 1]} ${hora}`;
};

/**
 * La fecha y la hora de Chile de un instante, para los campos de "Elegir fecha y hora…".
 * @param {string} para
 */
export const camposDe = para => {
  const p = partesChile(new Date(para));
  return { fecha: p.fecha, hora: `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}` };
};

/**
 * El instante (ISO) de una fecha y una hora de Chile escritas en los campos. Sin hora, a las 9:00. Sin fecha válida, null.
 * @param {string} fecha AAAA-MM-DD @param {string} hora HH:MM
 * @returns {string | null}
 */
export const instanteDeCampos = (fecha, hora) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return null;
  const [h, mi] = (hora || '09:00').split(':').map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(mi) || h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return instanteChile(fecha, h, mi).toISOString();
};

/**
 * De qué ficha es un recordatorio.
 * @param {Pick<Recordatorio, 'persona_id' | 'campana_id' | 'propuesta_id'>} r
 * @returns {{tipo: TipoFicha, id: string | number}}
 */
export const fichaDe = r => (r.persona_id != null ? { tipo: 'persona', id: r.persona_id }
  : r.campana_id != null ? { tipo: 'campana', id: r.campana_id } : { tipo: 'propuesta', id: /** @type {string | number} */ (r.propuesta_id) });

const COLUMNA = { persona: 'persona_id', campana: 'campana_id', propuesta: 'propuesta_id' };
/**
 * Los sin hacer de una ficha, del más cercano al más lejano. Un creador fundido (`ids`) junta los de todas sus filas.
 * @template {Recordatorio} R
 * @param {readonly R[]} lista @param {Ficha} ficha
 * @returns {R[]}
 */
export const recordatoriosDe = (lista, { tipo, id, ids }) => {
  const col = /** @type {'persona_id' | 'campana_id' | 'propuesta_id'} */ (COLUMNA[tipo]);
  const suyos = new Set([id, ...(ids || [])].map(String));
  return sinHacer(lista).filter(r => r[col] != null && suyos.has(String(r[col])))
    .sort((x, y) => (Date.parse(x.para) || 0) - (Date.parse(y.para) || 0) || String(x.id).localeCompare(String(y.id)));
};

const VERBO = { crear: 'creado', posponer: 'pospuesto', hecho: 'marcado como hecho' };
/**
 * Cómo se nombra en el historial de Deshacer ("Deshacer: recordatorio «Escribirle» pospuesto").
 * @param {'crear' | 'posponer' | 'hecho'} accion @param {Pick<Recordatorio, 'texto'>} rec @param {string} [sobre]
 */
export const queRecordatorio = (accion, rec, sobre = '') => {
  const t = String(rec?.texto ?? '').trim();
  return `recordatorio ${t ? `«${t}» ` : sobre ? `sobre ${sobre} ` : ''}${VERBO[accion]}`;
};

/**
 * ¿Es la tecla H de "Recordarme" (con una ficha abierta)? Sin Ctrl, ⌘ ni Alt, fuera de un campo de texto y sin un
 * diálogo abierto encima (la paleta, la ayuda, el mismo "Recordarme").
 * @param {{key: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean}} tecla
 * @param {{enCampo: boolean, conDialogo: boolean}} donde
 */
export const esTeclaRecordar = (tecla, { enCampo, conDialogo }) =>
  (tecla.key === 'h' || tecla.key === 'H') && !tecla.ctrlKey && !tecla.metaKey && !tecla.altKey && !enCampo && !conDialogo;

const SEMANA_CORTA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
/** "jue 19 nov": el día de un instante, en Chile (al lado de cada opción de "Recordarme"). @param {string} para */
export const diaCorto = para => {
  const p = partesChile(new Date(para));
  const [, m, d] = p.fecha.split('-').map(Number);
  return `${SEMANA_CORTA[p.dia]} ${d} ${MESES[m - 1]}`;
};
