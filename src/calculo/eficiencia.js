// Eficiencia (S33, solo admin, solo en B): lo que hizo cada persona del equipo por semana y lo que cargó el
// importador en un período. Lógica pura: recibe las filas de `actividad` (sesiones y vistas), las campañas y
// propuestas creadas en el Radar, la lista de miembros y las filas de `importaciones`, y devuelve conteos. Nada de
// acá toca el DOM ni la red; las fechas que recibe son ISO y las semanas se cortan a la medianoche local del lunes.

/** Las cifras que se cuentan por persona y por semana: [clave, etiqueta]. */
export const METRICAS = /** @type {const} */ ([
  ['sesiones', 'Sesiones'], ['vistas', 'Vistas'], ['campanas', 'Campañas creadas'], ['propuestas', 'Propuestas creadas'],
]);

/** @typedef {{sesiones: number, vistas: number, campanas: number, propuestas: number}} Cifras */
/** @typedef {{inicio: Date, clave: string, etiqueta: string}} Semana */

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIA_MS = 86_400_000;

/** @returns {Cifras} */
const cifrasVacias = () => ({ sesiones: 0, vistas: 0, campanas: 0, propuestas: 0 });

const claveLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * La medianoche local del lunes de la semana en que cae una fecha.
 * @param {Date} fecha
 * @returns {Date}
 */
export const inicioSemana = fecha => {
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};

/**
 * Las semanas (lunes a domingo) que cubren un rango, de la más vieja a la más nueva. Sin `desde` se parte
 * `maximo` semanas antes de `hasta`. Nunca más de `maximo` semanas: si el rango es más largo, se quedan las últimas.
 * @param {{desde?: string | Date | null, hasta?: Date, maximo?: number}} [rango]
 * @returns {Semana[]}
 */
export const semanasDe = ({ desde = null, hasta = new Date(), maximo = 13 } = {}) => {
  const fin = inicioSemana(hasta);
  let ini = desde ? inicioSemana(new Date(desde)) : new Date(fin.getTime() - (maximo - 1) * 7 * DIA_MS);
  if (Number.isNaN(ini.getTime()) || ini > fin) ini = fin;
  const semanas = [];
  for (let d = ini; d <= fin; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
    semanas.push({ inicio: d, clave: claveLocal(d), etiqueta: `${d.getDate()} ${MES[d.getMonth()]}` });
  }
  return semanas.slice(-maximo);
};

/**
 * Qué hizo cada persona del equipo en cada semana. Cada fila de `actividad` suma a la semana de su `creado`;
 * cada campaña y propuesta, a la de su `created_at`. Lo que cae fuera de las semanas pedidas no se cuenta. La
 * actividad de alguien que ya no está en `miembros` (o que todavía no tiene cuenta) va en una fila "Ya no está en
 * el equipo", solo si hay algo que contar.
 * @param {{
 *   actividad: {user_id: string | null, tipo: string, creado: string}[],
 *   campanas: {created_by: string | null, created_at: string}[],
 *   propuestas: {owner: string | null, created_at: string}[],
 *   miembros: {user_id: string | null, email: string, nombre: string | null, rol?: string}[],
 *   semanas: Semana[],
 * }} datos
 * @returns {{user_id: string | null, nombre: string, email: string, rol: string, total: Cifras, semanas: Cifras[]}[]}
 */
export const usoPorPersona = ({ actividad, campanas, propuestas, miembros, semanas }) => {
  const indice = new Map(semanas.map((s, i) => [s.clave, i]));
  /** @type {Map<string, {user_id: string | null, nombre: string, email: string, rol: string, total: Cifras, semanas: Cifras[]}>} */
  const filas = new Map();
  /**
   * @param {string | null} uid
   * @param {{nombre: string | null, email: string, rol?: string} | null} [datos]
   */
  const filaDe = (uid, datos = null) => {
    const k = uid || '';
    if (!filas.has(k)) {
      filas.set(k, { user_id: uid || null, nombre: datos?.nombre || datos?.email || 'Ya no está en el equipo',
        email: datos?.email || '', rol: datos?.rol || '', total: cifrasVacias(), semanas: semanas.map(cifrasVacias) });
    }
    return /** @type {NonNullable<ReturnType<typeof filas.get>>} */ (filas.get(k));
  };
  for (const m of miembros || []) if (m.user_id) filaDe(m.user_id, m);
  // Sin autor (user_id null) es el importador o algo anterior a S19: no es de nadie y no se cuenta.
  const sumar = (uid, iso, cifra) => {
    if (!uid || !iso) return;
    const i = indice.get(claveLocal(inicioSemana(new Date(iso))));
    if (i === undefined) return;
    const f = filaDe(filas.has(uid) ? uid : null);
    f.semanas[i][cifra]++;
    f.total[cifra]++;
  };
  for (const a of actividad || []) {
    if (a.tipo === 'sesion') sumar(a.user_id, a.creado, 'sesiones');
    else if (a.tipo === 'vista') sumar(a.user_id, a.creado, 'vistas');
  }
  for (const c of campanas || []) sumar(c.created_by, c.created_at, 'campanas');
  for (const p of propuestas || []) sumar(p.owner, p.created_at, 'propuestas');
  const lista = [...filas.values()];
  const otros = lista.find(f => !f.user_id);
  const total = f => f.total.sesiones + f.total.vistas + f.total.campanas + f.total.propuestas;
  return lista.filter(f => f.user_id).sort((a, b) => total(b) - total(a) || a.nombre.localeCompare(b.nombre, 'es'))
    .concat(otros && total(otros) ? [otros] : []);
};

/**
 * Los segundos que duró una corrida (fin - inicio), nunca negativos.
 * @param {{inicio: string, fin: string}} c
 */
export const duracionSeg = c => Math.max(0, Math.round((Date.parse(c.fin) - Date.parse(c.inicio)) / 1000)) || 0;

/**
 * Una duración en segundos como texto corto: "12 s", "1 min 30 s", "2,5 h".
 * @param {number} seg
 */
export const fmtDuracion = seg => {
  const s = Math.max(0, Math.round(seg || 0));
  if (s < 60) return `${s} s`;
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`;
  return `${(s / 3600).toLocaleString('es-CL', { maximumFractionDigits: 1 })} h`;
};

/**
 * El total de un período de cargas: cuántas, cuántas filas y cuentas sumaron, cuánto tardaron en total y cuántas
 * terminaron bien o mal, más el desglose por fuente.
 * @param {{fuente: string, inicio: string, fin: string, filas: number, cuentas: number, ok: boolean}[]} cargas
 */
export const resumirCargas = cargas => {
  const r = { n: 0, filas: 0, cuentas: 0, seg: 0, ok: 0, fallidas: 0, /** @type {Record<string, number>} */ porFuente: {} };
  for (const c of cargas || []) {
    r.n++;
    r.filas += Number(c.filas) || 0;
    r.cuentas += Number(c.cuentas) || 0;
    r.seg += duracionSeg(c);
    if (c.ok) r.ok++; else r.fallidas++;
    r.porFuente[c.fuente] = (r.porFuente[c.fuente] || 0) + 1;
  }
  return r;
};
