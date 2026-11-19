// S90 · Los atajos de teclado de B, a la vista y en un solo `keydown`. Lo que hay y cómo se lee cada uno está en
// calculo/atajos.js (ATAJOS); acá:
// - `montarAtajos(mapa)`: el único `keydown` del documento para los atajos de todo el Radar y de una ficha. Cada módulo
//   registra qué hace su atajo por id (`registrarAtajos({recordar: () => …})`); si la acción devuelve `false` (por
//   ejemplo, H sin una ficha abierta), la tecla sigue de largo. Deshacer (ui/avisos.js), Esc (cada capa) y los de una
//   lista (ui/seleccion.js) tienen su propio oyente, con las teclas del mismo registro.
// - `conAtajo(boton, id, nombre)` y `attrsAtajo(id, nombre)`: el tooltip "Buscar (⌘ K)" y `aria-keyshortcuts`.
// - El interruptor "Atajos de una sola tecla" (WCAG 2.1.4): preferencia del aparato en `store`, encendido por defecto.
//   Apagado, X, N, H, G…, / y ? no hacen nada (los tooltips dejan de nombrarlos); Ctrl/⌘ y Esc siguen.
import { store } from './store.js';
import { esB } from './version.js';
import { esc } from './formato.js';
import { atajo, textoAtajo, ariaAtajo, resolverTecla, secuencia, escribiendo } from '../calculo/atajos.js';

/** La preferencia del aparato. */
export const PREF_UNA_TECLA = 'radar_atajos_una_tecla';
/** ¿Están encendidos los atajos de una sola tecla? (encendidos si nunca se tocó) */
export const unaTeclaActiva = () => store.get(PREF_UNA_TECLA, true) !== false;

export const esMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

/**
 * El tooltip y el atajo para el lector de pantalla de un atajo: {title, aria} ("Buscar (⌘ K)", "Control+K Meta+K").
 * Uno de una sola tecla con el interruptor apagado no se nombra.
 * @param {string} id @param {string} [nombre]
 */
export const rotuloAtajo = (id, nombre) => {
  const a = atajo(id);
  const n = nombre ?? a?.corto ?? '';
  if (!a || (a.unaTecla && !unaTeclaActiva())) return { title: n, aria: '' };
  return { title: `${n} (${textoAtajo(a, esMac())})`, aria: ariaAtajo(a) };
};

/** Los botones fijos ya marcados, para ponerlos al día si cambia el interruptor. */
/** @type {Map<{title: string, setAttribute: Function, removeAttribute: Function}, {id: string, nombre?: string}>} */
const MARCADOS = new Map();

/**
 * Pone en un botón el tooltip con su atajo y `aria-keyshortcuts`.
 * @param {{title: string, setAttribute: (k: string, v: string) => void, removeAttribute: (k: string) => void} | null} boton
 * @param {string} id el del registro @param {string} [nombre] el del botón, si no es el `corto` del registro
 */
export const conAtajo = (boton, id, nombre) => {
  if (!boton) return;
  MARCADOS.set(boton, { id, nombre });
  const r = rotuloAtajo(id, nombre);
  boton.title = r.title;
  if (r.aria) boton.setAttribute('aria-keyshortcuts', r.aria); else boton.removeAttribute('aria-keyshortcuts');
};

/**
 * Lo mismo para un template string: ` title="Recordarme (H)" aria-keyshortcuts="H"`.
 * @param {string} id @param {string} [nombre]
 */
export const attrsAtajo = (id, nombre) => {
  const r = rotuloAtajo(id, nombre);
  return ` title="${esc(r.title)}"${r.aria ? ` aria-keyshortcuts="${esc(r.aria)}"` : ''}`;
};

/** "⌘ K" para la columna de ⌘K, o '' si no hay o está apagado. @param {string | undefined} id */
export const kbdAtajo = id => {
  const a = id ? atajo(id) : undefined;
  return !a || (a.unaTecla && !unaTeclaActiva()) ? '' : textoAtajo(a, esMac());
};

/** Enciende o apaga los atajos de una sola tecla en este aparato. @param {boolean} on */
export const fijarUnaTecla = on => {
  store.set(PREF_UNA_TECLA, !!on);
  MARCADOS.forEach((v, b) => conAtajo(b, v.id, v.nombre));
  document.dispatchEvent(new CustomEvent('radar:atajos'));
};

/** @type {Record<string, (e: KeyboardEvent) => unknown>} */
const HACER = {};
/** Registra qué hace cada atajo (por su id). Devolver `false` deja pasar la tecla. @param {typeof HACER} mapa */
export const registrarAtajos = mapa => { Object.assign(HACER, mapa); };

// algo encima de todo: la paleta, la ayuda, "Recordarme", Kal.AI
const hayEncima = () => !!document.querySelector('dialog[open]') || !!document.getElementById('tutw')?.classList.contains('on');

let montado = false;
/**
 * El único `keydown` de los atajos (main.js lo monta una vez). Solo en B: en A, Ctrl/⌘ K y las demás son del navegador.
 * @param {typeof HACER} [mapa]
 */
export const montarAtajos = (mapa = {}) => {
  registrarAtajos(mapa);
  if (montado) return;
  montado = true;
  const sec = secuencia();
  document.addEventListener('keydown', e => {
    if (!esB() || e.defaultPrevented || e.isComposing) return;
    const id = resolverTecla(e, { enCampo: escribiendo(e.target), unaTecla: unaTeclaActiva(), conDialogo: hayEncima(),
      ahora: Date.now(), sec });
    if (!id || id === 'espera') return;
    const hacer = HACER[id];
    if (!hacer || hacer(e) === false) return;
    e.preventDefault();
  });
};
