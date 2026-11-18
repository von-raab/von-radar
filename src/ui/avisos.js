// Los avisos breves (S44, solo en B): abajo a la izquierda, confirman lo que se acaba de hacer ("Guardado",
// "Agregado a la campaña", "Filtro guardado", "Estado cambiado") y se van solos a los 5 s; con el mouse o el foco
// encima se quedan. Donde la acción se revierte limpio (calculo/avisos.js: admiteDeshacer), traen "Deshacer", que
// llama a lo que pase quien avisa (la misma función de guardado, con lo de antes). La caja es role="status": el
// lector de pantalla lee cada aviso nuevo sin mover el foco. En A, avisar() no hace nada.
// S47 usa la misma caja para lo que cambió otra persona (clave 'vivo': uno a la vez, 8 s), y para "Hay cambios
// nuevos de otra persona" con el botón "Actualizar" (fijo: espera a que la persona decida).
// Bug #24 (teclado): Ctrl/⌘ Z fuera de un campo de texto deshace lo último que se puede deshacer (el aviso está al
// final de la página y dura 5 s: con Tab casi no se llega), y después de apretar un botón del aviso (que se va con
// él) el foco vuelve a donde se hizo la acción, o a lo más cercano que siga en la página, no al body.
// 2026-11-17, "Deshacer" siempre a la vista: todo avisar(…, {deshacer}) entra además al historial de la sesión
// (calculo/deshacer.js, 20 como mucho, en memoria de esta pestaña). Ctrl/⌘ Z y el botón de la barra (ui/deshacer.js)
// deshacen la más nueva aunque su aviso ya se haya ido; el resultado se dice en otro aviso ("Deshecho: …" o "No se
// pudo deshacer: …" con el motivo), que el lector de pantalla lee porque la caja es role="status".
// Lo puro (la cola, los tiempos, el historial) está en calculo/; acá el DOM y el reloj.
import { esc } from './formato.js';
import { esB } from './version.js';
import { fallasDeGuardado } from './guardado.js';
import { crearColaAvisos, DURACION_AVISO, selectorDeHuella } from '../calculo/avisos.js';
import { crearDeshacedor, queDeAviso, esAtajoDeshacer } from '../calculo/deshacer.js';

let DUR = DURACION_AVISO;
let cola = crearColaAvisos();
let reloj = 0;
/** @type {HTMLElement | null} */
let caja = null;
const ahora = () => performance.now();

const nodo = id => caja?.querySelector(`[data-aviso="${id}"]`);
const sacarNodo = id => {
  const el = nodo(id); if (!el) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.remove(); return; }
  el.classList.add('sale');
  setTimeout(() => el.remove(), 140);
};

/* ---------- bug #24: a dónde vuelve el foco ----------
   La huella de un elemento: él mismo, cómo reconocer al que lo reemplace si la vista se repinta (su id o sus data-*)
   y los ids de los contenedores donde estaba (de más cerca a más lejos), tomados cuando todavía estaba en la página.
   `focoAnterior` es la del último elemento fuera de los avisos que tuvo el foco: cuando se avisa, la acción ya pudo
   repintar el botón que la hizo y dejar el foco en el body. */
const ENFOCABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), '
  + 'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** @typedef {{el: Element, selector: string | null, contenedores: string[]}} Huella */
