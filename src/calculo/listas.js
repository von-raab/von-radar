// S54 · Listas para el cliente (docs/historia/PRD-v3-tipo-lefty.md §2 fila 2). Lógica pura, sin DOM ni red: la usan la
// página pública /p/lista/<token> (src/publico/lista.js) y el panel de respuestas del Radar
// (vistas/lista-cliente.js).
import { erParaCliente } from './engagement.js';

/** Lo que puede marcar el cliente por creador, como lo guarda la base (respuestas_cliente.decision). */
export const DECISIONES = Object.freeze(['si', 'no', 'duda']);
/** Cómo se lee cada decisión. */
export const DECISION_TXT = Object.freeze({ si: 'Sí', no: 'No', duda: 'Duda' });
/** El largo máximo del comentario (el mismo check de la base). */
export const COMENTARIO_MAX = 500;

/**
 * El comentario tal como se guarda: sin espacios a los lados, null si queda vacío, cortado en COMENTARIO_MAX.
 * @param {unknown} t @returns {string | null}
 */
export const normalizarComentario = t => {
  const s = String(t ?? '').trim();
  return s ? s.slice(0, COMENTARIO_MAX) : null;
};

/**
 * Cuántos sí, no y duda hay, y cuántos faltan por responder.
 * @param {Array<{decision?: string | null}> | null | undefined} creadores
 * @returns {{total: number, si: number, no: number, duda: number, pendientes: number}}
 */
export const resumenLista = creadores => {
  const r = { total: 0, si: 0, no: 0, duda: 0, pendientes: 0 };
  for (const c of creadores || []) {
    r.total++;
    const d = c?.decision;
    if (typeof d === 'string' && DECISIONES.includes(d)) r[d]++;
    else r.pendientes++;
  }
  return r;
};

/** Se confirma con todos respondidos (y al menos uno). @param {ReturnType<typeof resumenLista>} r */
export const puedeConfirmar = r => r.total > 0 && r.pendientes === 0;

/** "2 sí · 1 no · 0 duda · falta 1". @param {ReturnType<typeof resumenLista>} r */
export const textoResumen = r => {
  const base = `${r.si} sí · ${r.no} no · ${r.duda} duda`;
  if (!r.pendientes) return base;
  return `${base} · ${r.pendientes === 1 ? 'falta 1' : `faltan ${r.pendientes}`}`;
};

const pct = v => `${Math.round(v * 100)} %`;
const esFraccion = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/**
 * El resumen de audiencia que devuelve lista_publica, en una línea: "64 % mujeres · 18-24 años · Chile 82 %".
 * @param {{mujeres?: unknown, edad?: unknown, pais?: unknown, pais_pct?: unknown} | null | undefined} a
 * @returns {string}
 */
export const textoAudiencia = a => {
  if (!a || typeof a !== 'object') return '';
  const partes = [];
  if (esFraccion(a.mujeres)) partes.push(`${pct(a.mujeres)} mujeres`);
  if (typeof a.edad === 'string' && a.edad) partes.push(`${a.edad} años`);
  if (typeof a.pais === 'string' && a.pais) partes.push(esFraccion(a.pais_pct) ? `${a.pais} ${pct(a.pais_pct)}` : a.pais);
  return partes.join(' · ');
};

const dec1 = v => v.toLocaleString('es-CL', { maximumFractionDigits: 1 });

/**
 * Seguidores en corto: "950", "12,5 mil", "1,3 M". Como kf (S67), redondea antes de elegir la unidad: 999.950 son
 * "1 M", no "1.000 mil".
 * @param {unknown} n
 */
export const cifraCorta = n => {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  if (n < 1e4) return n.toLocaleString('es-CL');
  const miles = Math.round(n / 100) / 10;            // miles con un decimal
  if (miles < 1e3) return `${dec1(miles)} mil`;
  return `${dec1(Math.round(n / 1e5) / 10)} M`;
};

/**
 * Las redes de un creador de la lista pública, la principal primero. lista_publica trae `redes` (una persona fundida,
 * con una fila por red, tiene varias); una respuesta sin `redes` trae solo `red`.
 * @param {{red?: unknown, redes?: unknown} | null | undefined} c
 * @returns {string[]}
 */
export const redesDe = c => {
  const redes = Array.isArray(c?.redes) ? c.redes.filter(r => typeof r === 'string' && r) : [];
  if (redes.length) return [...new Set(redes)];
  return typeof c?.red === 'string' && c.red ? [c.red] : [];
};

/**
 * Las iniciales de un creador en la lista pública (S64: ahí no va foto). Las dos primeras letras del usuario, sin `@`,
 * en mayúscula; sin usuario, "?".
 * @param {unknown} usuario
 * @returns {string}
 */
export const inicialesDe = usuario => (typeof usuario === 'string' ? usuario.replace(/^@+/, '') : '')
  .slice(0, 2).toUpperCase() || '?';

/**
 * El engagement (fracción) como "3,5 %". Uno imposible (100 % o más, erParaCliente) es «—», como sin dato: desde las
 * mejoras lista_publica ya no lo manda, y si llega (una base todavía sin esa migración) la página tampoco lo escribe.
 * @param {unknown} er
 */
export const erTexto = er => {
  const v = erParaCliente(er);
  return v == null ? '—' : `${(v * 100).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
};

/**
 * Para el panel del Radar: la última respuesta de cada creador de la selección (entre todos los enlaces de la
 * propuesta), en el orden de la selección. Quien no respondió queda con decision null. Las filas de creadores que
 * ya no están en la selección no se muestran.
 * @param {string[] | null | undefined} seleccion
 * @param {Array<{persona_id: string, decision: string | null, comentario: string | null, updated_at: string}> | null | undefined} filas
 * @returns {Array<{persona_id: string, decision: string | null, comentario: string | null, updated_at: string | null}>}
 */
export const respuestasPorCreador = (seleccion, filas) => {
  /** @type {Map<string, any>} */
  const ultima = new Map();
  for (const f of filas || []) {
    const previa = ultima.get(f.persona_id);
    if (!previa || String(f.updated_at) > String(previa.updated_at)) ultima.set(f.persona_id, f);
  }
  return (seleccion || []).map(id => {
    const f = ultima.get(id);
    return f
      ? { persona_id: id, decision: f.decision ?? null, comentario: f.comentario ?? null, updated_at: f.updated_at ?? null }
      : { persona_id: id, decision: null, comentario: null, updated_at: null };
  });
};

/** Lo que dice el recuadro "Lista para el cliente" de Scouting mientras la propuesta no está guardada. */
export const FALTA_GUARDAR = 'Guarda la propuesta para compartirla con el cliente.';

/**
 * Si la propuesta abierta en Scouting se puede compartir con el cliente (2026-11-17). El enlace va a la propuesta
 * guardada (necesita su id): sin propuesta, o recién apretado Guardar y todavía sin id, el recuadro se ve igual, con
 * "Compartir con el cliente" desactivado y `falta` a la vista.
 * @param {{id?: unknown} | null | undefined} x la propuesta abierta (SC_ACTUAL) o null
 * @returns {{puede: boolean, falta: string}}
 */
export const estadoCompartir = x => {
  if (x && x.id != null) return { puede: true, falta: '' };
  return { puede: false, falta: x ? 'Guardando la propuesta…' : FALTA_GUARDAR };
};
