// S86 · Historial: una sola línea de tiempo por ficha (creador, campaña, propuesta), con las notas del
// equipo y los cambios que anota la base (S85), los cambios seguidos de la misma persona agrupados y los del sistema
// ocultos salvo que se pidan. Reemplaza la "Nota del equipo" del editor.
//
// Cómo se usa: `montarHistorial(contenedor, {tipo, id})` lo pinta adentro. Se puede llamar cada vez que
// la vista se repinta: el estado de cada ficha (lo leído, el filtro, lo que se está escribiendo) queda acá, así que un
// repintado no vuelve a pedir nada ni pierde la nota a medio escribir. Lo usan la ficha del creador (debajo de
// Contacto), la vista de la campaña (al final) y Scouting (la propuesta abierta).
//
// - Lo puro (agrupar, filtrar, las frases, las menciones, cuándo) está en calculo/historial.js; la red, en
//   datos/historial.js. Quién ve qué lo decide la RLS (S85): acá solo se pinta lo que llega.
// - Escribir, editar y borrar una nota pasan por el indicador de guardado y avisan con "Deshacer" (borrar es suave:
//   "Deshacer" la devuelve). Una nota nueva de otra persona llega sola por Realtime.
// - La @ abre la lista de quienes pueden ver la ficha (patrón de ui/combobox.js: flechas, Enter, Esc).
//
// Este es el archivo de entrada de la sección (la ficha, la campaña y Scouting importan de acá): guarda el estado de
// cada ficha (ESTADOS), arma y engancha el bloque (montarHistorial) y registra sus clics (montarHistoriales); cada
// parte vive en vistas/historial/:
//   * pintar.js: la lista, los filtros, el formulario y el número de la cabecera (pintarLista);
//   * leer-y-escribir.js: leer, en vivo, las menciones (la @) y escribir, editar y borrar una nota.
import { esc } from '../ui/formato.js';
import { acciones } from '../ui/acciones.js';
import { store } from '../ui/store.js';
import { sfx } from '../ui/sonido.js';
import { teclaCombobox } from '../ui/combobox.js';
import { leerEquipo, equipoYaLeido } from '../datos/responsables.js';
import { formHTML, contar, pintarLista } from './historial/pintar.js';
import { cargarHistorial, cargarMas, contarDelSistema, escuchar, soltar, sugCerrar, sugPintar, sugActualizar, sugElegir,
  errorCampo, guardarNota, guardarEdicion, borrar, focoNota } from './historial/leer-y-escribir.js';

/** @typedef {import('../calculo/historial.js').TipoFicha} TipoFicha */
/** @typedef {import('../calculo/historial.js').Evento} Evento */

const PREF_SISTEMA = 'radar_historial_sistema';
const REFRESCO_MS = 30000;

/**
 * @typedef {{tipo: TipoFicha, id: string, clave: string, n: number, eventos: Evento[], estado: 'nada' | 'cargando' | 'listo' | 'error',
 *   hayMas: boolean, pidiendoMas: boolean, cursor?: {creado: string, clase: string, id: number} | null, ver: 'todo' | 'notas' | 'cambios', sistema: boolean, nSistema: number | null,
 *   borrador: string, editando: number | null, editTexto: string, abiertos: Set<string>, llego: string,
 *   nuevas: Set<number>, dejar: (() => void) | null, leidoEn: number, raiz: HTMLElement | null,
 *   contenedor: HTMLElement | null, titulo: number, alContar: ((t: string) => void) | null,
 *   sug: {inicio: number, prefijo: string, lista: {user_id: string, nombre?: string | null}[], activo: number} | null,
 *   foco: {sel: string, ini: number, fin: number} | null}} Estado
 */
/** @type {Map<string, Estado>} */
const ESTADOS = new Map();
let nEstados = 0;

const claveDe = (tipo, id) => `${tipo}:${id}`;