/** @type {Huella | null} */
let focoAnterior = null;
/** Lo que tenía el foco al avisar, por aviso. @type {Map<number, Huella | null>} */
const ORIGEN = new Map();
/** @param {Element} el @returns {Huella} */
const huellaDe = el => {
  const contenedores = [];
  for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) if (x.id) contenedores.push(x.id);
  const datos = el instanceof HTMLElement ? { ...el.dataset } : {};
  return { el, selector: selectorDeHuella({ etiqueta: el.tagName, id: el.id, datos }), contenedores };
};
const sinFoco = () => !document.activeElement || document.activeElement === document.body;
const enAviso = () => !!caja && caja.contains(document.activeElement);
/** @param {Element | null} el */
const ponerFoco = el => {
  if (!(el instanceof HTMLElement) || !el.isConnected || !el.getClientRects().length) return false;
  el.focus({ preventScroll: true });
  return document.activeElement === el;
};
/** @param {Huella | null | undefined} h */
const volverAlOrigen = h => {
  if (!h || ponerFoco(h.el)) return;
  if (h.selector) { try { if (ponerFoco(document.querySelector(h.selector))) return; } catch { /* sigue con los contenedores */ } }
  for (const id of h.contenedores) {
    const c = document.getElementById(id); if (!c) continue;
    if (c.matches(ENFOCABLE) && ponerFoco(c)) return;
    for (const f of c.querySelectorAll(ENFOCABLE)) if (ponerFoco(f)) return;
  }
};

/* ---------- el historial de "Deshacer" (2026-11-17) ----------
   Una entrada por cada aviso con "Deshacer": qué se deshace, la función, el aviso y de dónde vino el foco. Se deshace
   una a la vez (calculo/deshacer.js, crearDeshacedor): mientras una corre, el botón de la barra dice "Deshaciendo…" y
   Ctrl/⌘ Z no hace nada. La entrada sale del historial al empezar (salga bien o no) y su aviso, si sigue a la vista,
   se va. */
const deshacedor = crearDeshacedor({ avisar: (texto, o) => avisar(texto, o), fallas: () => fallasDeGuardado() });
/** Lo último que se puede deshacer y lo que se está deshaciendo. */
export const estadoDeshacer = deshacedor.estado;
/** Quien quiere saber cuando cambia el historial (el botón de la barra). Devuelve cómo dejar de escuchar. */
export const alCambiarDeshacer = deshacedor.alCambiar;
/** Lo que hay en el historial, de la más vieja a la más nueva (para los E2E, por el puente). */
export const entradasDeshacer = () => deshacedor.lista().map(({ id, que }) => ({ id, que }));
/** Olvida todo lo que se podía deshacer (al pasar a A). */
export const vaciarDeshacer = deshacedor.vaciar;

/**
 * Deshace una entrada del historial. `atajo`: vino de Ctrl/⌘ Z; `desdeAviso`: del botón de su aviso. El foco vuelve al
 * origen como en el bug #24: desde el aviso, si estaba en él (o en el body); con el atajo, solo si estaba en el body;
 * desde el botón de la barra, se queda en el botón. Devuelve si se deshizo.
 * @param {import('../calculo/deshacer.js').EntradaDeshacer} e
 * @param {{atajo?: boolean, desdeAviso?: boolean}} [como]
 * @returns {Promise<boolean>}
 */
const deshacerEntrada = async (e, { atajo = false, desdeAviso = false } = {}) => {
  if (deshacedor.estado().ocupado) return false;
  const conFoco = desdeAviso ? (atajo ? sinFoco() : enAviso() || sinFoco()) : atajo && sinFoco();
  const r = await deshacedor.deshacer(e, {
    antes: () => {
      if (e.aviso != null) {
        ORIGEN.delete(e.aviso); CERRAR.delete(e.aviso);
        if (cola.quitar(e.aviso)) { sacarNodo(e.aviso); programar(); }
      }
      if (conFoco) volverAlOrigen(e.origen);
    },
    despues: () => { if ((conFoco || atajo) && (sinFoco() || enAviso())) volverAlOrigen(e.origen); },
  });
  return r === true;
};

/** Deshace lo último que se puede deshacer (el botón de la barra). Devuelve si se deshizo. */
export const deshacerUltimo = () => {
  const e = deshacedor.ultima();
  return e && esB() ? deshacerEntrada(e) : Promise.resolve(false);
};

/**
 * Lo que hace un botón del aviso. "Deshacer" deshace su entrada del historial (si ya no estaba, la de ese aviso:
 * con más de 20 en el historial pudo haberse olvidado). Con el foco en el aviso (o en el body), vuelve al origen al
 * tiro; y si lo que corre después (Deshacer, que repinta) se lo lleva, lo busca de nuevo.
 * @param {number} id @param {string | undefined} que 'deshacer' | 'accion' | 'cerrar'
 */
