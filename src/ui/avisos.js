// Los avisos breves (S44, solo en B): abajo a la izquierda, confirman lo que se acaba de hacer ("Guardado",
// "Agregado a la campaña", "Filtro guardado", "Estado cambiado") y se van solos a los 5 s; con el mouse o el foco
// encima se quedan. Donde la acción se revierte limpio (calculo/avisos.js: admiteDeshacer), traen "Deshacer", que
// llama a lo que pase quien avisa (la misma función de guardado, con lo de antes). La caja es role="status": el
// lector de pantalla lee cada aviso nuevo sin mover el foco. En A, avisar() no hace nada.
// S47 usa la misma caja para lo que cambió otra persona (clave 'vivo': uno a la vez, 8 s), y para "Hay cambios
// nuevos de otra persona" con el botón "Actualizar" (fijo: espera a que la persona decida).
// Lo puro (la cola, los tiempos) está en calculo/avisos.js; acá el DOM y el reloj.
import { esc } from './formato.js';
import { esB } from './version.js';
import { crearColaAvisos, DURACION_AVISO } from '../calculo/avisos.js';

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
    const id = Number(/** @type {HTMLElement} */ (b.closest('[data-aviso]')).dataset.aviso);
    const a = cola.quitar(id);
    sacarNodo(id);
    if (a && b.dataset.avisoBtn === 'deshacer' && a.deshacer) {
      Promise.resolve(a.deshacer()).then(r => { if (r !== false) avisar('Deshecho'); });
    } else if (a && b.dataset.avisoBtn === 'accion' && a.accion) a.accion.hacer();
    else if (a) CERRAR.get(a.id)?.();
    CERRAR.delete(id);
    programar();
  });
  document.body.append(caja);
  return caja;
};

/** Lo que corre al cerrar un aviso con la ✕ (S47: olvidar el cambio pendiente). */
const CERRAR = new Map();

/**
 * Muestra un aviso (solo en B). `deshacer`: lo que revierte la acción; devuelve false (o una promesa de false)
 * si no se pudo, y entonces no se dice "Deshecho". `accion`: otro botón ("Actualizar") en vez de Deshacer.
 * `clave`: reemplaza al aviso anterior con la misma clave. `fijo`: no se va solo. `alCerrar`: al apretar la ✕.
 * @param {string} texto
 * @param {{deshacer?: (() => unknown) | null, accion?: {texto: string, hacer: () => unknown} | null, clave?: string | null,
 *   fijo?: boolean, duracion?: number, alCerrar?: (() => unknown) | null}} [opciones]
 */
export const avisar = (texto, { deshacer = null, accion = null, clave = null, fijo = false, duracion, alCerrar = null } = {}) => {
  if (!esB()) return null;
  const c = montar();
  if (clave) quitarAvisos(clave);
  const a = cola.agregar({ texto, deshacer, accion, clave, fijo, ...(duracion ? { duracion } : {}) }, ahora());
  if (alCerrar) CERRAR.set(a.id, alCerrar);
  // la cola ya sacó al más viejo si había de más
  const vivos = new Set(cola.lista().map(x => String(x.id)));
  c.querySelectorAll('[data-aviso]').forEach(el => { if (!vivos.has(/** @type {HTMLElement} */ (el).dataset.aviso || '')) el.remove(); });
  c.insertAdjacentHTML('beforeend', `<div class="aviso-b" data-aviso="${a.id}"${clave ? ` data-aviso-clave="${esc(clave)}"` : ''}>
    <span class="aviso-txt">${esc(texto)}</span>
    ${deshacer ? '<button type="button" class="aviso-deshacer" data-aviso-btn="deshacer">Deshacer</button>' : ''}
    ${accion ? `<button type="button" class="aviso-accion" data-aviso-btn="accion">${esc(accion.texto)}</button>` : ''}
    <button type="button" class="aviso-x" data-aviso-btn="cerrar" aria-label="Cerrar aviso">×</button></div>`);
  programar();
  return a.id;
};

/** Saca los avisos de una clave (S47: el de cambios en vivo, al actualizar o al cerrar la suscripción). @param {string} clave */
export const quitarAvisos = clave => {
  cola.quitarClave(clave).forEach(a => { CERRAR.delete(a.id); sacarNodo(a.id); });
  programar();
};

/** Saca todos los avisos (al pasar a A). */
export const vaciarAvisos = () => {
  clearTimeout(reloj);
  CERRAR.clear();
  cola = crearColaAvisos({ duracion: DUR });
  caja?.replaceChildren();
};

/** Cambia lo que dura cada aviso (solo los E2E, por el puente). @param {number} ms */
export const duracionAvisos = ms => { DUR = ms; vaciarAvisos(); };

/** main.js lo llama al arrancar: al pasar a A no queda ningún aviso de B. */
export const montarAvisos = () => {
  document.addEventListener('radar:diseno', () => { if (!esB()) vaciarAvisos(); });
};
