// S86: lo puro del Historial de cada ficha (creador, campaña, propuesta): agrupar los cambios seguidos, filtrar, la
// frase de cada evento, las @menciones de una nota, cuándo pasó y a quién se puede mencionar. Lo que llega es lo de
// la RPC `linea_de_tiempo` (S85) y las filas de `notas`; el DOM está en vistas/historial.js y la red en
// datos/historial.js.
import { ESTADO_LBL } from './seguimiento.js';
import { ALGUIEN_EQUIPO } from './responsables.js';

/**
 * Un evento de la línea de tiempo: una nota del equipo o un cambio que anotó la base.
 * @typedef {{clase: 'nota' | 'cambio', id: number, actor: string | null, origen: string, accion: string,
 *   detalle?: Record<string, any> | null, texto?: string | null, menciones?: string[] | null, creado: string,
 *   editada_en?: string | null, recuperado?: boolean, borrada_en?: string | null, persona_id?: string | null,
 *   campana_id?: string | null, propuesta_id?: number | string | null}} Evento
 * Varios cambios seguidos de la misma persona, juntos.
 * @typedef {{clase: 'grupo', id: string, actor: string | null, origen: string, creado: string, eventos: Evento[]}} Grupo
 * @typedef {{user_id: string, nombre?: string | null}} Miembro
 * @typedef {'persona' | 'campana' | 'propuesta'} TipoFicha
 */

/** Cuántos minutos pueden pasar entre dos cambios de la misma persona para contarlos como uno solo. */
export const VENTANA_GRUPO_MIN = 10;
/** Cuánto trae cada página de la línea de tiempo ("Ver más"). */
export const PAGINA_HISTORIAL = 50;

const ms = (/** @type {string} */ iso) => new Date(iso).getTime();

/**
 * Junta los cambios seguidos (la lista viene de lo más nuevo a lo más viejo) de la misma persona y el mismo origen,
 * con menos de `ventanaMin` minutos entre uno y el siguiente. Una nota nunca se agrupa y corta el grupo. Un cambio
 * solo queda como está.
 * @param {readonly Evento[]} eventos @param {{ventanaMin?: number}} [o]
 * @returns {(Evento | Grupo)[]}
 */
export const agruparEventos = (eventos, { ventanaMin = VENTANA_GRUPO_MIN } = {}) => {
  /** @type {(Evento | Grupo)[]} */
  const r = [];
  /** @type {Evento[]} */
  let tanda = [];
  const cerrar = () => {
    if (tanda.length === 1) r.push(tanda[0]);
    else if (tanda.length > 1) r.push({ clase: 'grupo', id: `g${tanda[0].id}`, actor: tanda[0].actor, origen: tanda[0].origen,
      creado: tanda[0].creado, eventos: tanda });
    tanda = [];
  };
  for (const e of eventos || []) {
    if (e.clase !== 'cambio') { cerrar(); r.push(e); continue; }
    const ultimo = tanda[tanda.length - 1];
    if (ultimo && (ultimo.actor !== e.actor || ultimo.origen !== e.origen
        || Math.abs(ms(ultimo.creado) - ms(e.creado)) > ventanaMin * 60000)) cerrar();
    tanda.push(e);
  }
  cerrar();
  return r;
};

/**
 * Lo que se ve según el filtro: todo, solo notas o solo cambios, y los del sistema solo con el interruptor. Las notas
 * borradas no se ven nunca (la RPC se las devuelve a su autor solo para "Deshacer").
 * @param {readonly Evento[]} eventos @param {{ver?: 'todo' | 'notas' | 'cambios', sistema?: boolean}} o
 * @returns {Evento[]}
 */
export const filtrarEventos = (eventos, { ver = 'todo', sistema = false }) => (eventos || []).filter(e => {
  if (e.borrada_en) return false;
  if (!sistema && e.origen === 'sistema') return false;
  if (ver === 'notas') return e.clase === 'nota';
  if (ver === 'cambios') return e.clase === 'cambio';
  return true;
});