/* ---------- montar ---------- */
const estadoDe = (tipo, id) => {
  const clave = claveDe(tipo, id);
  let st = ESTADOS.get(clave);
  if (!st) {
    st = { tipo, id: String(id), clave, n: ++nEstados, eventos: [], estado: 'nada', hayMas: false, pidiendoMas: false, cursor: null,
      ver: 'todo', sistema: store.get(PREF_SISTEMA, false) === true, nSistema: null, borrador: '', editando: null,
      editTexto: '', abiertos: new Set(), llego: '', nuevas: new Set(), dejar: null, leidoEn: 0, raiz: null,
      contenedor: null, titulo: 0, alContar: null, sug: null, foco: null };
    ESTADOS.set(clave, st);
  }
  return st;
};
const stDe = el => {
  const r = /** @type {HTMLElement | null} */ (el.closest('.histl[data-hist]'));
  return r ? ESTADOS.get(r.dataset.hist || '') || null : null;
};

// Dónde estaba el foco dentro del bloque (y el cursor), para devolverlo si la vista se repinta mientras escribes: al
// sacar un elemento con foco de la página no hay blur, así que esto queda; al salir de verdad, focusout lo borra.
const volverFoco = st => {
  const f = st.foco;
  if (!f || !st.raiz?.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
  const el = /** @type {HTMLTextAreaElement | null} */ (st.raiz.querySelector(f.sel));
  if (!el) return;
  el.focus({ preventScroll: true });
  try { el.setSelectionRange(f.ini, f.fin); } catch { /* no es un campo de texto */ }
};
const engancharRaiz = (st, raiz) => {
  const anotarFoco = (/** @type {EventTarget | null} */ t) => {
    st.foco = t instanceof HTMLTextAreaElement
      ? { sel: t.matches('[data-hist-nota]') ? '[data-hist-nota]' : '[data-hist-editar]', ini: t.selectionStart, fin: t.selectionEnd } : null;
  };
  raiz.addEventListener('focusin', e => anotarFoco(e.target));
  raiz.addEventListener('keyup', e => anotarFoco(e.target));
  // Al sacar el bloque de la página (la vista se repinta) el navegador puede avisar un focusout: se mira después, y
  // si el bloque ya volvió a la página con el foco adentro (volverFoco) o salió de ella, lo anotado queda.
  raiz.addEventListener('focusout', e => {
    if (raiz.contains(/** @type {Node | null} */ (e.relatedTarget))) return;
    setTimeout(() => { if (raiz.isConnected && !raiz.contains(document.activeElement)) st.foco = null; }, 0);
  });
  raiz.addEventListener('submit', e => { e.preventDefault(); void guardarNota(st); });
  raiz.addEventListener('input', e => {
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement)) return;
    anotarFoco(t);
    if (t.matches('[data-hist-nota]')) { st.borrador = t.value; if (st.llego && !t.value) st.llego = ''; sugActualizar(st, t);
      if (t.getAttribute('aria-invalid')) errorCampo(st, ''); }
    if (t.matches('[data-hist-editar]')) st.editTexto = t.value;
  });
  raiz.addEventListener('click', e => {
    const t = e.target;
    if (t instanceof HTMLTextAreaElement && t.matches('[data-hist-nota]')) sugActualizar(st, t);
  });
  raiz.addEventListener('focusout', e => {
    if (e.target instanceof HTMLTextAreaElement && e.target.matches('[data-hist-nota]') && !raiz.contains(/** @type {Node | null} */ (e.relatedTarget))) sugCerrar(st);
  });
  raiz.addEventListener('keydown', e => {
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement)) return;
    const guardarAtajo = e.key === 'Enter' && (e.metaKey || e.ctrlKey);
    if (t.matches('[data-hist-editar]')) {
      if (guardarAtajo) { e.preventDefault(); void guardarEdicion(st, /** @type {number} */ (st.editando)); }
      else if (e.key === 'Escape') { e.preventDefault(); const id = st.editando; st.editando = null; pintarLista(st); focoNota(st, id); }
      return;
    }
    if (!t.matches('[data-hist-nota]')) return;
    if (guardarAtajo) { e.preventDefault(); sugCerrar(st); void guardarNota(st); return; }
    if (!st.sug) return;
    const r = teclaCombobox({ abierto: true, activo: st.sug.activo, n: st.sug.lista.length }, e.key);
    if (!r || e.key === 'Home' || e.key === 'End') return;
    if (r.accion === 'elegir') { e.preventDefault(); sugElegir(st, t, st.sug.activo); return; }
    if (r.accion === 'texto') { sugCerrar(st); return; }   // Enter sin nadie elegido: salto de línea, como siempre
    if (r.accion === 'cerrar') { if (e.key === 'Escape') e.preventDefault(); sugCerrar(st); return; }
    e.preventDefault();
    st.sug.activo = r.activo; sugPintar(st);
  });
  raiz.addEventListener('change', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.matches('[data-hist-sistema]')) return;
    st.sistema = t.checked;
    store.set(PREF_SISTEMA, st.sistema);
    sfx('tick');
    void cargarHistorial(st);
  });
  const lista = raiz.querySelector('.hist-sug');
  lista?.addEventListener('mousedown', e => e.preventDefault());
  lista?.addEventListener('click', e => {
    const li = e.target instanceof Element ? e.target.closest('[data-i]') : null;
    const area = /** @type {HTMLTextAreaElement | null} */ (raiz.querySelector('[data-hist-nota]'));
    if (li instanceof HTMLElement && area) sugElegir(st, area, Number(li.dataset.i));
  });
};

