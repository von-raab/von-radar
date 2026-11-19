// S92 · Lo puro de la bandeja de avisos (tabla `avisos`, de cada persona). La vista está en vistas/bandeja.js y la base
// en datos/avisos.js. Acá: la frase de cada aviso, adónde lleva, cómo se agrupa por día, la cuenta de la campana, cómo
// se aplica lo que llega en vivo y qué avisos piden además un aviso breve.
//
// Un aviso nunca trae lo que escribió el cliente o el creador (la base lo garantiza): la frase sale de su tipo, sus
// conteos (`detalle.n`, `detalle.aceptan`) y los nombres que hay en memoria. Si un nombre no está (una ficha que ya no
// se ve, una persona que la RLS no deja leer), la frase lo dice de forma genérica.

/** @typedef {'cliente_respondio' | 'cliente_confirmo' | 'creador_respondio' | 'asignacion' | 'mencion' | 'cliente_reviso'} TipoAviso */
/**
 * @typedef {object} Aviso
 * @property {number} id
 * @property {string} [para]
 * @property {string} tipo
 * @property {string | null} [de]
 * @property {string | null} [persona_id]
 * @property {string | null} [campana_id]
 * @property {number | string | null} [propuesta_id]
 * @property {number | null} [nota_id]
 * @property {Record<string, any> | null} [detalle]
 * @property {string | null} [leido_en]
 * @property {string | null} [archivado_en]
 * @property {string} creado
 */
/** @typedef {Record<string, any> | Map<any, any> | ((id: any) => any) | null | undefined} Busqueda */
/**
 * @typedef {{nombres?: Busqueda, campanas?: Busqueda, propuestas?: Busqueda, creadores?: Busqueda, pasos?: Busqueda}} Nombres
 * nombres: uid → nombre de la persona del equipo; creadores: persona_id → "@usuario"; pasos: id → texto del paso.
 */
/** @typedef {{tipo: 'persona' | 'campana' | 'propuesta', id: string, ancla: string | null}} Destino */

/** Los tipos que escribe la base. */
export const TIPOS_AVISO = ['cliente_respondio', 'cliente_confirmo', 'creador_respondio', 'asignacion', 'mencion', 'cliente_reviso'];
/** Quien asignó o mencionó cuando su nombre no se puede leer. */
export const ALGUIEN = 'Alguien del equipo';

/** @param {Busqueda} b @param {any} id @returns {string} */
const buscar = (b, id) => {
  if (id == null || !b) return '';
  const v = typeof b === 'function' ? b(id) : b instanceof Map ? (b.get(id) ?? b.get(String(id))) : b[String(id)];
  return v == null ? '' : String(v).trim();
};
const comillas = (t, si) => (t ? `«${t}»` : si);
/** @param {Aviso} a */
const n = a => Math.max(1, Number(a.detalle?.n) || 1);
const cuantos = (k, uno, varios) => `${k.toLocaleString('es-CL')} ${k === 1 ? uno : varios}`;

/**
 * La frase de un aviso: "El cliente respondió 30 creadores de «Propuesta Verano»", "Ana te asignó 3 creadores en «X»",
 * "Pedro te mencionó en @creador".
 * @param {Aviso} a @param {Nombres} [o]
 * @returns {string}
 */