const QUIEN_ORIGEN = /** @type {Record<string, string>} */ ({ cliente: 'El cliente', creador: 'El creador', sistema: 'El sistema' });
/** El nombre de alguien del equipo, o "Alguien del equipo". @param {readonly Miembro[] | undefined} equipo @param {string | null | undefined} id */
const nombreDe = (equipo, id) => String((equipo || []).find(m => m.user_id === id)?.nombre ?? '').trim() || ALGUIEN_EQUIPO;

/**
 * Quién lo hizo, para la persona: el nombre de quien es del equipo, o el cliente, el creador o el sistema.
 * @param {{actor?: string | null, origen?: string}} e @param {readonly Miembro[] | undefined} equipo
 * @returns {string}
 */
export const quienEvento = (e, equipo) => {
  if (!e.actor && e.origen && QUIEN_ORIGEN[e.origen]) return QUIEN_ORIGEN[e.origen];
  return nombreDe(equipo, e.actor);
};

/* ---------- la frase de cada evento ---------- */
const CAMPO_LBL = /** @type {Record<string, string>} */ ({
  usuario: 'el usuario', u: 'el usuario', nombre: 'el nombre', nom: 'el nombre', comuna: 'la comuna',
  nicho: 'el tipo de contenido', foto: 'la foto', seg: 'los seguidores', erpct: 'el engagement', tarifa: 'la tarifa',
  telefono: 'el teléfono', email: 'el mail', correo: 'el mail', rut: 'el RUT', direccion: 'la dirección',
  depto: 'el depto', cp: 'el código postal', codigo_postal: 'el código postal', nombre_ficha: 'el nombre para la ficha',
  agente: 'el agente', agente_email: 'el mail del agente', agente_tel: 'el teléfono del agente', cliente: 'el cliente',
  desde: 'la fecha de inicio', hasta: 'la fecha de término', nota: 'la nota',
});
/** Los campos que nunca se muestran con su valor (los mismos que private.campo_sensible de S85). */
const SENSIBLES = new Set(['rut', 'telefono', 'email', 'correo', 'direccion', 'depto', 'cp', 'codigo_postal', 'nombre_ficha',
  'agente', 'agente_email', 'agente_tel', 'foto']);
const RED_LBL = /** @type {Record<string, string>} */ ({ INSTA: 'Instagram', TIK_TOK: 'TikTok', YOUTUBE: 'YouTube', TWEET: 'X' });
const DECISION = /** @type {Record<string, string>} */ ({ si: 'respondió Sí', no: 'respondió No', duda: 'dejó una duda' });
const ENLACE = /** @type {Record<string, string>} */ ({ lista: 'de la lista para el cliente', formulario: 'del formulario',
  reporte: 'del reporte', revision: 'de la revisión para el cliente' });
const ESTADO_PROPUESTA = /** @type {Record<string, string>} */ ({ borrador: 'Borrador', enviada: 'Enviada', aceptada: 'Aceptada',
  descartada: 'Descartada', confirmada: 'Confirmada' });

const comillas = (/** @type {any} */ v) => `«${String(v ?? '').trim()}»`;
// "«A» y «B»", "«A», «B» y «C»" (calculo/ no importa ui/formato.js)
const Y = new Intl.ListFormat('es', { type: 'conjunction' });
const listaY = (/** @type {string[]} */ l) => Y.format(l);
const plural = (/** @type {number} */ n, /** @type {string} */ uno, /** @type {string} */ varios) => `${n} ${n === 1 ? uno : varios}`;
const hayValor = (/** @type {any} */ v) => v !== null && v !== undefined && String(v).trim() !== '';

/**
 * @typedef {{tipo?: TipoFicha, nombres?: readonly Miembro[], campanas?: readonly {id: any, nombre?: string}[],
 *   propuestas?: readonly {id: any, nombre?: string}[], personas?: readonly {id: any, u?: string}[]}} Contexto
 * `tipo`: la ficha donde se muestra (no se repite su propio nombre); lo demás, para nombrar a quien se menciona.
 */
