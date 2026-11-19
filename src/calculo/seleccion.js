// S83 · La selección múltiple de Creadores y Scouting (solo en B): lo puro. Marcar uno, el rango con Shift + clic,
// todo lo filtrado, cuántos elegidos no se ven con el filtro de ahora, el tope de una acción en lote y qué tecla es de
// la selección (X, Ctrl/⌘ A, Esc). El DOM y los clics están en ui/seleccion.js; las acciones, en vistas/lote.js.

import { atajo, coincide } from './atajos.js';

/** Cuántos creadores admite una acción en lote: con más, la barra deshabilita las acciones y dice por qué. */
export const TOPE_LOTE = 500;

/**
 * Marca al que no estaba y desmarca al que estaba. No cambia la que recibe.
 * @param {ReadonlySet<string>} sel @param {string} id @returns {Set<string>}
 */
export const alternar = (sel, id) => {
  const s = new Set(sel);
  if (s.has(id)) s.delete(id); else s.add(id);
  return s;
};

/**
 * Pone (o saca, con `on` en false) varios a la vez. No cambia la que recibe.
 * @param {ReadonlySet<string>} sel @param {Iterable<string>} ids @param {boolean} on @returns {Set<string>}
 */
export const marcar = (sel, ids, on) => {
  const s = new Set(sel);
  for (const id of ids) { if (on) s.add(id); else s.delete(id); }
  return s;
};

/**
 * Shift + clic: los ids del último marcado (`ancla`) al actual, en el orden de la vista, los dos incluidos. Sin ancla,
 * o si alguno de los dos ya no está en la vista, solo el actual.
 * @param {readonly string[]} ids el orden de la vista (todo lo filtrado)
 * @param {string | null | undefined} ancla
 * @param {string} id
 * @returns {string[]}
 */
export const rango = (ids, ancla, id) => {
  const a = ancla == null ? -1 : ids.indexOf(ancla), b = ids.indexOf(id);
  if (a < 0 || b < 0) return [id];
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
};

/** Ctrl/⌘ A: todos los del filtro, no solo la página. @param {Iterable<string>} ids @returns {Set<string>} */
export const todoLoFiltrado = ids => new Set(ids);

/**
 * Cómo está la selección frente a lo que se ve: cuántos van, si están todos los visibles, si solo algunos y cuántos
 * elegidos ya no se ven con este filtro (para decirlo: la selección no se pierde al filtrar).
 * @param {ReadonlySet<string>} sel
 * @param {readonly string[]} visibles todo lo filtrado
 * @returns {{n: number, todosVisibles: boolean, algunos: boolean, fueraDeVista: number}}
 */
export const estadoSeleccion = (sel, visibles) => {
  const ver = new Set(visibles);
  let dentro = 0;
  for (const id of sel) if (ver.has(id)) dentro++;
  const todosVisibles = ver.size > 0 && dentro === ver.size;
  return { n: sel.size, todosVisibles, algunos: dentro > 0 && !todosVisibles, fueraDeVista: sel.size - dentro };
};

/** ¿Son más de los que admite una acción en lote? @param {number} n */
export const sobreTope = n => n > TOPE_LOTE;

const miles = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/**
 * Lo que dice la barra de los elegidos: cuántos van, cuántos no se ven con este filtro y, sobre el tope, el motivo de
 * las acciones deshabilitadas. Los vacíos no se muestran.
 * @param {{n: number, fueraDeVista: number}} e
 * @returns {{n: string, fuera: string, tope: string}}
 */
export const textosSeleccion = ({ n, fueraDeVista }) => ({
  n: `${miles(n)} ${n === 1 ? 'elegido' : 'elegidos'}`,
  fuera: fueraDeVista ? `${miles(fueraDeVista)} ${fueraDeVista === 1 ? 'no se ve' : 'no se ven'} con este filtro` : '',
  tope: sobreTope(n) ? `Elige ${miles(TOPE_LOTE)} o menos` : '',
});

/**
 * ¿Esta tecla es de la selección? X (sin Ctrl, ⌘ ni Alt) marca la fila o tarjeta con foco; Ctrl/⌘ A elige todo lo
 * filtrado; Esc quita la selección. Dentro de un campo de texto, nada: ahí hacen lo de siempre. Las teclas son las del
 * registro de atajos (S90, calculo/atajos.js); con "Atajos de una sola tecla" apagado (`unaTecla: false`), X no hace nada.
 * @param {{key: string, ctrlKey: boolean, metaKey: boolean, shiftKey?: boolean, altKey: boolean}} tecla
 * @param {{enCampo: boolean, unaTecla?: boolean}} donde
 * @returns {'alternar' | 'todo' | 'limpiar' | null}
 */
export const teclaSeleccion = (tecla, { enCampo, unaTecla = true }) => {
  if (enCampo) return null;
  for (const [id, accion] of DE_LA_LISTA) {
    const a = atajo(id);
    if (a && coincide(tecla, a) && (unaTecla || !a.unaTecla)) return accion;
  }
  return null;
};
/** @type {[string, 'alternar' | 'todo' | 'limpiar'][]} */
const DE_LA_LISTA = [['elegir', 'alternar'], ['todo', 'todo'], ['quitar-seleccion', 'limpiar']];

/**
 * El estado de una selección, sin DOM (ui/seleccion.js lo engancha a la página). `ids()` es el orden de la vista (todo
 * lo filtrado): con él se arma el rango de Shift + clic y "todo lo filtrado". `alCambiar` se llama con cada cambio.
 * @param {{ids: () => readonly string[], alCambiar?: (e: {sel: ReadonlySet<string>, n: number}) => void}} o
 */
export const crearSeleccion = ({ ids, alCambiar = () => {} }) => {
  /** @type {Set<string>} */
  let sel = new Set();
  /** @type {string | null} */
  let ancla = null;
  const cambio = () => alCambiar({ sel, n: sel.size });
  return {
    sel: () => sel,
    n: () => sel.size,
    /** @param {string} id */
    tiene: id => sel.has(id),
    /**
     * Un clic en la casilla de `id`, que quedó `on`. Con Shift, todo el rango desde el último marcado queda igual.
     * @param {string} id @param {{on: boolean, shift?: boolean}} c
     */
    clic: (id, { on, shift = false }) => {
      sel = marcar(sel, shift ? rango(ids(), ancla, id) : [id], on);
      ancla = id;
      cambio();
    },
    /**
     * Una tecla de la selección (teclaSeleccion). `foco`: el id de la fila o tarjeta con foco. Devuelve si hizo algo
     * (si no, la tecla sigue su camino: Esc cierra otra cosa).
     * @param {'alternar' | 'todo' | 'limpiar'} accion @param {string | null} foco @returns {boolean}
     */
    tecla: (accion, foco) => {
      if (accion === 'alternar') {
        if (!foco) return false;
        sel = alternar(sel, foco); ancla = foco;
      } else if (accion === 'todo') sel = todoLoFiltrado(ids());
      else {
        if (!sel.size) return false;
        sel = new Set(); ancla = null;
      }
      cambio();
      return true;
    },
    todo: () => { sel = todoLoFiltrado(ids()); cambio(); },
    limpiar: () => { sel = new Set(); ancla = null; cambio(); },
    /** @param {Iterable<string>} lista @param {boolean} on */
    marcar: (lista, on) => { sel = marcar(sel, lista, on); cambio(); },
    /** @param {Iterable<string>} lista */
    fijar: lista => { sel = new Set(lista); cambio(); },
  };
};