/**
 * Pinta el Historial de una ficha dentro de `contenedor`. Se puede llamar en cada repintado de
 * la vista: lo leído, el filtro y la nota a medio escribir quedan.
 * @param {HTMLElement | null} contenedor
 * @param {{tipo: TipoFicha, id: string | number, titulo?: boolean | 2 | 3, alContar?: (t: string) => void} | null} ficha
 *   `titulo`: con su encabezado "Historial" (h2, o h3 con 3; la ficha del creador ya lo tiene en su sección); `alContar`: el número
 *   para la cabecera ("12", "50+").
 */
export const montarHistorial = (contenedor, ficha) => {
  if (!contenedor) return;
  if (!ficha || ficha.id == null) {
    const viejo = contenedor.querySelector('.histl[data-hist]');
    const st = viejo ? ESTADOS.get(/** @type {HTMLElement} */ (viejo).dataset.hist || '') : null;
    if (st) { soltar(st); st.raiz = null; st.estado = st.estado === 'listo' ? 'listo' : 'nada'; }
    contenedor.innerHTML = '';
    contenedor.classList.add('oculto');
    return;
  }
  contenedor.classList.remove('oculto');
  const st = estadoDe(ficha.tipo, ficha.id);
  // los canales de los Historiales que ya no están en la página (otra ficha, otra campaña) se cierran
  for (const otro of ESTADOS.values()) if (otro !== st && otro.dejar && !otro.raiz?.isConnected) soltar(otro);
  st.titulo = ficha.titulo === 3 ? 3 : ficha.titulo ? 2 : 0; st.alContar = ficha.alContar || null;
  if (st.raiz && st.raiz.parentElement !== contenedor) {
    // La vista se repintó (un cambio en vivo rearma la campaña entera): el mismo bloque pasa al contenedor nuevo, con
    // lo escrito, sus oyentes y, si estabas escribiendo, el foco y el cursor donde estaban.
    contenedor.replaceChildren(st.raiz);
    st.contenedor = contenedor;
    const cab = st.raiz.querySelector('.hist-cab');
    if (!!cab !== !!st.titulo) { st.raiz = null; }
  }
  if (!st.raiz) {
    st.contenedor = contenedor;
    contenedor.innerHTML = `<section class="histl" data-hist="${esc(st.clave)}"${st.titulo ? ` aria-labelledby="hist-tit-${st.n}"` : ' aria-label="Historial"'}>
      ${st.titulo ? `<div class="hist-cab"><h${st.titulo} class="hist-tit" id="hist-tit-${st.n}">Historial <span class="hist-n"></span></h${st.titulo}></div>` : ''}
      ${formHTML(st)}
      <div class="hist-filtros"></div>
      <p class="hist-llego" role="status"></p>
      <div class="hist-datos"></div>
    </section>`;
    st.raiz = /** @type {HTMLElement} */ (contenedor.querySelector('.histl'));
    engancharRaiz(st, st.raiz);
    st.sug = null;
  }
  volverFoco(st);
  if (!equipoYaLeido()) leerEquipo().then(() => pintarLista(st), () => {});
  pintarLista(st);
  if (st.estado === 'nada' || st.estado === 'error') { void cargarHistorial(st); void contarDelSistema(st); }
  else if (st.estado === 'listo' && (!st.dejar || Date.now() - st.leidoEn > REFRESCO_MS)) { void cargarHistorial(st, { silencioso: true }); void contarDelSistema(st); }
  escuchar(st);
};