/** @param {Evento} e @param {Contexto} c */
const deLaPersona = (e, c) => {
  if (!e.persona_id || c.tipo === 'persona') return '';
  const u = (c.personas || []).find(p => String(p.id) === String(e.persona_id))?.u;
  return u ? `@${u}` : 'un creador';
};
/** " en «Verano»" si la ficha no es la campaña (o la propuesta) misma. @param {Evento} e @param {Contexto} c @param {string} [prep] */
const enDonde = (e, c, prep = 'en') => {
  if (e.campana_id && c.tipo !== 'campana') {
    const n = (c.campanas || []).find(x => String(x.id) === String(e.campana_id))?.nombre;
    return n ? ` ${prep} ${comillas(n)}` : ` ${prep} una campaña`;
  }
  if (e.propuesta_id != null && c.tipo !== 'propuesta') {
    const n = (c.propuestas || []).find(x => String(x.id) === String(e.propuesta_id))?.nombre;
    return n ? ` ${prep} la propuesta ${comillas(n)}` : ` ${prep} una propuesta`;
  }
  return '';
};

/** @param {Record<string, any>} d @param {Contexto} c */
const edito = (d, c) => {
  const campo = String(d.campo ?? '');
  if (campo === 'personalidad') {
    const puestas = (d.puestas || []).map(comillas), quitadas = (d.quitadas || []).map(comillas);
    const partes = [];
    if (puestas.length) partes.push(`puso ${puestas.length === 1 ? 'la etiqueta' : 'las etiquetas'} ${listaY(puestas)}`);
    if (quitadas.length) partes.push(`quitó ${quitadas.length === 1 ? 'la etiqueta' : 'las etiquetas'} ${listaY(quitadas)}`);
    return partes.join(' y ') || 'cambió la personalidad';
  }
  if (campo === 'foto') return 'cambió la foto';
  const lbl = CAMPO_LBL[campo] || (campo ? comillas(campo) : 'un dato');
  if (d.red && campo === 'usuario') {
    const red = RED_LBL[d.red] || d.red;
    return hayValor(d.despues) ? `cambió el usuario de ${red} a ${comillas(d.despues)}` : `cambió el usuario de ${red}`;
  }
  if (SENSIBLES.has(campo)) return `editó ${lbl}`;
  if (hayValor(d.antes) && hayValor(d.despues)) return `cambió ${lbl} de ${comillas(d.antes)} a ${comillas(d.despues)}`;
  if (hayValor(d.despues)) return `editó ${lbl}: ${comillas(d.despues)}`;
  void c;
  return `editó ${lbl}`;
};

/**
 * La frase de cada código de `accion` (S85), sin quién: "pasó a @ana de Invitado a Aceptó", "editó la dirección".
 * Nunca el valor de un dato de contacto (la base tampoco lo guarda).
 * @type {Record<string, (e: Evento, c: Contexto) => string>}
 */