export const textoAviso = (a, o = {}) => {
  const quien = buscar(o.nombres, a.de) || ALGUIEN;
  const campana = buscar(o.campanas, a.campana_id);
  const propuesta = buscar(o.propuestas, a.propuesta_id);
  const creador = buscar(o.creadores, a.persona_id);
  const d = a.detalle || {};
  switch (a.tipo) {
    case 'cliente_respondio':
      return `El cliente respondió ${cuantos(n(a), 'creador', 'creadores')} de ${comillas(propuesta, 'una propuesta')}`;
    case 'cliente_confirmo':
      return `El cliente confirmó la lista de ${comillas(propuesta, 'una propuesta')}`;
    case 'creador_respondio': {
      const en = comillas(campana, 'una campaña');
      if (n(a) === 1) return `${creador || 'Un creador'} ${d.acepta === false ? 'no aceptó' : 'aceptó'} la invitación a ${en}`;
      const si = Math.max(0, Number(d.aceptan) || 0);
      return `${cuantos(n(a), 'creador', 'creadores')} respondieron el formulario de ${en}: ${si} ${si === 1 ? 'aceptó' : 'aceptaron'}`;
    }
    case 'asignacion': {
      const en = comillas(campana, 'una campaña');
      if (d.que === 'propuesta') return `${quien} te asignó ${propuesta ? `la propuesta «${propuesta}»` : 'una propuesta'}`;
      if (d.que === 'creadores') {
        return n(a) === 1 && creador ? `${quien} te asignó a ${creador} en ${en}`
          : `${quien} te asignó ${cuantos(n(a), 'creador', 'creadores')} en ${en}`;
      }
      if (d.que === 'paso') return `${quien} te asignó ${comillas(buscar(o.pasos, d.paso_id), 'un paso')} en ${en}`;
      return `${quien} te asignó ${campana ? `la campaña «${campana}»` : 'una campaña'}`;
    }
    // S97: el cliente aprobó o pidió cambios en su revisión (agrupado por campaña; nunca trae lo que escribió)
    case 'cliente_reviso': {
      const en = comillas(campana, 'una campaña');
      if (n(a) === 1) {
        const de = creador ? ` de ${creador}` : '';
        return d.decision === 'cambios' ? `El cliente pidió cambios en una pieza${de} en ${en}`
          : `El cliente aprobó una pieza${de} en ${en}`;
      }
      const si = Math.max(0, Number(d.aprobadas) || 0); const no = Math.max(0, Number(d.con_cambios) || 0);
      const partes = [si ? `aprobó ${si}` : '', no ? `pidió cambios en ${no}` : ''].filter(Boolean).join(' y ');
      return `El cliente revisó ${cuantos(n(a), 'pieza', 'piezas')} de ${en}${partes ? `: ${partes}` : ''}`;
    }
    case 'mencion': {
      const donde = a.persona_id != null ? (creador || 'un creador')
        : a.campana_id != null ? comillas(campana, 'una campaña') : comillas(propuesta, 'una propuesta');
      return `${quien} te mencionó en ${donde}`;
    }
    default:
      return 'Tienes un aviso';
  }
};

/**
 * Adónde lleva un aviso: la ficha y, si se puede, dónde dentro (la nota, la fila del creador, el paso).
 * @param {Aviso} a
 * @returns {Destino}
 */
export const destinoDe = a => {
  const d = a.detalle || {};
  /** @type {Destino['tipo']} */
  const tipo = a.tipo === 'mencion'
    ? (a.persona_id != null ? 'persona' : a.campana_id != null ? 'campana' : 'propuesta')
    : (a.campana_id != null ? 'campana' : a.propuesta_id != null ? 'propuesta' : 'persona');
  const id = String(tipo === 'persona' ? a.persona_id : tipo === 'campana' ? a.campana_id : a.propuesta_id);
  let ancla = null;
  if (a.tipo === 'mencion' && a.nota_id != null) ancla = `nota:${a.nota_id}`;
  else if (tipo === 'campana' && d.que === 'paso' && d.paso_id != null) ancla = `paso:${d.paso_id}`;
  else if (a.tipo === 'cliente_reviso') ancla = 'plan';   // S97: "Piezas comprometidas" de la campaña
  else if (tipo === 'campana' && n(a) === 1 && a.persona_id != null
    && (a.tipo === 'creador_respondio' || d.que === 'creadores')) ancla = `creador:${a.persona_id}`;
  return { tipo, id, ancla };
};

const DIA = 86400000;
/** El día local (medianoche) de una fecha, en ms. @param {Date} f */
const inicioDia = f => new Date(f.getFullYear(), f.getMonth(), f.getDate()).getTime();
const GRUPOS = ['Hoy', 'Ayer', 'Esta semana', 'Antes'];
/** @param {Aviso} x @param {Aviso} y */
const masNuevo = (x, y) => String(y.creado).localeCompare(String(x.creado)) || (Number(y.id) - Number(x.id));