/**
 * Lleva el foco al campo de la nota de un Historial ya pintado en `contenedor` (el enlace del editor y "Historial (12)"
 * de la campaña).
 * @param {HTMLElement | null} contenedor
 */
export const enfocarNota = contenedor => {
  const area = /** @type {HTMLTextAreaElement | null} */ (contenedor?.querySelector('[data-hist-nota]'));
  if (!area) return;
  area.scrollIntoView?.({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  area.focus({ preventScroll: true });
};

/**
 * Deja de escuchar las notas del Historial de `contenedor` (la ficha se cerró). Lo leído queda: al volver a abrirla se
 * pinta al tiro y se pone al día.
 * @param {HTMLElement | null} contenedor
 */
export const soltarHistorial = contenedor => {
  const r = /** @type {HTMLElement | null} */ (contenedor?.querySelector('.histl[data-hist]') ?? null);
  const st = r ? ESTADOS.get(r.dataset.hist || '') : null;
  if (st) soltar(st);
};

/** El número de la cabecera ("12", "50+" o "") de una ficha, si ya se leyó. @param {TipoFicha} tipo @param {any} id */
export const cuentaDe = (tipo, id) => { const st = ESTADOS.get(claveDe(tipo, id)); return st ? contar(st) : ''; };

/** Los clics del Historial. main.js lo llama una vez al arrancar. */
export const montarHistoriales = () => {
  acciones({
    'hist-ver': el => { const st = stDe(el); if (!st) return; st.ver = /** @type {any} */ (el.dataset.ver); sfx('tick'); pintarLista(st); },
    'hist-grupo': el => {
      const st = stDe(el); if (!st) return;
      const g = el.dataset.grupo || '';
      if (st.abiertos.has(g)) st.abiertos.delete(g); else st.abiertos.add(g);
      pintarLista(st);
      /** @type {HTMLElement | null} */ (st.raiz?.querySelector(`[data-grupo="${CSS.escape(g)}"]`))?.focus();
    },
    'hist-mas': el => { const st = stDe(el); if (st) void cargarMas(st); },
    'hist-reintentar': el => { const st = stDe(el); if (st) { void cargarHistorial(st); void contarDelSistema(st); } },
    'hist-editar': el => {
      const st = stDe(el); if (!st) return;
      const id = Number(el.dataset.id);
      const ev = st.eventos.find(e => e.clase === 'nota' && e.id === id); if (!ev) return;
      st.editando = id; st.editTexto = ev.texto || '';
      pintarLista(st);
      const area = /** @type {HTMLTextAreaElement | null} */ (st.raiz?.querySelector('[data-hist-editar]'));
      if (area) { area.focus(); area.selectionStart = area.selectionEnd = area.value.length; }
    },
    'hist-cancelar': el => { const st = stDe(el); if (!st) return; const id = st.editando; st.editando = null; errorCampo(st, ''); pintarLista(st); focoNota(st, id); },
    'hist-guardar-edicion': el => { const st = stDe(el); if (st) void guardarEdicion(st, Number(el.dataset.id)); },
    'hist-borrar': el => { const st = stDe(el); if (st) void borrar(st, Number(el.dataset.id)); },
  });
};
