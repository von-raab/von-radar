// S81: lo puro de los responsables de campañas y propuestas. Quién ve qué lo decide la base (RLS, migración
// `responsables`); acá está lo que la pantalla necesita saber con las filas que esa RLS dejó llegar: quién está a
// cargo de qué, quién puede cambiarlo, qué dice el aviso en vivo y el panel "Equipo" del admin.
import { estaArchivada } from './campanas.js';

/**
 * @typedef {{id: number, campana_id?: string | null, propuesta_id?: number | null, user_id: string,
 *   agregado_por?: string | null, created_at?: string}} Responsable
 * @typedef {{user_id: string, nombre?: string | null}} Miembro
 */

/** Cuando no se sabe el nombre (alguien que ya no está en el equipo, o la lista no llegó). */
export const ALGUIEN_EQUIPO = 'Alguien del equipo';

/** La vista "Equipo": solo admin. La regla es `VISTAS_SOLO_ADMIN` de calculo/permisos.js (S79). */
export const VISTA_EQUIPO = Object.freeze({ vista: 'equipo', soloAdmin: true });

const comoTexto = v => (v === null || v === undefined ? '' : String(v));
const porNombre = (a, b) => comoTexto(a.nombre).localeCompare(comoTexto(b.nombre), 'es') || comoTexto(a.user_id).localeCompare(comoTexto(b.user_id));

/**
 * Las filas de un recurso. Los ids se comparan como texto (el de la propuesta llega como número o como texto).
 * @param {readonly Responsable[] | undefined} filas @param {{campana?: any, propuesta?: any}} recurso
 * @returns {Responsable[]}
 */
export const responsablesDe = (filas, { campana, propuesta } = {}) => {
  if (campana != null) return (filas || []).filter(f => f.campana_id != null && comoTexto(f.campana_id) === comoTexto(campana));
  if (propuesta != null) return (filas || []).filter(f => f.propuesta_id != null && comoTexto(f.propuesta_id) === comoTexto(propuesta));
  return [];
};

/**
 * Los ids (como texto) de las campañas y propuestas donde esa persona es responsable.
 * @param {readonly Responsable[] | undefined} filas @param {string | null | undefined} quien
 * @returns {{campanas: Set<string>, propuestas: Set<string>}}
 */
export const idsACargo = (filas, quien) => {
  const campanas = new Set(), propuestas = new Set();
  if (quien) (filas || []).forEach(f => {
    if (f.user_id !== quien) return;
    if (f.campana_id != null) campanas.add(comoTexto(f.campana_id));
    else if (f.propuesta_id != null) propuestas.add(comoTexto(f.propuesta_id));
  });
  return { campanas, propuestas };
};

/**
 * Si esa persona puede agregar o quitar responsables: un admin, o quien creó la campaña (`created_by`) o es dueño
 * de la propuesta (`owner`). Es la misma regla de la base; acá decide si se muestra el selector.
 * @param {{created_by?: string | null, owner?: string | null} | null | undefined} recurso
 * @param {{id?: string, rol?: string}} yo
 * @returns {boolean}
 */
export const puedeCambiarResponsables = (recurso, yo) => {
  if (!recurso || !yo) return false;
  if (yo.rol === 'admin') return true;
  const creador = recurso.created_by ?? recurso.owner ?? null;
  return !!yo.id && creador === yo.id;
};

/** El nombre de alguien del equipo. @param {readonly Miembro[] | undefined} equipo @param {string | null | undefined} userId */
export const nombreDe = (equipo, userId) =>
  comoTexto((equipo || []).find(m => m.user_id === userId)?.nombre).trim() || ALGUIEN_EQUIPO;

/**
 * Las personas a cargo de un recurso, para pintar: quien lo creó primero (marcado), el resto por nombre.
 * @param {readonly Responsable[]} filas las de ese recurso @param {readonly Miembro[] | undefined} equipo
 * @param {string | null | undefined} creador
 * @returns {{id: number, user_id: string, nombre: string, creo: boolean}[]}
 */
export const personasACargo = (filas, equipo, creador) =>
  (filas || []).map(f => ({ id: f.id, user_id: f.user_id, nombre: nombreDe(equipo, f.user_id), creo: !!creador && f.user_id === creador }))
    .sort((a, b) => Number(b.creo) - Number(a.creo) || porNombre(a, b));

/**
 * A quién se puede agregar: el equipo que todavía no está a cargo, por nombre.
 * @param {readonly Miembro[] | undefined} equipo @param {readonly Responsable[]} filas las de ese recurso
 * @returns {{user_id: string, nombre: string}[]}
 */
export const porAsignar = (equipo, filas) => {
  const ya = new Set((filas || []).map(f => f.user_id));
  return (equipo || []).filter(m => m.user_id && !ya.has(m.user_id))
    .map(m => ({ user_id: m.user_id, nombre: nombreDe(equipo, m.user_id) })).sort(porNombre);
};

