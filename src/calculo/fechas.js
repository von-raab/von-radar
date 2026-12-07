// La fecha y la hora de Chile, en un solo lugar (PT-1, S116). Todo el Radar piensa en la hora de America/Santiago,
// cualquiera sea la zona del aparato: toISOString() a secas da la fecha UTC (en Chile, después de las 21:00 o las 20:00
// ya es mañana) y la fecha del aparato cambia de día a otra hora en un computador de viaje o en UTC (S108, C6).
// Chile cambia la hora dos veces al año: el primer sábado de abril a las 24:00 vuelve a las 23:00 (UTC−3 → UTC−4) y
// el primer sábado de septiembre a las 24:00 salta a la 01:00 (UTC−4 → UTC−3). Intl sabe cuándo; aquí solo se le
// pregunta. Lo que se guarda no cambia: fechas AAAA-MM-DD e instantes ISO.
//
// Antes había 7 copias de "sumar días" con 4 nombres, 3 formateadores y 2 desfases con signo opuesto, y cada arreglo
// de fechas dejaba otros lugares mal (BUG-11, BUG-12). src/revisiones/una-sola-hora-de-chile.test.js falla si vuelve
// a aparecer otra. Las Edge Functions (Deno) no importan src/: la captura tiene la suya en supabase/functions/.

/** La zona de Chile. */
export const ZONA_CHILE = 'America/Santiago';

const PARTES = new Intl.DateTimeFormat('en-US', { timeZone: ZONA_CHILE, hourCycle: 'h23', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' });
const FECHA = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_CHILE, year: 'numeric', month: '2-digit', day: '2-digit' });
const DIA_MS = 86400000;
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
 * @returns {{fecha: string, h: number, mi: number, dia: number}}
 */
export const partesChile = t => {
  const p = leer(t);
  return { fecha: `${p.year}-${p.month}-${p.day}`, h: +p.hour % 24, mi: +p.minute,
    dia: DIAS_SEMANA[/** @type {keyof typeof DIAS_SEMANA} */ (p.weekday)] ?? 0 };
};

/**
 * La fecha de hoy en Chile (o la de `ahora`), cualquiera sea la zona del aparato.
 * @param {Date | number} [ahora]
 * @returns {string} AAAA-MM-DD
 */
export const hoyChile = (ahora = new Date()) => FECHA.format(ahora);

/**
 * La fecha de Chile (AAAA-MM-DD) de un instante (un timestamptz de la base o un Date). Sin instante, o con uno que no
 * se lee, null.
 * @param {string | Date | null | undefined} iso
 * @returns {string | null}
 */
export const diaDeChile = iso => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : FECHA.format(d);
};

/**
 * AAAA-MM-DD + n días de calendario (con n negativo, hacia atrás). Es aritmética de fechas: no hay horas ni cambios
 * de hora de por medio.
 * @param {string} iso AAAA-MM-DD
 * @param {number} n
 * @returns {string} AAAA-MM-DD
 */
export const sumarDias = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/**
 * El instante de una hora de Chile: "2026-11-19 a las 9:00 de Chile" → el Date de ese momento. Las dos noches del
 * cambio: en abril, una hora que pasa dos veces (23:00 a 23:59 del sábado) es la primera (UTC−3); en septiembre, una
 * que no existe (00:00 a 00:59 del domingo) se corre hacia adelante (00:30 → 01:30, UTC−3). Así la medianoche de un
 * día es siempre el comienzo de ese día en Chile (BUG-11, BUG-12).
 * @param {string} fecha AAAA-MM-DD
 * @param {number} h
 * @param {number} [mi]
 * @returns {Date}
 */
export const instanteChile = (fecha, h, mi = 0) => {
  const [y, m, d] = fecha.split('-').map(Number);
  const reloj = Date.UTC(y, m - 1, d, h, mi);
  // Chile cambia de hora a lo más una vez en un día: el desfase de medio día antes y el de medio día después son los
  // dos posibles. Vale el que, puesto, da el mismo desfase; si valen los dos, el más temprano; si ninguno (el hueco
  // de septiembre), el de antes, que deja la hora corrida hacia adelante.
  const antes = desfase(reloj - DIA_MS / 2), despues = desfase(reloj + DIA_MS / 2);
  const validos = [antes, despues].map(o => reloj - o * 60000).filter(t => reloj - desfase(t) * 60000 === t);
  return new Date(validos.length ? Math.min(...validos) : reloj - antes * 60000);
};

/** AAAA-MM-DD si esa fecha existe en el calendario (sin 31 de febrero ni mes 13). @param {number} y @param {number} m @param {number} d */
const fechaValida = (y, m, d) => {
  const iso = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return m >= 1 && m <= 12 && d >= 1 && new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === iso ? iso : null;
};

/**
 * UX-14 (S117): una fecha escrita de cualquiera de las formas que guardó el Radar, como AAAA-MM-DD, para mostrarla con
 * fechaTxt ("30 de noviembre"): AAAA-MM-DD tal cual; un instante (un timestamptz), su día en Chile; "30-11-2026" o
 * "3/1/2026" (día, mes y año, como escribía toLocaleDateString de es-CL, así quedaron las noticias). Lo demás, null.
 * @param {string | null | undefined} v
 * @returns {string | null}
 */
export const fechaComoISO = v => {
  const t = String(v ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return fechaValida(+m[1], +m[2], +m[3]);
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) return diaDeChile(t);
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(t);
  return m ? fechaValida(+m[3], +m[2], +m[1]) : null;
};