export const TEXTOS_EVENTO = {
  alta: (e, c) => {
    if (e.propuesta_id != null || c.tipo === 'propuesta') return c.tipo === 'propuesta' ? 'creó la propuesta'
      : `creó la propuesta ${comillas(e.detalle?.nombre)}`;
    return c.tipo === 'campana' ? 'creó la campaña' : `creó la campaña ${comillas(e.detalle?.nombre)}`;
  },
  edito: (e, c) => edito(e.detalle || {}, c),
  estado: (e, c) => {
    const d = e.detalle || {};
    if (d.campo === 'archivada') return d.despues ? 'archivó la campaña' : 'desarchivó la campaña';
    if (e.persona_id || ESTADO_LBL[/** @type {keyof typeof ESTADO_LBL} */ (d.despues)]) {
      const lbl = (/** @type {any} */ x) => ESTADO_LBL[/** @type {keyof typeof ESTADO_LBL} */ (x)] || 'Invitado';
      const quien = deLaPersona(e, c);
      return `pasó${quien ? ' a ' + quien : ''} de ${lbl(d.antes)} a ${lbl(d.despues)}${enDonde(e, c)}`;
    }
    const lbl = (/** @type {any} */ x) => ESTADO_PROPUESTA[x] || String(x ?? '—');
    return `cambió el estado de ${lbl(d.antes)} a ${lbl(d.despues)}${enDonde(e, c)}`;
  },
  agrego: (e, c) => {
    const d = e.detalle || {};
    if (d.que === 'cuenta') return `agregó la cuenta de ${RED_LBL[d.red] || d.red || 'una red'}${hayValor(d.usuario) ? ` (@${d.usuario})` : ''}`;
    if (d.n_agregados != null) {
      const sumo = `sumó ${plural(Number(d.n_agregados), 'creador', 'creadores')}`;
      return Number(d.n_quitados) ? `${sumo} y sacó ${Number(d.n_quitados)}` : sumo;
    }
    const quien = deLaPersona(e, c);
    return quien ? `sumó a ${quien}${enDonde(e, c, 'a')}` : `lo sumó${enDonde(e, c, 'a')}`;
  },
  quito: (e, c) => {
    const d = e.detalle || {};
    if (d.que === 'cuenta') return `quitó la cuenta de ${RED_LBL[d.red] || d.red || 'una red'}`;
    if (d.n_quitados != null) {
      const saco = `sacó ${plural(Number(d.n_quitados), 'creador', 'creadores')}`;
      return Number(d.n_agregados) ? `${saco} y sumó ${Number(d.n_agregados)}` : saco;
    }
    const quien = deLaPersona(e, c);
    return quien ? `sacó a ${quien}${enDonde(e, c, 'de')}` : `lo sacó${enDonde(e, c, 'de')}`;
  },
  responsable: (e, c) => {
    const d = e.detalle || {};
    if (d.cambio === 'sumo') return `dejó a ${nombreDe(c.nombres, d.user_id)} como responsable${enDonde(e, c)}`;
    if (d.cambio === 'salio') return `sacó a ${nombreDe(c.nombres, d.user_id)} de responsables${enDonde(e, c)}`;
    const quien = deLaPersona(e, c);
    return d.despues ? `dejó a ${nombreDe(c.nombres, d.despues)} a cargo${quien ? ' de ' + quien : ''}${enDonde(e, c)}`
      : `dejó sin responsable${quien ? ' a ' + quien : ''}${enDonde(e, c)}`;
  },
  paso: e => {
    const d = e.detalle || {};
    const t = comillas(d.paso);
    switch (d.cambio) {
      case 'alta': return `agregó la tarea ${t}`;
      case 'hecho': return `marcó hecha la tarea ${t}`;
      case 'deshecho': return `desmarcó la tarea ${t}`;
      case 'responsable': return `cambió quién hace la tarea ${t}`;
      case 'vence': return `cambió la fecha de la tarea ${t}`;
      default: return `cambió la tarea ${t}`;
    }
  },
  pieza: (e, c) => {
    const d = e.detalle || {};
    const que = [d.tipo ?? d.formato, d.red ? `de ${RED_LBL[d.red] || d.red}` : ''].filter(Boolean).join(' ');
    const cual = que ? ` (${que})` : '';
    // S87: las piezas comprometidas (piezas_plan) traen `plan_id`
    if (d.plan_id != null) {
      if (d.cambio === 'comprometida') return `comprometió una pieza${cual}${d.fecha ? ` para el ${diaCorto(d.fecha)}` : ''}${enDonde(e, c)}`;
      if (d.cambio === 'fecha') return `cambió la fecha de una pieza comprometida${cual}${d.despues ? ` al ${diaCorto(d.despues)}` : ''}${enDonde(e, c)}`;
      if (d.cambio === 'publicada') return `dejó publicada${d.sin_aprobar ? ' sin aprobación' : ''} una pieza comprometida${cual}${enDonde(e, c)}`;
      // S96: la aprobación (el texto de un comentario interno no llega al historial)
      if (d.cambio === 'por_revisar') return `mandó a revisión una pieza${cual}${enDonde(e, c)}`;
      if (d.cambio === 'cambios') return `pidió cambios en una pieza${cual}${enDonde(e, c)}`;
      if (d.cambio === 'aprobada') return `aprobó una pieza${cual}${enDonde(e, c)}`;
      // S97: lo que escribió el cliente en su revisión (quien lo dice ya es "El cliente")
      if (d.cambio === 'comentario' && d.origen === 'cliente') return `comentó una pieza${cual}${enDonde(e, c)}${d.texto ? `: ${comillas(d.texto)}` : ''}`;
      if (d.cambio === 'comentario') return `comentó una pieza${cual}${enDonde(e, c)}${d.interno ? ', internamente'
        : `, con el cliente${d.texto ? `: ${comillas(d.texto)}` : ''}`}`;
      if (d.cambio === 'pendiente') return `dejó pendiente una pieza comprometida${cual}${enDonde(e, c)}`;
      return `cambió una pieza comprometida${cual}${enDonde(e, c)}`;
    }
    return d.cambio === 'asignada' ? `asignó una publicación${cual}${enDonde(e, c, 'a')}`
      : `registró una publicación${cual}${enDonde(e, c)}`;
  },
  enlace: e => {
    const d = e.detalle || {};
    const verbo = d.cambio === 'revocado' ? 'revocó' : d.cambio === 'renovado' ? 'renovó' : 'creó';
    return `${verbo} el enlace ${ENLACE[d.tipo] || 'público'}`;
  },
  respuesta_cliente: (e, c) => {
    const quien = deLaPersona(e, c);
    return `${DECISION[e.detalle?.decision] || 'respondió'}${quien ? ' sobre ' + quien : ''}`;
  },
  confirmacion: () => 'confirmó la lista',
  formulario: (e, c) => `${e.detalle?.acepta ? 'aceptó' : 'no aceptó'} la invitación${enDonde(e, c, 'a')}`,
  brief: () => 'cambió el brief',
  archivo: () => 'subió un archivo',
};