const usar = (id, que) => {
  if (que === 'deshacer') {
    const e = deshacedor.buscar(x => x.aviso === id) || (() => {
      const a = cola.lista().find(x => x.id === id);
      return a?.deshacer ? { id: -1, que: queDeAviso(a.texto), deshacer: a.deshacer, aviso: id, origen: ORIGEN.get(id) } : null;
    })();
    if (e) void deshacerEntrada(e, { desdeAviso: true });
    return;
  }
  const conFoco = enAviso() || sinFoco();
  const origen = ORIGEN.get(id);
  ORIGEN.delete(id);
  const a = cola.quitar(id);
  sacarNodo(id);
  if (conFoco) volverAlOrigen(origen);
  if (a && que === 'accion' && a.accion) a.accion.hacer();
  else if (a) CERRAR.get(a.id)?.();
  CERRAR.delete(id);
  programar();
};

const programar = () => {
  clearTimeout(reloj);
  const ms = cola.proximo(ahora());
  if (ms == null) return;
  reloj = window.setTimeout(() => { cola.vencidos(ahora()).forEach(a => sacarNodo(a.id)); programar(); }, ms + 5);
};

const montar = () => {
  if (caja?.isConnected) return caja;
  caja = document.createElement('div');
  caja.id = 'avisos';
  caja.className = 'avisos';
  caja.setAttribute('role', 'status');
  caja.setAttribute('aria-live', 'polite');
  const pausar = () => { cola.pausar(ahora()); programar(); };
  const reanudar = () => { cola.reanudar(ahora()); programar(); };
  caja.addEventListener('mouseenter', pausar);
  caja.addEventListener('mouseleave', reanudar);
  caja.addEventListener('focusin', pausar);
  caja.addEventListener('focusout', e => { if (!caja?.contains(/** @type {Node} */ (e.relatedTarget))) reanudar(); });
  caja.addEventListener('click', e => {
    const b = /** @type {HTMLElement} */ (e.target).closest('button[data-aviso-btn]'); if (!b) return;
    usar(Number(/** @type {HTMLElement} */ (b.closest('[data-aviso]')).dataset.aviso), b.dataset.avisoBtn);
  });
  document.body.append(caja);
  return caja;
};

/** Lo que corre al cerrar un aviso con la ✕ (S47: olvidar el cambio pendiente). */
const CERRAR = new Map();

/**
 * Muestra un aviso (solo en B). `deshacer`: lo que revierte la acción; devuelve false (o una promesa de false, o
 * `{ok: false, motivo}`) si no se pudo, y entonces se dice "No se pudo deshacer: …" en vez de "Deshecho: …". Con
 * `deshacer` el aviso entra al historial de la sesión: se puede deshacer con el botón de la barra o Ctrl/⌘ Z aunque
 * el aviso ya se haya ido. `que`: cómo se nombra en el botón ("estado de @ana a Aceptó"); sin él, el texto del aviso
 * (`queDeAviso`). `accion`: otro botón ("Actualizar") en vez de Deshacer. `clave`: reemplaza al aviso anterior con la
 * misma clave (el historial no se toca). `fijo`: no se va solo. `alCerrar`: al apretar la ✕.
 * @param {string} texto
 * @param {{deshacer?: (() => unknown) | null, que?: string | null, accion?: {texto: string, hacer: () => unknown} | null,
 *   clave?: string | null, fijo?: boolean, duracion?: number, alCerrar?: (() => unknown) | null}} [opciones]
 */