/** De qué es una fila de responsables. @param {Responsable | null | undefined} f @returns {{tipo: 'campana' | 'propuesta', id: any} | null} */
export const recursoDe = f => {
  if (!f) return null;
  if (f.campana_id != null) return { tipo: 'campana', id: f.campana_id };
  if (f.propuesta_id != null) return { tipo: 'propuesta', id: f.propuesta_id };
  return null;
};

/**
 * Qué significa para quien está conectado un cambio en vivo de `responsables`:
 *   'asignado'  otra persona me agregó (hay que traer ese recurso y avisar);
 *   'quitado'   borraron una fila mía (un DELETE trae solo el id: se busca en las filas de memoria);
 *   'propio'    lo hice yo (ya se ve);
 *   'otro'      cambió la lista de algo que veo;
 *   'nada'      un DELETE de una fila que no tenía.
 * @param {{tipo: 'INSERT' | 'UPDATE' | 'DELETE', nueva: any, vieja: any}} cambio
 * @param {string | null | undefined} yo @param {readonly Responsable[] | undefined} filas las de memoria, antes del cambio
 * @returns {'asignado' | 'quitado' | 'propio' | 'otro' | 'nada'}
 */
export const efectoAsignacion = (cambio, yo, filas) => {
  if (cambio.tipo === 'DELETE') {
    const f = (filas || []).find(x => comoTexto(x.id) === comoTexto(cambio.vieja?.id));
    if (!f) return 'nada';
    return yo && f.user_id === yo ? 'quitado' : 'otro';
  }
  const n = cambio.nueva || {};
  if (yo && n.agregado_por === yo) return 'propio';
  return yo && n.user_id === yo ? 'asignado' : 'otro';
};

/**
 * El aviso en vivo. Solo 'asignado' y 'quitado' avisan.
 * @param {string} efecto @param {'campana' | 'propuesta'} tipo @param {string | null | undefined} nombre
 * @returns {string}
 */
export const textoAsignacion = (efecto, tipo, nombre) => {
  const que = comoTexto(nombre).trim() ? `«${comoTexto(nombre).trim()}»` : (tipo === 'propuesta' ? 'una propuesta' : 'una campaña');
  if (efecto === 'asignado') return `Te asignaron a ${que}`;
  if (efecto === 'quitado') return `Ya no eres responsable de ${que}`;
  return '';
};

const ABIERTAS = new Set(['borrador', 'enviada']);

/**
 * El panel "Equipo" (solo admin): por persona, sus campañas activas, sus propuestas abiertas y sus tareas pendientes.
 *   - Una campaña o propuesta es de alguien si figura como responsable o si la creó.
 *   - Campañas activas: sin las archivadas ni las que ya terminaron (`hasta` anterior a hoy).
 *   - Propuestas abiertas: en borrador o enviadas.
 *   - Tareas pendientes (campana_pasos sin `hecho_at`, de campañas activas): las que tienen a esa persona en
 *     `responsable` y, las que no tienen a nadie, a todos los que están a cargo de esa campaña. Lo vencido primero.
 * @param {{equipo?: readonly Miembro[], responsables?: readonly Responsable[], campanas?: readonly any[],
 *   propuestas?: readonly any[], pasos?: readonly any[], hoy: string}} datos
 */
export const panelEquipo = ({ equipo = [], responsables = [], campanas = [], propuestas = [], pasos = [], hoy }) => {
  const activas = campanas.filter(c => !estaArchivada(c) && !(c.hasta && c.hasta < hoy));
  const porCampana = new Map(activas.map(c => [comoTexto(c.id), c]));
  const abiertas = propuestas.filter(x => x?.id != null && ABIERTAS.has(x.estado));
  const pendientes = pasos.filter(t => !t.hecho_at && porCampana.has(comoTexto(t.campana_id)));
  const porFecha = (a, b) => comoTexto(a.vence || '9999').localeCompare(comoTexto(b.vence || '9999')) || Number(a.id) - Number(b.id);

  return [...equipo].filter(m => m?.user_id).sort(porNombre).map(m => {
    const mio = idsACargo(responsables, m.user_id);
    const deCampana = c => mio.campanas.has(comoTexto(c.id)) || c.created_by === m.user_id;
    const cs = activas.filter(deCampana).map(c => ({
      id: c.id, nombre: c.nombre ?? null, cliente: c.cliente ?? null, hasta: c.hasta ?? null,
      asignada: c.created_by !== m.user_id,
    }));
    const ps = abiertas.filter(x => mio.propuestas.has(comoTexto(x.id)) || x.owner === m.user_id)
      .map(x => ({ id: x.id, nombre: x.nombre ?? null, estado: x.estado, asignada: x.owner !== m.user_id }));
    const misCampanas = new Set(cs.map(c => comoTexto(c.id)));
    const ts = pendientes.filter(t => t.responsable ? t.responsable === m.user_id : misCampanas.has(comoTexto(t.campana_id)))
      .sort(porFecha).map(t => ({
        id: t.id, paso: t.paso, vence: t.vence ?? null, vencida: !!t.vence && t.vence < hoy,
        campana_id: t.campana_id, campana: porCampana.get(comoTexto(t.campana_id))?.nombre ?? null,
      }));
    return {
      user_id: m.user_id, nombre: nombreDe(equipo, m.user_id), campanas: cs, propuestas: ps, tareas: ts,
      totales: { campanas: cs.length, propuestas: ps.length, tareas: ts.length, vencidas: ts.filter(t => t.vencida).length },
    };
  });
};