/**
 * La frase de un cambio, sin quién lo hizo ("pasó a @ana de Invitado a Aceptó en «Verano»"). Lo que no conoce dice
 * "hizo un cambio".
 * @param {Evento} e @param {Contexto} [c]
 * @returns {string}
 */
export const textoEvento = (e, c = {}) => {
  const f = Object.prototype.hasOwnProperty.call(TEXTOS_EVENTO, e.accion) ? TEXTOS_EVENTO[e.accion] : null;
  return (f && f(e, c)) || 'hizo un cambio';
};

/* ---------- las @menciones ---------- */
const sinAc = (/** @type {any} */ s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const esLetra = (/** @type {string | undefined} */ ch) => !!ch && /[\p{L}\p{N}_.]/u.test(ch);
const porNombre = (/** @type {Miembro} */ a, /** @type {Miembro} */ b) => String(a.nombre ?? '').localeCompare(String(b.nombre ?? ''), 'es');

/**
 * Las menciones de una nota: `@Nombre` de alguien del equipo (el nombre más largo primero: "@Ana Prueba" antes que
 * "@Ana"), sin acentos ni mayúsculas. `partes` sirve para pintar la mención resaltada sin `innerHTML` de lo escrito.
 * No cuenta un correo (`hola@...`) ni un nombre que sigue con letras.
 * @param {string} texto @param {readonly Miembro[] | undefined} equipo
 * @returns {{ids: string[], partes: {texto: string, id?: string}[]}}
 */
export const mencionesDe = (texto, equipo) => {
  const t = String(texto ?? '');
  const bajo = sinAc(t);
  const gente = (equipo || []).filter(m => String(m.nombre ?? '').trim())
    .map(m => ({ id: m.user_id, n: sinAc(String(m.nombre).trim()) }))
    .sort((a, b) => b.n.length - a.n.length);
  /** @type {string[]} */
  const ids = [];
  /** @type {{texto: string, id?: string}[]} */
  const partes = [];
  let desde = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '@' || esLetra(t[i - 1])) continue;
    const hit = gente.find(g => bajo.startsWith(g.n, i + 1) && !esLetraSinPunto(t[i + 1 + g.n.length]));
    if (!hit) continue;
    if (i > desde) partes.push({ texto: t.slice(desde, i) });
    partes.push({ texto: t.slice(i, i + 1 + hit.n.length), id: hit.id });
    if (!ids.includes(hit.id)) ids.push(hit.id);
    desde = i + 1 + hit.n.length;
    i = desde - 1;
  }
  if (desde < t.length || !partes.length) partes.push({ texto: t.slice(desde) });
  return { ids, partes };
};
// Después del nombre puede venir un punto o una coma ("@Beto, mañana."), pero no otra letra ("@Betoven").
const esLetraSinPunto = (/** @type {string | undefined} */ ch) => !!ch && /[\p{L}\p{N}_]/u.test(ch);