export const avisar = (texto, { deshacer = null, que = null, accion = null, clave = null, fijo = false, duracion, alCerrar = null } = {}) => {
  if (!esB()) return null;
  const c = montar();
  if (clave) quitarAvisos(clave);
  const a = cola.agregar({ texto, deshacer, accion, clave, fijo, ...(duracion ? { duracion } : {}) }, ahora());
  if (alCerrar) CERRAR.set(a.id, alCerrar);
  const foco = document.activeElement;
  ORIGEN.set(a.id, foco && foco !== document.body && !c.contains(foco) ? huellaDe(foco) : focoAnterior);
  // la cola ya sacó al más viejo si había de más
  const vivos = new Set(cola.lista().map(x => String(x.id)));
  c.querySelectorAll('[data-aviso]').forEach(el => { if (!vivos.has(/** @type {HTMLElement} */ (el).dataset.aviso || '')) el.remove(); });
  [...ORIGEN.keys()].forEach(k => { if (!vivos.has(String(k))) ORIGEN.delete(k); });
  c.insertAdjacentHTML('beforeend', `<div class="aviso-b" data-aviso="${a.id}"${clave ? ` data-aviso-clave="${esc(clave)}"` : ''}>
    <span class="aviso-txt">${esc(texto)}</span>
    ${deshacer ? `<button type="button" class="aviso-deshacer" data-aviso-btn="deshacer" aria-keyshortcuts="Control+Z Meta+Z"
      title="También con ${esMacAvisos() ? '⌘' : 'Ctrl'} Z">Deshacer</button>` : ''}
    ${accion ? `<button type="button" class="aviso-accion" data-aviso-btn="accion">${esc(accion.texto)}</button>` : ''}
    <button type="button" class="aviso-x" data-aviso-btn="cerrar" aria-label="Cerrar aviso">×</button></div>`);
  programar();
  if (deshacer) {
    deshacedor.agregar({ que: que || queDeAviso(texto), deshacer, aviso: a.id, origen: ORIGEN.get(a.id) ?? null });
  }
  return a.id;
};

/** Saca los avisos de una clave (S47: el de cambios en vivo, al actualizar o al cerrar la suscripción). @param {string} clave */
export const quitarAvisos = clave => {
  cola.quitarClave(clave).forEach(a => { CERRAR.delete(a.id); ORIGEN.delete(a.id); sacarNodo(a.id); });
  programar();
};

/** Saca todos los avisos (al pasar a A). */
export const vaciarAvisos = () => {
  clearTimeout(reloj);
  CERRAR.clear();
  ORIGEN.clear();
  cola = crearColaAvisos({ duracion: DUR });
  caja?.replaceChildren();
};

/** Cambia lo que dura cada aviso (solo los E2E, por el puente). @param {number} ms */
export const duracionAvisos = ms => { DUR = ms; vaciarAvisos(); };

const esMacAvisos = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
// S83: una casilla o un botón no son campos de texto (no tienen deshacer propio): con el foco en la casilla de un
// elegido, Ctrl/⌘ Z deshace lo último del Radar
const enCampoDeTexto = t => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"]')
  && !(t instanceof HTMLInputElement && ['checkbox', 'radio', 'button', 'submit', 'reset'].includes(t.type));

/** main.js lo llama al arrancar: al pasar a A no queda ningún aviso de B. */
export const montarAvisos = () => {
  document.addEventListener('radar:diseno', () => { if (!esB()) { vaciarAvisos(); vaciarDeshacer(); } });
  // bug #24: dónde estaba el foco antes de la acción (fuera de los avisos)
  document.addEventListener('focusin', e => {
    if (e.target instanceof Element && e.target !== document.body && !caja?.contains(e.target)) focoAnterior = huellaDe(e.target);
  });
  // bug #24 y 2026-11-17: Ctrl/⌘ Z deshace lo último del historial, aunque su aviso ya se haya ido. En un campo de
  // texto es el deshacer del campo, y con un diálogo abierto (la paleta, la ayuda) no hace nada.
  document.addEventListener('keydown', e => {
    if (!esB() || !esAtajoDeshacer(e, { enCampo: enCampoDeTexto(e.target), conDialogo: !!document.querySelector('dialog[open]') })) return;
    const u = deshacedor.ultima(); if (!u) return;
    e.preventDefault();
    void deshacerEntrada(u, { atajo: true });
  });
};