/* ---------- S84: el responsable de cada creador dentro de una campaña ----------
   `campana_creadores.responsable` (el adaptador lo deja en la fila del historial como `resp`): quién le escribe y lo
   sigue en esa campaña. Lo usan la tabla de la campaña ("Solo los míos", la columna Responsable), "Mi día" (S88), los
   avisos (S92) y la tarjeta del tablero (S93). */

/** La opción "Sin responsable" del selector (el valor no es un id: el combobox necesita uno que no sea vacío). */
export const SIN_RESPONSABLE = Object.freeze({ v: 'nadie', l: 'Sin responsable' });

/**
 * El responsable de un creador en la campaña (su fila del historial), o null.
 * @param {{resp?: unknown} | null | undefined} h
 * @returns {string | null}
 */
export const responsableDeCreador = h => (typeof h?.resp === 'string' && h.resp ? h.resp : null);

/**
 * "Solo los míos": los creadores de la campaña asignados a quien mira.
 * @template {{h: any}} F
 * @param {readonly F[]} creadores @param {string | null | undefined} yo
 * @returns {F[]}
 */
export const soloMios = (creadores, yo) => (yo ? creadores.filter(f => responsableDeCreador(f.h) === yo) : []);

/**
 * Las iniciales de un nombre (dos como mucho), o "?" si no se sabe quién es.
 * @param {string | null | undefined} nombre
 */
export const inicialesDe = nombre => {
  const t = comoTexto(nombre).trim();
  if (!t || t === ALGUIEN_EQUIPO) return '?';
  return t.split(/\s+/).slice(0, 2).map(x => x[0].toLocaleUpperCase('es')).join('');
};

/**
 * La frase de "Asignar a…" en lote: "3 asignados a Ana; 2 ya estaban con Ana" o "4 quedaron sin responsable".
 * @param {number} n los que cambiaron @param {string | null} nombre null = sin responsable @param {number} [yaEstaban]
 */
export const textoLoteAsignar = (n, nombre, yaEstaban = 0) => {
  const N = x => x.toLocaleString('es-CL');
  const con = nombre ? `con ${nombre}` : 'sin responsable';
  if (!n) return `Ninguno cambió: ${yaEstaban === 1 ? 'ya estaba' : `los ${N(yaEstaban)} ya estaban`} ${con}`;
  const hecho = nombre ? `${N(n)} ${n === 1 ? 'asignado' : 'asignados'} a ${nombre}`
    : `${N(n)} ${n === 1 ? 'quedó' : 'quedaron'} sin responsable`;
  return `${hecho}${yaEstaban ? `; ${N(yaEstaban)} ${yaEstaban === 1 ? 'ya estaba' : 'ya estaban'} ${con}` : ''}`;
};

/**
 * En vivo: ¿otra persona me dejó a cargo de un creador de una campaña? (un cambio de campana_creadores que me pone
 * como responsable, firmado por otra persona, en una fila que antes no era mía).
 * @param {{tabla: string, tipo: string, nueva: any}} cambio
 * @param {string | null | undefined} yo
 * @param {{responsable?: string | null} | null | undefined} antes la fila en memoria antes del cambio
 */
export const creadorAsignado = (cambio, yo, antes) => !!yo && cambio.tabla === 'campana_creadores'
  && cambio.tipo !== 'DELETE' && cambio.nueva?.responsable === yo && cambio.nueva?.updated_by !== yo
  && (antes?.responsable ?? null) !== yo;

/**
 * El aviso en vivo: "Te asignaron 3 creadores en «Verano»".
 * @param {number} n @param {string | null | undefined} nombre la campaña
 */
export const textoCreadoresAsignados = (n, nombre) => {
  const c = comoTexto(nombre).trim();
  return `Te asignaron ${n.toLocaleString('es-CL')} ${n === 1 ? 'creador' : 'creadores'} en ${c ? `«${c}»` : 'una campaña'}`;
};

/**
 * El aviso del selector de una fila: "@ana: a cargo de Beto" o "@ana: sin responsable".
 * @param {unknown} u el usuario del creador @param {string | null} nombre
 */
export const textoAsignarUno = (u, nombre) => {
  const x = comoTexto(u).trim().replace(/^@+/, '');
  return `${x ? '@' + x : 'Un creador'}: ${nombre ? `a cargo de ${nombre}` : 'sin responsable'}`;
};
