// Las capas modales que no son <dialog> nativo (2026-11-17, teclado y accesibilidad): la ficha (#ficha, con su fondo
// #ovl), el modal general #cmpw (duelo, Agregar creador, Editar plantilla, noticias, exportar, propuestas guardadas),
// el «?» de los gráficos (#nfow) y la propuesta de Scouting (#propw). Se comportan como un <dialog> con showModal():
// - En B, al abrir, todo lo demás del body queda `inert` (salvo los <dialog>, los avisos y lo que se anuncia, Kal.AI,
//   el fondo de la ficha y la franja del error de guardado, S113), el diálogo lleva aria-modal y el foco entra: al campo que diga quien abre o al título.
//   Tab y Shift+Tab dan la vuelta adentro.
// - Escape cierra solo la de más arriba y al cerrar el foco vuelve a lo que lo tenía al abrir (si el foco estaba
//   adentro). Cerrada, la capa queda `inert`.
// - Con un <dialog> nativo abierto encima, sus teclas son de él: Escape, Tab y Enter (S113).
// Quien abre sigue poniendo y sacando su clase `.on`: acá solo se maneja el foco y el resto de la página.

/** Lo que nunca queda inert detrás de una capa. */
export const LIBRES = 'dialog, script, #tutw, #ovl, #guardadoFranja, [role="status"], [role="alert"], [role="tooltip"]';
/** El título al que va el foco si quien abre no dice otra cosa. */
export const TITULO = 'h1, h2, h3';
/** Lo que se puede enfocar dentro de una capa (más lo que tenga tabindex, también -1: así se ubica el foco actual). */
export const TABULABLES = 'a[href], button, input, select, textarea, summary, [tabindex]';

const inerte = el => { for (let x = el; x; x = x.parentElement) if (x.inert) return true; return false; };

/**
 * @param {{doc: Document, modal?: () => boolean, libre?: (el: Element) => boolean,
 *   visible?: (el: HTMLElement) => boolean}} o modal: si la capa aísla la página (en B); libre: lo que no se toca
 */
