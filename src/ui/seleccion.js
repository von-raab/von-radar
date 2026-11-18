// S83 · La selección múltiple (solo en B; la usan Creadores y Scouting, y después S84 y S93). Engancha a uno o más
// contenedores lo que manda calculo/seleccion.js (crearSeleccion): el clic en una casilla, Shift + clic para el rango
// (del último marcado al actual, en el orden de la vista), X para la fila o tarjeta con foco, Ctrl/⌘ A con el foco en
// la lista para todo lo filtrado (no solo la página) y Esc para quitar la selección. Dentro de un campo de texto, X y
// Ctrl/⌘ A hacen lo de siempre.
//
// Lo que pinta la vista: cada fila o tarjeta lleva `data-sel-id="<id>"` y su casilla sale de `casillaSel`
// (`<input type="checkbox" data-sel="<id>">`, con "Elegir @usuario" para el lector de pantalla). Al cambiar, este
// módulo deja las casillas marcadas y la clase `elegida` en las filas sin repintar, y llama a `alCambiar`.
import { esc } from './formato.js';
import { crearSeleccion, teclaSeleccion } from '../calculo/seleccion.js';

/**
 * La casilla de una fila o tarjeta.
 * @param {string} id @param {string} usuario @param {boolean} on @param {string} [clase]
 */
export const casillaSel = (id, usuario, on, clase = 'selcas') => `<input type="checkbox" class="${clase}" data-sel="${esc(id)}"
  aria-label="Elegir @${esc(usuario || '')}"${on ? ' checked' : ''}>`;

const TEXTO = new Set(['text', 'search', 'email', 'number', 'password', 'tel', 'url', 'date', 'datetime-local', 'month',
  'time', 'week']);
/** ¿El foco está en un campo de texto? (una casilla o un botón no lo son) @param {EventTarget | null} t */
const enCampoDeTexto = t => {
  if (!(t instanceof Element)) return false;
  if (t.closest('textarea, select, [contenteditable="true"], [role="combobox"]')) return true;
  return t instanceof HTMLInputElement && TEXTO.has(t.type);
};

/**
 * @param {HTMLElement | HTMLElement[]} contenedor dónde están las filas o tarjetas (los nodos se quedan aunque se
 *   repinte lo de adentro)
 * @param {{ids: () => readonly string[], alCambiar?: (e: {sel: ReadonlySet<string>, n: number}) => void,
 *   activo?: () => boolean}} o `ids`: todo lo filtrado, en el orden de la vista; `activo`: si la selección está a la
 *   vista (en A o en otro modo, las teclas no hacen nada)
 */
export const montarSeleccion = (contenedor, { ids, alCambiar, activo = () => true }) => {
  const conts = Array.isArray(contenedor) ? contenedor : [contenedor];
  const sincronizar = () => conts.forEach(c => {
    c.querySelectorAll('input[data-sel]').forEach(el => {
      /** @type {HTMLInputElement} */ (el).checked = s.tiene(/** @type {HTMLElement} */ (el).dataset.sel || ''); });
    c.querySelectorAll('[data-sel-id]').forEach(el =>
      el.classList.toggle('elegida', s.tiene(/** @type {HTMLElement} */ (el).dataset.selId || '')));
  });
  const s = crearSeleccion({ ids, alCambiar: e => { sincronizar(); alCambiar?.(e); } });
  conts.forEach(c => {
    // la casilla es de la selección y nada más: el clic no abre la ficha (el listener de acciones está en el body)
    c.addEventListener('click', e => {
      const cas = e.target instanceof Element ? e.target.closest('input[data-sel]') : null;
      if (!(cas instanceof HTMLInputElement) || !activo()) return;
      e.stopPropagation();
      s.clic(cas.dataset.sel || '', { on: cas.checked, shift: e.shiftKey });
    });
    c.addEventListener('keydown', e => {
      if (!activo()) return;
      const accion = teclaSeleccion(e, { enCampo: enCampoDeTexto(e.target) });
      if (!accion) return;
      const fila = e.target instanceof Element ? e.target.closest('[data-sel-id]') : null;
      const foco = fila instanceof HTMLElement ? fila.dataset.selId || null : null;
      if (s.tecla(accion, foco)) { e.preventDefault(); e.stopPropagation(); }
    });
  });
  return { ...s, sincronizar };
};