/**
 * A quién sugerir mientras se escribe `@pre`: primero los nombres que empiezan así, después los que lo contienen,
 * cada grupo por nombre. Sin prefijo, todos.
 * @param {string} prefijo @param {readonly Miembro[] | undefined} equipo @param {number} [max]
 * @returns {Miembro[]}
 */
export const sugerirMencion = (prefijo, equipo, max = 8) => {
  const q = sinAc(prefijo).trim();
  const todos = [...(equipo || [])].filter(m => String(m.nombre ?? '').trim()).sort(porNombre);
  if (!q) return todos.slice(0, max);
  const empieza = todos.filter(m => sinAc(m.nombre).startsWith(q));
  const contiene = todos.filter(m => !sinAc(m.nombre).startsWith(q) && sinAc(m.nombre).includes(q));
  return [...empieza, ...contiene].slice(0, max);
};

/**
 * Si el cursor está escribiendo una mención: dónde empieza la @ y lo que va escrito después (sin espacios). Una @
 * pegada a una letra (un correo) no cuenta.
 * @param {string} texto @param {number} cursor
 * @returns {{inicio: number, prefijo: string} | null}
 */
export const mencionEnCurso = (texto, cursor) => {
  const antes = String(texto ?? '').slice(0, cursor);
  const i = antes.lastIndexOf('@');
  if (i < 0 || esLetra(antes[i - 1])) return null;
  const prefijo = antes.slice(i + 1);
  if (/\s/.test(prefijo) || prefijo.length > 40) return null;
  return { inicio: i, prefijo };
};

/* ---------- cuándo ---------- */
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "2026-11-25" → "25 nov" (una fecha sin hora, como la de una pieza comprometida). @param {any} f */
const diaCorto = f => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(f ?? '')); return m ? `${Number(m[3])} ${MESES[Number(m[2]) - 1]}` : String(f ?? ''); };
const dos = (/** @type {number} */ n) => String(n).padStart(2, '0');
const hora = (/** @type {Date} */ d) => `${dos(d.getHours())}:${dos(d.getMinutes())}`;
const mismoDia = (/** @type {Date} */ a, /** @type {Date} */ b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * Cuándo pasó, corto: "recién", "hace 25 min", "hace 2 h" (de hoy), "ayer 18:40", "12 nov" (este año), "3 mar 2025".
 * En la hora local del aparato.
 * @param {string} iso @param {Date} [ahora]
 * @returns {string}
 */
export const cuandoTexto = (iso, ahora = new Date()) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const min = Math.floor((ahora.getTime() - d.getTime()) / 60000);
  if (min < 1) return 'recién';
  if (mismoDia(d, ahora)) return min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h`;
  const ayer = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - 1);
  if (mismoDia(d, ayer)) return `ayer ${hora(d)}`;
  const fecha = `${d.getDate()} ${MESES[d.getMonth()]}`;
  return d.getFullYear() === ahora.getFullYear() ? fecha : `${fecha} ${d.getFullYear()}`;
};

/** La fecha y hora completas, para el `title`: "17 nov 2026, 08:05". @param {string} iso @returns {string} */
export const cuandoAbsoluto = iso => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}, ${hora(d)}`;
};

