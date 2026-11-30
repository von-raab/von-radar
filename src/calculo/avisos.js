// Los avisos breves de B (S44): lo puro. La cola (cuántos a la vez, cuándo vence cada uno, la pausa con el
// mouse encima), qué acción admite "Deshacer", la frase de cada acción y la frase de error de un bloque que no
// se pudo leer. El DOM está en ui/avisos.js y ui/esqueleto.js; quien guarda decide qué deshacer.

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

/**
 * Las acciones que se revierten limpio con la misma función con que se guardaron (o su contraria), y por eso avisan
 * con "Deshacer" y entran al historial de la sesión (calculo/deshacer.js). Sacar a alguien de una campaña (al armarla)
 * o de una propuesta, borrar un filtro guardado, cambiar el estado de un creador, quitar una etiqueta de personalidad;
 * desde S68, archivar y desarchivar una campaña; quitar a alguien de una campaña armada; y desde el 2026-11-17 lo del
 * día a día: poner una etiqueta, editar la plantilla de un creador (solo los campos) y "Borrar todo lo editado",
 * marcar una tarea como hecha, guardar y renombrar un filtro, "Agregar a propuesta…", asignar y quitar responsables,
 * el rol de un usuario y las publicaciones (registrar, cambiar una cifra, borrar); desde el 2026-11-18, cerrar y reabrir
 * una campaña armada en el Radar; desde S86, escribir, editar y borrar una nota del Historial (el borrado es suave). Las que tocan algo que otra persona
 * pudo cambiar después lo revisan antes (la versión de la propuesta o de la campaña, el historial de ediciones, la marca
 * de hecho de la tarea) y, si cambió, no se deshacen.
 * No se deshacen: crear o editar una campaña (editar mezcla el brief en `extra` y una llave nueva no se quita con el
 * mismo guardado), "Agregar a campaña…" (sacar las filas borraría el estado, el formulario o las piezas que se les
 * pongan después), importar (cifras o datos: muchas filas sin versión), la foto y las redes de un creador (Storage y
 * `cuentas`), revocar un enlace (no tiene vuelta atrás en la base) y, desde el 2026-11-17, desmarcar una tarea hecha
 * ('desmarcar-tarea', en la vista de la campaña): volver a marcarla la firmaría quien deshace, a esa hora (la base pone
 * `hecho_por` y `hecho_at` al marcar y el cliente no puede escribirlos), así que no quedaría como estaba.
 */
export const ACCIONES_DESHACER = new Set(['sacar-de-campana', 'sacar-de-propuesta', 'borrar-filtro', 'estado-creador',
  'quitar-personalidad', 'archivar-campana', 'desarchivar-campana', 'quitar-de-campana',
  'poner-personalidad', 'editar-creador', 'borrar-ediciones', 'tarea-hecha', 'guardar-filtro', 'renombrar-filtro',
  'agregar-a-propuesta', 'agregar-responsable', 'quitar-responsable', 'cambiar-rol', 'registrar-piezas', 'editar-cifra',
  'borrar-pieza', 'cerrar-campana', 'reabrir-campana',
  // S83: el lote de Creadores y Scouting. "Agregar a campaña…" en lote sí se deshace: quita solo las filas que acaba de
  // crear (recién creadas no tienen estado, formulario ni piezas); etiquetar vuelve atrás solo con los que cambiaron.
  'lote-a-propuesta', 'lote-a-campana', 'lote-poner-etiqueta', 'lote-quitar-etiqueta', 'lote-quitar-de-propuesta',
  'lote-sumar-a-propuesta',
  // S87: las piezas comprometidas (armarlas es una sola entrada)
  'armar-plan', 'fecha-plan', 'agregar-pieza-plan', 'quitar-pieza-plan', 'mover-fechas-plan',
  // S86: las notas del Historial
  'escribir-nota', 'editar-nota', 'borrar-nota',
  // S84: el lote de la vista de la campaña (estado, responsable, quitar) y el responsable de una fila. Deshacer no
  // pisa lo que otra persona cambió después (la base lo revisa) y lo dice.
  'lote-estado-creadores', 'lote-asignar-creadores', 'lote-quitar-de-campana', 'asignar-creador',
  // S88: "¿Qué sigue?" de Mi día (crear el próximo paso; Deshacer lo borra)
  'proximo-paso',
  // S89: los recordatorios (crear se deshace borrándolo; posponer y marcar hecho, volviendo a lo de antes)
  'crear-recordatorio', 'posponer-recordatorio', 'recordatorio-hecho',
  // S91: la estrella (agregar se deshace quitándolo; quitar, volviéndolo a poner en su lugar)
  'agregar-favorito', 'quitar-favorito',
  // S92: la bandeja (marcar todo como leído vuelve a dejarlos sin leer; archivar, lo devuelve)
  'leer-avisos', 'archivar-aviso',
  // S94: "Revisar publicaciones" de una campaña (Deshacer suelta lo que asignó: una sola entrada)
  'revisar-publicaciones',
  // S102: Ajustes → Captura automática (un interruptor, el actor o los topes: una entrada) y el tope propio de una campaña
  'ajustes-captura', 'tope-captura-campana',
  // S96: la aprobación de una pieza. Un cambio de estado vuelve al anterior si nadie la movió después (la base lo
  // revisa) y se lleva el comentario que trajo; el borrador vuelve al de antes; un comentario suelto se borra (y uno
  // borrado se vuelve a escribir: revisión final de la v5).
  'pieza-a-revision', 'pieza-cambios', 'pieza-aprobada', 'pieza-reabierta', 'borrador-pieza', 'comentar-pieza',
  'borrar-comentario-pieza',
  // S103 (C4): un link nuevo en una pieza aprobada la vuelve a Por revisar; Deshacer devuelve el link y el estado
  'borrador-a-revision']);
/** @param {string} accion */
export const admiteDeshacer = accion => ACCIONES_DESHACER.has(accion);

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

