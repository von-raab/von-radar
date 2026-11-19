// "Mi día" (S88, solo en B): lo que le toca a cada persona, en un lugar, sin recorrer campañas. Lógica pura: las
// campañas, los responsables, los creadores de cada campaña, los pasos, las piezas comprometidas, las propuestas, lo
// que devuelve la RPC esperando_cliente, los despachos y la fecha de hoy llegan por parámetro ("hoy" es la fecha local
// de Chile, AAAA-MM-DD, como en calculo/alertas.js). Los días se cuentan en calendario (diasEntre, en UTC).
//
// De quién es cada cosa ("lo mío"):
//   * Una campaña es mía si la creé (`created_by`) o soy responsable (S81); una propuesta, si soy su dueña (`owner`) o
//     responsable.
//   * Dentro de una campaña, un creador con responsable (S84) es SOLO de esa persona; sin responsable, de quienes
//     tienen la campaña.
//   * Un paso (campana_pasos) con responsable es de esa persona; sin responsable, de quienes tienen la campaña (la regla
//     de la vista Equipo de S81).
// Lo que cuenta: campañas que no están archivadas, cerradas (a mano o con resultados) ni son un pool de scouting (como
// las alertas: una campaña que terminó y sigue sin cerrar todavía pide lo suyo).
import { diasEntre } from './alertas.js';
import { moverFecha } from './plan.js';
import { partesChile, fichaDe } from './recordatorios.js';
import { requiereAprobacion } from './aprobacion.js';

/**
 * @typedef {{id: string, nombre?: string | null, tipo?: string | null, desde?: string | null, hasta?: string | null,
 *   created_by?: string | null, archivada_en?: string | null, cerrada?: boolean, piezas?: number | null,
 *   aprobacion?: boolean | null}} CampanaMiDia
 * @typedef {{id?: number, campana_id?: string | null, propuesta_id?: number | string | null, user_id: string}} RespMiDia
 * @typedef {{campana_id: string, persona_id: string, ids?: readonly string[] | null, usuario?: string | null,
 *   estado?: string | null, responsable?: string | null}} CreadorMiDia
 * @typedef {{id: number, campana_id: string, paso: string, vence?: string | null, hecho_at?: string | null,
 *   responsable?: string | null}} PasoMiDia
 * @typedef {{id: number, campana_id: string, persona_id: string, formato?: string | null, fecha?: string | null,
 *   estado?: string | null, pieza_id?: number | null}} PlanMiDia
 * @typedef {{id: number | string, owner?: string | null, nombre?: string | null, estado?: string | null}} PropuestaMiDia
 * @typedef {{propuesta_id: number | string, enviada_en?: string | null, ultima_respuesta?: string | null,
 *   confirmada?: boolean | null}} EsperandoMiDia
 * @typedef {{id: number | string, persona_id?: string | null, fecha?: string | null}} DespachoMiDia
 * @typedef {import('./recordatorios.js').Recordatorio & {sobre?: string | null}} RecordatorioMiDia
 *   (S89: `sobre` es el nombre de su ficha, que pone la vista)
 * @typedef {{dias_sin_respuesta: number, dias_entrega: number, dias_publicar: number}} CfgMiDia
 * @typedef {'paso' | 'pieza' | 'propuesta' | 'despacho' | 'recordatorio' | 'revisar' | 'por_revisar' | 'cambios'} TipoItem
 * @typedef {{tipo: TipoItem, id: string, titulo: string, donde: string, fecha: string, dias: number,
 *   accion: 'hecho' | 'mover' | 'copiar' | 'abrir' | 'recordatorio' | null, campanaId?: string, pasoId?: number,
 *   planId?: number, personaId?: string, usuario?: string | null, propuestaId?: number | string,
 *   recordatorioId?: number | string, hora?: string, pospuesto?: number, sinFecha?: boolean,
 *   ficha?: {tipo: 'persona' | 'campana' | 'propuesta', id: string | number}}} ItemMiDia
 * @typedef {{vencido: ItemMiDia[], hoy: ItemMiDia[], proximos: ItemMiDia[], esperando: ItemMiDia[],
 *   recordatorios: ItemMiDia[], revisar: ItemMiDia[], cambios: ItemMiDia[]}} ItemsMiDia
 */

