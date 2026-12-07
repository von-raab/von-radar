// Los avisos breves de B (S44): lo puro. La cola (cuántos a la vez, cuándo vence cada uno, la pausa con el
// mouse encima), la frase de cada acción y la frase de error de un bloque que no se pudo leer. El DOM está en
// ui/avisos.js y ui/esqueleto.js. Qué se deshace lo decide quien guarda: su aviso trae "Deshacer" solo si pasa con qué
// volver atrás (lo que no se deshace y por qué: docs/arquitectura/vivo-y-guardado.md, "Lo que no se deshace").

/** Lo que dura un aviso a la vista, en ms. */
export const DURACION_AVISO = 5000;
/** Cuántos avisos caben a la vez: con uno más se va el más viejo. */
export const MAX_AVISOS = 3;

/**
 * @typedef {{texto: string, hacer: () => unknown}} Accion
 * @typedef {{id: number, texto: string, deshacer: (() => unknown) | null, accion: Accion | null, clave: string | null,
 *   fijo: boolean, vence: number, resta: number | null}} Aviso
 * `resta`: con la cola en pausa, lo que le faltaba al aviso; si no, null. `fijo`: no vence solo (S47: "Hay cambios
 * nuevos de otra persona · Actualizar" espera a que la persona decida). `clave`: los avisos de un mismo origen
 * ('vivo') se reemplazan en vez de apilarse.
 */

/**
 * La cola de avisos. Los tiempos llegan por parámetro (`ahora`, en ms) para probarla sin relojes.
 * @param {{duracion?: number, max?: number}} [opciones]
 */
export const crearColaAvisos = ({ duracion = DURACION_AVISO, max = MAX_AVISOS } = {}) => {
  /** @type {Aviso[]} */
  let avisos = [];
  let n = 0, pausada = false;
  return {
    /**
     * @param {{texto: string, deshacer?: (() => unknown) | null, accion?: Accion | null, clave?: string | null,
     *   fijo?: boolean, duracion?: number}} que
     * @param {number} ahora
     * @returns {Aviso}
     */
    agregar: ({ texto, deshacer = null, accion = null, clave = null, fijo = false, duracion: dura = duracion }, ahora) => {
      const a = { id: ++n, texto, deshacer: deshacer || null, accion: accion || null, clave: clave || null, fijo: !!fijo,
        vence: fijo ? Infinity : ahora + dura, resta: pausada ? (fijo ? Infinity : dura) : null };
      avisos.push(a);
      while (avisos.length > max) {
        const i = avisos.findIndex(x => !x.fijo);
        avisos.splice(i < 0 ? 0 : i, 1);
      }
      return a;
    },
    /** @param {number} ahora */
    pausar: ahora => {
      if (pausada) return;
      pausada = true;
      avisos.forEach(a => { a.resta = Math.max(0, a.vence - ahora); });
    },
    /** @param {number} ahora */
    reanudar: ahora => {
      if (!pausada) return;
      pausada = false;
      avisos.forEach(a => { a.vence = ahora + (a.resta ?? 0); a.resta = null; });
    },
    /** Saca y devuelve los que vencieron (ninguno en pausa). @param {number} ahora */
    vencidos: ahora => {
      if (pausada) return [];
      const fuera = avisos.filter(a => a.vence <= ahora);
      avisos = avisos.filter(a => a.vence > ahora);
      return fuera;
    },
    /** Los ms hasta el próximo vencimiento; null si no hay avisos o la cola está en pausa. @param {number} ahora */
    proximo: ahora => {
      const vencen = avisos.filter(a => !a.fijo);
      return pausada || !vencen.length ? null : Math.max(0, Math.min(...vencen.map(a => a.vence)) - ahora);
    },
    /** Saca y devuelve los de una clave. @param {string} clave @returns {Aviso[]} */
    quitarClave: clave => {
      const fuera = avisos.filter(a => a.clave === clave);
      avisos = avisos.filter(a => a.clave !== clave);
      return fuera;
    },
    /** @param {number} id @returns {Aviso | null} */
    quitar: id => {
      const a = avisos.find(x => x.id === id) || null;
      avisos = avisos.filter(x => x !== a);
      return a;
    },
    lista: () => [...avisos],
  };
};