/* ---------- las filas ---------- */
/**
 * Una fila de `notas` (lo que devuelve un guardado o Realtime) con la forma de la línea de tiempo.
 * @param {Record<string, any>} f
 * @returns {Evento}
 */
export const notaAEvento = f => ({
  clase: 'nota', id: Number(f.id), actor: f.autor ?? null, origen: 'equipo', accion: 'nota', detalle: {},
  texto: f.texto ?? '', menciones: f.menciones || [], creado: f.creado, editada_en: f.editada_en ?? null,
  recuperado: false, borrada_en: f.borrada_en ?? null, persona_id: f.persona_id ?? null, campana_id: f.campana_id ?? null,
  propuesta_id: f.propuesta_id ?? null,
});

const claveEv = (/** @type {Evento} */ e) => `${e.clase}:${e.id}`;
/**
 * Junta lo que ya había con lo que llegó (otra página, una nota nueva, una editada): sin repetir (lo nuevo manda) y
 * de lo más nuevo a lo más viejo.
 * @param {readonly Evento[]} antes @param {readonly Evento[]} nuevos
 * @returns {Evento[]}
 */
export const juntarEventos = (antes, nuevos) => {
  const m = new Map((antes || []).map(e => [claveEv(e), e]));
  for (const e of nuevos || []) m.set(claveEv(e), e);
  return [...m.values()].sort((a, b) => ms(b.creado) - ms(a.creado) || (a.clase === b.clase ? b.id - a.id : a.clase < b.clase ? -1 : 1));
};

/**
 * A quién se puede mencionar en una ficha: quien puede verla, menos uno mismo. Un creador (y una campaña importada)
 * lo ve todo el equipo; una campaña del Radar, quien la creó y sus responsables; una propuesta, su dueño y sus
 * responsables. Un admin ve todo, pero acá no se sabe quién es admin: la base limpia igual las menciones (S85).
 * @param {{tipo: TipoFicha, recurso: Record<string, any> | null | undefined,
 *   responsables: readonly {campana_id?: any, propuesta_id?: any, user_id: string}[] | undefined,
 *   equipo: readonly Miembro[] | undefined, yo: string | null | undefined}} o
 * @returns {Miembro[]}
 */
export const quienesVen = ({ tipo, recurso, responsables, equipo, yo }) => {
  const todos = [...(equipo || [])].filter(m => m.user_id !== yo).sort(porNombre);
  if (tipo === 'persona' || (tipo === 'campana' && recurso && recurso.origen !== 'radar')) return todos;
  if (!recurso) return [];
  const id = String(recurso.id);
  const ven = new Set([recurso.created_by ?? recurso.owner ?? null]);
  for (const r of responsables || []) {
    if (tipo === 'campana' && r.campana_id != null && String(r.campana_id) === id) ven.add(r.user_id);
    if (tipo === 'propuesta' && r.propuesta_id != null && String(r.propuesta_id) === id) ven.add(r.user_id);
  }
  return todos.filter(m => ven.has(m.user_id));
};

/**
 * El número que acompaña "Historial" en la cabecera: cuántas cosas hay, con "+" si quedan más por leer.
 * @param {number} n @param {boolean} hayMas
 * @returns {string}
 */
export const cuentaHistorial = (n, hayMas) => (n > 0 ? `${n}${hayMas ? '+' : ''}` : '');

/** Dos iniciales para el círculo de cada evento: "Ana Prueba" → "AP", "Beto" → "BE". @param {string} nombre */
export const iniciales = nombre => {
  const p = String(nombre ?? '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '?';
  return (p.length > 1 ? p[0][0] + p[1][0] : p[0].slice(0, 2)).toUpperCase();
};