/**
 * Agrupa por día ("Hoy", "Ayer", "Esta semana" = de 2 a 7 días atrás, "Antes"), más nuevos primero. Sin los
 * grupos vacíos.
 * @param {Aviso[]} avisos @param {Date} hoy
 * @returns {{titulo: string, avisos: Aviso[]}[]}
 */
export const porDia = (avisos, hoy) => {
  const h = inicioDia(hoy);
  /** @type {Aviso[][]} */
  const g = GRUPOS.map(() => []);
  [...avisos].sort(masNuevo).forEach(a => {
    const dias = Math.round((h - inicioDia(new Date(a.creado))) / DIA);
    g[dias <= 0 ? 0 : dias === 1 ? 1 : dias <= 7 ? 2 : 3].push(a);
  });
  return GRUPOS.map((titulo, i) => ({ titulo, avisos: g[i] })).filter(x => x.avisos.length);
};

/** @param {Aviso} a */
const sinLeer = a => !a.leido_en && !a.archivado_en;
/** Cuántos sin leer (y sin archivar). @param {Aviso[]} avisos */
export const contarNoLeidos = avisos => avisos.filter(sinLeer).length;
/** El número de la campana: hasta 9; después "9+"; sin avisos, vacío. @param {number} k */
export const cuentaCampana = k => (k <= 0 ? '' : k > 9 ? '9+' : String(k));
/** El nombre de la campana para el lector de pantalla, con el número entero. @param {number} k */
export const rotuloCampana = k => (k <= 0 ? 'Avisos: ninguno sin leer' : `Avisos: ${cuantos(k, 'aviso sin leer', 'avisos sin leer')}`);

/**
 * Las dos listas del panel: "Sin leer" y "Leídos" (sin los archivados), cada una más nueva primero.
 * @param {Aviso[]} avisos
 */
export const separarBandeja = avisos => ({
  sinLeer: avisos.filter(sinLeer).sort(masNuevo),
  leidos: avisos.filter(a => a.leido_en && !a.archivado_en).sort(masNuevo),
});

/** @typedef {{tipo: 'INSERT' | 'UPDATE' | 'DELETE', fila: Aviso | null, id: number}} CambioAviso */
/**
 * El payload de Realtime de `avisos` como un cambio, o null si no es de esa tabla o viene mal.
 * @param {any} p
 * @returns {CambioAviso | null}
 */
export const normalizarAviso = p => {
  if (!p || p.table !== 'avisos' || !['INSERT', 'UPDATE', 'DELETE'].includes(p.eventType)) return null;
  if (p.eventType === 'DELETE') return p.old?.id != null ? { tipo: 'DELETE', fila: null, id: Number(p.old.id) } : null;
  return p.new?.id != null ? { tipo: p.eventType, fila: p.new, id: Number(p.new.id) } : null;
};

/**
 * La lista con el cambio aplicado (una nueva): agrega o reemplaza por id, o saca.
 * @param {Aviso[]} lista @param {CambioAviso} c
 * @returns {Aviso[]}
 */
export const aplicarAviso = (lista, c) => {
  const fila = c.fila;
  if (c.tipo === 'DELETE' || !fila) return lista.filter(a => Number(a.id) !== c.id);
  const i = lista.findIndex(a => Number(a.id) === c.id);
  if (i < 0) return [...lista, fila];
  return lista.map((a, j) => (j === i ? fila : a));
};

/**
 * Si el aviso pide además un aviso breve con "Ver": las menciones y los pasos. Las asignaciones de una campaña, una
 * propuesta o creadores ya tienen el suyo (S81 "Te asignaron a «X»", S84 "Te asignaron 3 creadores en «X»").
 * @param {Aviso} a
 */
export const conAvisoBreve = a => a.tipo === 'mencion' || (a.tipo === 'asignacion' && a.detalle?.que === 'paso');

/**
 * Cómo se nombra en el historial de Deshacer.
 * @param {'leer' | 'archivar'} accion @param {number} k
 */
export const queMarcar = (accion, k) => (accion === 'archivar'
  ? `${cuantos(k, 'aviso archivado', 'avisos archivados')}`
  : `${cuantos(k, 'aviso marcado como leído', 'avisos marcados como leídos')}`);