/** @type {Record<string, string>} */
const TEXTOS = {
  'guardar-filtro': 'Filtro guardado',
  'ajustes-captura': 'Captura automática',
  'tope-captura-campana': 'Tope de captura de la campaña',
  'borrar-filtro': 'Filtro borrado',
  'renombrar-filtro': 'Filtro renombrado',
  'estado-creador': 'Estado cambiado',
  'agregar-a-campana': 'Agregado a la campaña',
  'agregar-a-propuesta': 'Agregado a la propuesta',
  'sacar-de-campana': 'Sacado de la campaña',
  'sacar-de-propuesta': 'Sacado de la propuesta',
  'quitar-de-campana': 'Quitado de la campaña',
  'quitar-personalidad': 'Etiqueta quitada',
  'poner-personalidad': 'Etiqueta puesta',
  'tarea-hecha': 'Tarea marcada',
  'editar-campana': 'Campaña guardada',
  'archivar-campana': 'Campaña archivada',
  'desarchivar-campana': 'Campaña de vuelta',
  'cerrar-campana': 'Campaña cerrada',
  'reabrir-campana': 'Campaña reabierta',
  'armar-plan': 'Piezas comprometidas creadas',
  'fecha-plan': 'Fecha cambiada',
  'agregar-pieza-plan': 'Pieza agregada',
  'quitar-pieza-plan': 'Pieza quitada',
  'mover-fechas-plan': 'Fechas movidas',
  'escribir-nota': 'Nota guardada',
  'editar-nota': 'Nota editada',
  'borrar-nota': 'Nota borrada',
  'proximo-paso': 'Paso agregado',
  'crear-recordatorio': 'Recordatorio creado',
  'posponer-recordatorio': 'Recordatorio pospuesto',
  'recordatorio-hecho': 'Recordatorio hecho',
  'agregar-favorito': 'Agregado a favoritos',
  'quitar-favorito': 'Quitado de favoritos',
  'leer-avisos': 'Avisos marcados como leídos',
  'archivar-aviso': 'Aviso archivado',
  'pieza-a-revision': 'Enviada a revisión',
  'pieza-cambios': 'Cambios pedidos',
  'pieza-aprobada': 'Pieza aprobada',
  'pieza-reabierta': 'Pieza reabierta',
  'borrador-pieza': 'Borrador guardado',
  'borrador-a-revision': 'Link nuevo, vuelve a Por revisar',
  'comentar-pieza': 'Comentario guardado',
  'borrar-comentario-pieza': 'Comentario borrado',
};
/**
 * La frase del aviso de una acción ("Filtro guardado"), con el detalle después de dos puntos si lo hay.
 * @param {string} accion
 * @param {string} [detalle]
 */
export const textoAviso = (accion, detalle = '') => (TEXTOS[accion] || 'Guardado') + (detalle ? `: ${detalle}` : '');

/**
 * La frase de un bloque que no se pudo leer: qué falló y, si alguna vez se leyó bien, a qué hora. El verbo concuerda
 * con `que` por su primera palabra, el determinante: los plurales (las, los, tus, sus, estas…) terminan en "s"; "esta
 * pantalla" o "el equipo" van en singular (auditoría de fiabilidad, 2026-11-18).
 * @param {string} que "las campañas", "esta pantalla"
 * @param {string | null} ultimaBien "10:42"
 */
export const fraseError = (que, ultimaBien) =>
  (/^\S*s\s/i.test(que) ? 'No se pudieron cargar ' : 'No se pudo cargar ') + que + '.' +
  (ultimaBien ? ` Última vez bien: ${ultimaBien}.` : '');

/** "09:05" de una fecha (null sin fecha). @param {Date | null | undefined} d */
export const horaCorta = d => d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : null;

/**
 * Vuelve a poner un id donde estaba (para deshacer "sacar de la propuesta"). No cambia la lista que recibe.
 * @param {readonly string[]} lista
 * @param {string} id
 * @param {number} pos
 */
export const reinsertar = (lista, id, pos) => {
  if (lista.includes(id)) return [...lista];
  const l = [...lista];
  l.splice(Math.min(Math.max(0, pos), l.length), 0, id);
  return l;
};

/**
 * Bug #24: cómo volver a encontrar el elemento desde donde se hizo la acción, después de "Deshacer" (si la vista se
 * repintó, es otro nodo con el mismo id o los mismos data-*: la fila que volvió, la casilla del mismo creador). El
 * selector con la etiqueta y el id, o la etiqueta y todos sus data-*; null si no tiene ni uno ni otro.
 * @param {{etiqueta: string, id?: string, datos?: Record<string, string | undefined>} | null} huella
 * @returns {string | null}
 */
export const selectorDeHuella = huella => {
  if (!huella?.etiqueta) return null;
  const valor = v => `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const etiqueta = huella.etiqueta.toLowerCase();
  if (huella.id) return `${etiqueta}[id=${valor(huella.id)}]`;
  const datos = Object.entries(huella.datos || {}).filter(([, v]) => v != null);
  if (!datos.length) return null;
  const guiones = k => k.replace(/[A-Z]/g, m => '-' + m.toLowerCase());
  return etiqueta + datos.map(([k, v]) => `[data-${guiones(k)}=${valor(v)}]`).join('');
};