/** Los días de Ajustes (config_equipo.cfg), con su valor por defecto: sin respuesta, entrega y publicación. */
export const DIAS_MIDIA_DEF = Object.freeze({ dias_sin_respuesta: 3, dias_entrega: 5, dias_publicar: 7 });
/** El rango que acepta Ajustes para cada uno (días enteros). */
export const DIAS_MIDIA_RANGO = Object.freeze([0, 90]);
/** Hasta cuántos días adelante entra en "Próximos". */
export const DIAS_PROXIMOS = 7;
/** Cuántos días antes del inicio de la campaña puede ser un despacho suyo. */
export const DIAS_ANTES_DESPACHO = 15;

/** Un resultado vacío (no se usa como valor: itemsMiDia devuelve uno nuevo). */
export const ITEMS_VACIOS = Object.freeze({ vencido: [], hoy: [], proximos: [], esperando: [], recordatorios: [], revisar: [],
  cambios: [] });

const enRango = v => Number.isInteger(v) && v >= DIAS_MIDIA_RANGO[0] && v <= DIAS_MIDIA_RANGO[1];

/**
 * Los días de Mi día a partir de lo guardado en Ajustes: lo que no es un entero en rango queda en su valor por defecto.
 * @param {Partial<Record<keyof CfgMiDia, unknown>> | null | undefined} cfg
 * @returns {CfgMiDia}
 */
export const cfgMiDia = cfg => /** @type {CfgMiDia} */ (Object.fromEntries(Object.entries(DIAS_MIDIA_DEF)
  .map(([k, def]) => [k, enRango(cfg?.[k]) ? cfg?.[k] : def])));

const FECHA_CHILE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });
/**
 * La fecha de Chile (AAAA-MM-DD) de un instante (un timestamptz de la base). Sin instante, null.
 * @param {string | null | undefined} iso
 * @returns {string | null}
 */
export const diaDeChile = iso => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : FECHA_CHILE.format(d);
};

const mdTxt = v => (v === null || v === undefined ? '' : String(v));
const mdArroba = u => { const x = mdTxt(u).trim().replace(/^@+/, ''); return x ? '@' + x : 'un creador'; };
/** @param {CampanaMiDia | undefined} c @returns {c is CampanaMiDia} */
const cuenta = c => !!c && c.tipo !== 'pool_scouting' && !c.archivada_en && c.cerrada !== true && c.piezas == null;
const MD_ORDEN = { paso: 0, pieza: 1, propuesta: 2, despacho: 3, recordatorio: 4, revisar: 5, por_revisar: 6, cambios: 7 };
/** @param {ItemMiDia} a @param {ItemMiDia} b */
const porFecha = (a, b) => Number(!!a.sinFecha) - Number(!!b.sinFecha) || a.fecha.localeCompare(b.fecha) || MD_ORDEN[a.tipo] - MD_ORDEN[b.tipo]
  || a.titulo.localeCompare(b.titulo, 'es') || a.id.localeCompare(b.id);

/**
 * Lo que le toca a `yo` hoy, por grupo, cada uno ordenado del más atrasado al más lejano:
 *   vencido    pasos y piezas comprometidas con fecha anterior a hoy;
 *   hoy        los que vencen hoy;
 *   proximos   los de los próximos 7 días;
 *   esperando  propuestas enviadas sin respuesta del cliente hace `dias_sin_respuesta` o más, y despachos que se
 *              dan por entregados (fecha + `dias_entrega`) y siguen sin publicación a los `dias_publicar` días;
 *   recordatorios  los de la persona que vienen (S89); los vencidos y los de hoy van a vencido y hoy, como ítems.
 *   revisar    (S96) las piezas Por revisar de mis campañas que piden aprobación;
 *   cambios    (S96) las piezas con Cambios pedidos de los creadores que me tocan (el responsable del creador o, sin
 *              él, quienes tienen la campaña). Estas dos no se repiten como pieza con fecha; sin fecha, van al final.
 *   (S94) en hoy, además, las publicaciones de una campaña que según el cruce con el export no declaran la publicidad
 *   ("Pieza sin #ad") o no mencionan la marca ("Sin mención"): `chequeo` de cada pieza, solo cuando es false.
 * @param {{yo: string | null | undefined, hoy: string, campanas?: readonly CampanaMiDia[], responsables?: readonly RespMiDia[],
 *   creadores?: readonly CreadorMiDia[], pasos?: readonly PasoMiDia[], plan?: readonly PlanMiDia[],
 *   piezas?: readonly {campana_id?: string | null, persona_id?: string | null, link?: string | null,
 *     chequeo?: {divulga?: boolean | null, mencion?: boolean | null} | null}[], propuestas?: readonly PropuestaMiDia[],
 *   esperando?: readonly EsperandoMiDia[], despachos?: readonly DespachoMiDia[], recordatorios?: readonly RecordatorioMiDia[],
 *   cfg?: Partial<Record<keyof CfgMiDia, unknown>> | null}} entrada
 * @returns {ItemsMiDia}
 */