export const crearCapas = ({
  doc,
  modal = () => true,
  libre = el => el.matches(LIBRES),
  visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
}) => {
  /** @type {{capa: HTMLElement, dialogo: HTMLElement, cerrar?: () => void, foco?: HTMLElement | null,
   *   volver: HTMLElement | null, modal: boolean}[]} */
  const pila = [];
  const puestos = new Set();   // a quiénes les puso inert este ayudante (solo esos se devuelven)

  const tabulable = el => !el.disabled && el.tabIndex >= 0 && !inerte(el) && visible(el);
  const destino = c => {
    if (c.foco?.isConnected && !inerte(c.foco)) return c.foco;
    const t = c.dialogo.querySelector(TITULO);
    if (t) { if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1'); return t; }
    const primero = [...c.capa.querySelectorAll(TABULABLES)].find(tabulable);
    if (primero) return primero;
    c.dialogo.setAttribute('tabindex', '-1');
    return c.dialogo;
  };
  const rotular = dialogo => {
    const t = dialogo.querySelector(TITULO); if (!t) return;
    if (!t.id) t.id = (dialogo.id || 'capa') + 'Tit';
    dialogo.setAttribute('aria-labelledby', t.id);
  };
  // devuelve lo puesto y aísla de nuevo para la capa modal de más arriba
  const aislar = () => {
    for (const el of puestos) el.inert = false;
    puestos.clear();
    const arriba = [...pila].reverse().find(c => c.modal);
    if (!arriba) return;
    for (let n = arriba.capa; n.parentElement; n = n.parentElement) {
      for (const h of n.parentElement.children) {
        if (h === n || h.inert || libre(h)) continue;
        h.inert = true; puestos.add(h);
      }
      if (n.parentElement === doc.body) break;
    }
  };
  const perdido = a => !a || a === doc.body || !a.isConnected;

  /**
   * @param {HTMLElement} capa lo que se muestra con `.on`
   * @param {{dialogo?: HTMLElement, cerrar?: () => void, foco?: HTMLElement | null}} [o] dialogo: el role="dialog"
   *   (si no es la capa); cerrar: lo que hace Escape; foco: dónde entra el foco (por defecto, el título)
   */
  const abrir = (capa, o = {}) => {
    const a = /** @type {HTMLElement | null} */ (doc.activeElement);
    const ya = pila.find(c => c.capa === capa);
    if (ya) pila.splice(pila.indexOf(ya), 1);
    const c = ya || { capa, volver: perdido(a) || capa.contains(a) ? null : a };
    Object.assign(c, { dialogo: o.dialogo || capa, cerrar: o.cerrar ?? c.cerrar, foco: o.foco ?? null, modal: modal() });
    pila.push(c);
    puestos.delete(capa);
    capa.inert = false;
    if (c.modal) c.dialogo.setAttribute('aria-modal', 'true'); else c.dialogo.removeAttribute('aria-modal');
    rotular(c.dialogo);
    aislar();
    if (!c.modal) return;
    // al abrir, el foco entra; si ya estaba abierta (otro contenido), solo si se perdió al volver a pintarla
    const ahora = /** @type {HTMLElement | null} */ (doc.activeElement);
    if (!ya || perdido(ahora)) destino(c).focus({ preventScroll: true });
  };

  /** @param {HTMLElement} capa */
  const cerrar = capa => {
    const i = pila.findIndex(c => c.capa === capa);
    puestos.delete(capa);
    if (i < 0) { capa.inert = true; return; }
    const [c] = pila.splice(i, 1);
    const a = /** @type {HTMLElement | null} */ (doc.activeElement);
    const adentro = perdido(a) || capa.contains(a);
    c.dialogo.removeAttribute('aria-modal');
    capa.inert = true;
    aislar();   // primero se libera la página: recién ahí el botón de origen se puede enfocar
    if (!adentro) return;
    if (c.volver?.isConnected && !inerte(c.volver)) { c.volver.focus({ preventScroll: true }); return; }
    const arriba = pila[pila.length - 1];
    if (arriba?.modal) destino(arriba).focus({ preventScroll: true });
  };

  /** @param {KeyboardEvent} e el keydown del documento */
  const tecla = e => {
    const c = pila[pila.length - 1]; if (!c) return;
    // Un <dialog> nativo abierto encima (Recordarme sobre la ficha, Posponer…) maneja sus teclas: Escape, Tab y Enter.
    // S113 (UX-2): antes Tab se iba a la capa de abajo, inert detrás del diálogo, y no avanzaba.
    if (doc.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (e.defaultPrevented) return;
      c.cerrar?.();
      return;
    }
    if (e.key !== 'Tab' || !c.modal) return;
    const a = /** @type {HTMLElement | null} */ (doc.activeElement);
    const todos = [...c.capa.querySelectorAll(TABULABLES)].filter(el => el === a || tabulable(el));
    const tabs = todos.filter(tabulable);
    if (!tabs.length) { e.preventDefault(); return; }
    const i = a ? todos.indexOf(a) : -1;
    if (i < 0 && a && !perdido(a) && c.capa.contains(a)) return;   // en algo de adentro que no es un control: sigue solo
    // en un control con otro más allá, Tab sigue solo; si no (el último, o el foco afuera o perdido), da la vuelta
    if (i >= 0 && (e.shiftKey ? todos.slice(0, i) : todos.slice(i + 1)).some(tabulable)) return;
    e.preventDefault();
    tabs[e.shiftKey ? tabs.length - 1 : 0].focus();
  };

  return { abrir, cerrar, tecla, abierta: capa => pila.some(c => c.capa === capa) };
};

// La instancia del Radar: aísla la página.
/** @type {ReturnType<typeof crearCapas> | null} */
let capas = null;
const radar = () => (capas ||= crearCapas({ doc: document }));

/** Abre una capa (ya con su `.on`). @param {HTMLElement} capa @param {Parameters<ReturnType<typeof crearCapas>['abrir']>[1]} [o] */
export const abrirCapa = (capa, o) => radar().abrir(capa, o);
/** Cierra una capa (ya sin su `.on`). @param {HTMLElement} capa */
export const cerrarCapa = capa => radar().cerrar(capa);
/** Escape y Tab de las capas. main.js lo monta al arrancar. */
export const montarCapas = () => document.addEventListener('keydown', e => radar().tecla(e));