export const itemsMiDia = ({ yo, hoy, campanas = [], responsables = [], creadores = [], pasos = [], plan = [], piezas = [],
  propuestas = [], esperando = [], despachos = [], recordatorios = [], cfg = null }) => {
  /** @type {ItemsMiDia} */
  const out = { vencido: [], hoy: [], proximos: [], esperando: [], recordatorios: [], revisar: [], cambios: [] };
  if (!yo) return out;
  const dias = cfgMiDia(cfg);
  const camp = new Map(campanas.map(c => [mdTxt(c.id), c]));
  const aCargo = new Set(), propACargo = new Set();
  responsables.forEach(r => {
    if (r.user_id !== yo) return;
    if (r.campana_id != null) aCargo.add(mdTxt(r.campana_id));
    else if (r.propuesta_id != null) propACargo.add(mdTxt(r.propuesta_id));
  });
  /** @param {CampanaMiDia} c */
  const campanaMia = c => c.created_by === yo || aCargo.has(mdTxt(c.id));
  const nombre = c => mdTxt(c?.nombre).trim() || 'Campaña sin nombre';
  // los creadores de cada campaña, por cualquiera de sus ids (una fundida tiene varios)
  /** @type {Map<string, CreadorMiDia>} */
  const creadorPor = new Map();
  creadores.forEach(k => (k.ids?.length ? k.ids : [k.persona_id]).forEach(id => creadorPor.set(`${mdTxt(k.campana_id)}|${mdTxt(id)}`, k)));
  /** ¿Lo de este creador en esta campaña es mío? (con responsable, solo de esa persona) */
  const creadorMio = (k, c) => (k?.responsable ? k.responsable === yo : campanaMia(c));

  /** @param {ItemMiDia} it */
  const porDia = it => {
    if (it.dias < 0) out.vencido.push(it);
    else if (it.dias === 0) out.hoy.push(it);
    else if (it.dias <= DIAS_PROXIMOS) out.proximos.push(it);
  };

  for (const p of pasos) {
    if (!p.vence || p.hecho_at) continue;
    const c = camp.get(mdTxt(p.campana_id));
    if (!cuenta(c)) continue;
    if (p.responsable ? p.responsable !== yo : !campanaMia(c)) continue;
    porDia({ tipo: 'paso', id: `paso:${p.id}`, titulo: mdTxt(p.paso).trim() || 'Tarea sin nombre', donde: nombre(c),
      fecha: p.vence, dias: diasEntre(hoy, p.vence), accion: 'hecho', campanaId: c.id, pasoId: p.id });
  }

  for (const f of plan) {
    if (f.estado === 'publicada' || f.pieza_id != null) continue;
    const c = camp.get(mdTxt(f.campana_id));
    if (!cuenta(c)) continue;
    const k = creadorPor.get(`${mdTxt(f.campana_id)}|${mdTxt(f.persona_id)}`);
    if (k?.estado === 'rechazo') continue;
    // S96: lo que espera mi revisión (de mis campañas) o el borrador nuevo del creador (de quien lo sigue)
    if (requiereAprobacion(c) && (f.estado === 'por_revisar' || f.estado === 'cambios')) {
      const revisar = f.estado === 'por_revisar';
      if (revisar ? !campanaMia(c) : !creadorMio(k, c)) continue;
      const fecha = f.fecha || hoy;
      out[revisar ? 'revisar' : 'cambios'].push({ tipo: revisar ? 'por_revisar' : 'cambios',
        id: `${revisar ? 'revisar' : 'cambios'}-pieza:${f.id}`, titulo: `${mdTxt(f.formato).trim() || 'Pieza'} de ${mdArroba(k?.usuario)}`,
        donde: nombre(c), fecha, dias: diasEntre(hoy, fecha), sinFecha: !f.fecha, accion: 'abrir', campanaId: c.id,
        planId: f.id, personaId: mdTxt(k?.persona_id ?? f.persona_id), usuario: k?.usuario ?? null });
      continue;
    }
    if (!f.fecha || !creadorMio(k, c)) continue;
    porDia({ tipo: 'pieza', id: `pieza:${f.id}`, titulo: `${mdTxt(f.formato).trim() || 'Pieza'} de ${mdArroba(k?.usuario)}`,
      donde: nombre(c), fecha: f.fecha, dias: diasEntre(hoy, f.fecha), accion: 'mover', campanaId: c.id, planId: f.id,
      personaId: mdTxt(k?.persona_id ?? f.persona_id), usuario: k?.usuario ?? null });
  }

  // Esperando: las propuestas enviadas sin respuesta
  const espPor = new Map(esperando.map(e => [mdTxt(e.propuesta_id), e]));
  for (const x of propuestas) {
    if (x.estado !== 'enviada' || !(x.owner === yo || propACargo.has(mdTxt(x.id)))) continue;
    const e = espPor.get(mdTxt(x.id));
    const fecha = diaDeChile(e?.enviada_en);
    if (!e || !fecha || e.confirmada || e.ultima_respuesta) continue;
    const d = diasEntre(hoy, fecha);
    if (-d < dias.dias_sin_respuesta) continue;
    out.esperando.push({ tipo: 'propuesta', id: `propuesta:${x.id}`, titulo: mdTxt(x.nombre).trim() || 'Propuesta sin nombre',
      donde: 'Propuesta enviada', fecha, dias: d, accion: 'copiar', propuestaId: x.id });
  }

  // Esperando: despachos que se dan por entregados y siguen sin publicación (supuesto del PRD §4.3)
  const publicados = new Set();
  piezas.forEach(t => { if (t.campana_id && t.persona_id) publicados.add(`${t.campana_id}|${t.persona_id}`); });
  plan.forEach(f => { if (f.estado === 'publicada' || f.pieza_id != null) publicados.add(`${f.campana_id}|${f.persona_id}`); });
  /** @type {Map<string, {k: CreadorMiDia, c: CampanaMiDia, fecha: string}>} el despacho más nuevo por campaña y creador */
  const ultimo = new Map();
  // los creadores por cada uno de sus ids, en su orden: cada despacho mira solo los suyos (no todos los creadores)
  /** @type {Map<string, CreadorMiDia[]>} */
  const creadoresDe = new Map();
  for (const k of creadores) {
    for (const id of new Set((k.ids?.length ? k.ids : [k.persona_id]).map(mdTxt))) {
      const ya = creadoresDe.get(id);
      if (ya) ya.push(k); else creadoresDe.set(id, [k]);
    }
  }
  for (const d of despachos) {
    if (!d.persona_id || !d.fecha) continue;
    for (const k of creadoresDe.get(mdTxt(d.persona_id)) || []) {
      const c = camp.get(mdTxt(k.campana_id));
      if (!cuenta(c) || !c.desde || !c.hasta) continue;
      if (d.fecha < (moverFecha(c.desde, -DIAS_ANTES_DESPACHO) || c.desde) || d.fecha > c.hasta) continue;
      const clave = `${c.id}|${k.persona_id}`;
      const ya = ultimo.get(clave);
      if (!ya || d.fecha > ya.fecha) ultimo.set(clave, { k, c, fecha: d.fecha });
    }
  }
  for (const { k, c, fecha } of ultimo.values()) {
    if (k.estado === 'rechazo' || k.estado === 'publico' || !creadorMio(k, c)) continue;
    const suyos = (k.ids?.length ? k.ids : [k.persona_id]).map(mdTxt);
    if (suyos.some(id => publicados.has(`${c.id}|${id}`))) continue;
    const entregado = moverFecha(fecha, dias.dias_entrega);
    if (!entregado) continue;
    const d = diasEntre(hoy, entregado);
    if (-d < dias.dias_publicar) continue;
    out.esperando.push({ tipo: 'despacho', id: `despacho:${c.id}:${k.persona_id}`, titulo: `${mdArroba(k.usuario)} sin publicar`,
      donde: nombre(c), fecha: entregado, dias: d, accion: 'abrir', campanaId: c.id, personaId: mdTxt(k.persona_id),
      usuario: k.usuario ?? null });
  }

  // S94: lo que el cruce con el export encontró en las publicaciones de la campaña (para quien sigue a ese creador)
  for (const t of piezas) {
    const q = t.chequeo;
    if (!q || (q.divulga !== false && q.mencion !== false) || !t.campana_id || !t.persona_id) continue;
    const c = camp.get(mdTxt(t.campana_id));
    if (!cuenta(c)) continue;
    const k = creadorPor.get(`${mdTxt(t.campana_id)}|${mdTxt(t.persona_id)}`);
    if (k?.estado === 'rechazo' || !creadorMio(k, c)) continue;
    const quien = mdArroba(k?.usuario);
    const base = { tipo: /** @type {TipoItem} */ ('revisar'), donde: nombre(c), fecha: hoy, dias: 0,
      accion: /** @type {'abrir'} */ ('abrir'), campanaId: c.id, personaId: mdTxt(k?.persona_id ?? t.persona_id),
      usuario: k?.usuario ?? null };
    if (q.divulga === false) out.hoy.push({ ...base, id: `revisar:${c.id}:${mdTxt(t.link)}:divulga`, titulo: `Pieza sin #ad de ${quien}` });
    if (q.mencion === false) out.hoy.push({ ...base, id: `revisar:${c.id}:${mdTxt(t.link)}:mencion`, titulo: `Sin mención de la marca: ${quien}` });
  }

  // S89: el día y la hora de cada recordatorio son los de Chile
  for (const r of recordatorios) {
    if (r.hecho_en || !r.para) continue;
    const t = new Date(r.para);
    if (Number.isNaN(t.getTime())) continue;
    const { fecha, h, mi } = partesChile(t);
    const sobre = mdTxt(r.sobre).trim();
    const it = /** @type {ItemMiDia} */ ({ tipo: 'recordatorio', id: `recordatorio:${r.id}`,
      titulo: mdTxt(r.texto).trim() || (sobre ? `Recordatorio sobre ${sobre}` : 'Recordatorio'), donde: sobre, fecha,
      dias: diasEntre(hoy, fecha), accion: 'recordatorio', recordatorioId: r.id, hora: `${h}:${String(mi).padStart(2, '0')}`,
      pospuesto: Number(r.pospuesto) || 0, ficha: fichaDe(r) });
    if (it.dias <= 0) porDia(it); else out.recordatorios.push(it);
  }

  Object.values(out).forEach(l => l.sort(porFecha));
  return out;
};

/** Cuántos vencidos hay (el número de la barra). @param {ItemsMiDia} items */
export const contarVencidos = items => items.vencido.length;

/**
 * La línea del banner del Home: "Mi día: 3 vencidos · 2 para hoy"; sin vencidos ni nada para hoy, null.
 * @param {ItemsMiDia} items
 * @returns {string | null}
 */
export const resumenMiDia = items => {
  const v = items.vencido.length, h = items.hoy.length;
  if (!v && !h) return null;
  return 'Mi día: ' + [v ? `${v} ${v === 1 ? 'vencido' : 'vencidos'}` : '', h ? `${h} para hoy` : ''].filter(Boolean).join(' · ');
};

/** "3 vencidos", para el lector de pantalla en la barra. @param {number} n */
export const vencidosTxt = n => `${n} ${n === 1 ? 'vencido' : 'vencidos'}`;

const hace = d => (d === 1 ? 'ayer' : `hace ${d} días`);
/**
 * Cuándo, en palabras: "Venció hace 3 días", "Vence hoy", "Enviada hace 4 días, sin respuesta"…
 * @param {{tipo: TipoItem, dias: number, hora?: string, sinFecha?: boolean}} item
 */
export const cuandoItem = ({ tipo, dias, hora, sinFecha }) => {
  const cuando = d => (d <= 0 ? 'hoy' : hace(d));
  if (tipo === 'propuesta') return `Enviada ${cuando(-dias)}, sin respuesta`;
  if (tipo === 'despacho') return `Entregado ${cuando(-dias)} (estimado), sin publicar`;
  if (tipo === 'revisar') return 'Según el export: pídele que lo corrija';
  if (tipo === 'por_revisar' || tipo === 'cambios') {
    const que = tipo === 'cambios' ? 'Esperando el borrador nuevo' : 'Borrador listo';
    if (sinFecha) return tipo === 'cambios' ? que : 'Borrador listo para revisar';
    return `${que} · ${dias < 0 ? `venció ${hace(-dias)}` : dias === 0 ? 'vence hoy' : dias === 1 ? 'vence mañana' : `vence en ${dias} días`}`;
  }
  if (tipo === 'recordatorio') {
    if (dias < 0) return `Era para ${hace(-dias)}`;
    const dia = dias === 0 ? 'Hoy' : dias === 1 ? 'Mañana' : `En ${dias} días`;
    return hora ? `${dia}, ${hora}` : dia;
  }
  if (dias < 0) return `Venció ${hace(-dias)}`;
  return dias === 0 ? 'Vence hoy' : dias === 1 ? 'Vence mañana' : `Vence en ${dias} días`;
};

/**
 * Cómo se nombra "¿Qué sigue?" en el historial de Deshacer ("Deshacer: paso «Mandar el brief» agregado").
 * @param {unknown} paso
 */
export const queProximoPaso = paso => `paso «${mdTxt(paso).trim() || 'sin nombre'}» agregado`;
