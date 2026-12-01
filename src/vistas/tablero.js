// S93 · El tablero de la campaña. En la vista de una campaña, el selector Tabla | Tablero (se recuerda por
// aparato) cambia la tabla de creadores por cuatro columnas, una por estado (Invitado, Aceptó, Publicó, No aceptó), con
// una tarjeta por creador: usuario, red, tarifa (o canje), la fecha que importa y el responsable.
//
// Mover una tarjeta es cambiarle el estado, con las mismas reglas que el selector de la tabla:
//   * arrastrando, con eventos de puntero: con el mouse desde cualquier parte de la tarjeta y con el dedo desde su asa
//     (⠿, la única parte que no desplaza la pantalla). La tarjeta se levanta y la columna de destino se marca;
//   * con el teclado: las flechas recorren las tarjetas (una sola por columna entra con Tab), Espacio levanta, ← → cambia
//     de columna, Espacio o Enter suelta y Esc cancela; el lector de pantalla lo oye por #tbVivo;
//   * con "Mover a…" de cada tarjeta (el menú con las otras tres columnas): la vía en el celular.
// Una tarjeta suelta se guarda como en la tabla (guardarEstadoCreador, con su aviso y Deshacer: campana.js). Si la que se
// arrastra está elegida junto con otras, se mueven todas en lote (guardar_estado_creadores, una entrada de Deshacer:
// campana-lote.js), igual que "Mover a…" de la barra. La selección (X, Shift + clic, Ctrl/⌘ A) es la de S83/S84.
// Lo puro está en calculo/tablero.js; el CSS, en estilos/pantallas/tablero.css.
import { esc, clp } from '../ui/formato.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { store } from '../ui/store.js';
import { logo, RED } from '../ui/redes.js';
import { casillaSel } from '../ui/seleccion.js';
import { ESTADOS, ESTADO_LBL, estadoDe } from '../calculo/seguimiento.js';
import { nombreDe, inicialesDe, SIN_RESPONSABLE, ALGUIEN_EQUIPO } from '../calculo/responsables.js';
import { columnasTablero, modoCampana, destinoPorTecla, textoMovido, textoLevantada, textoSobre, textoCancelado }
  from '../calculo/tablero.js';

/** @typedef {import('../calculo/seguimiento.js').EstadoCreador} EstadoCreador */
/** @typedef {import('../calculo/tablero.js').Columna} Columna */
/** @typedef {import('../calculo/tablero.js').Tarjeta} Tarjeta */
/**
 * @typedef {{campana: () => any, filas: (c: any) => {p: any, h: any}[], plan: () => readonly any[], hoy: () => string,
 *   ocupado: (pid: string) => boolean, elegidos: () => ReadonlySet<string>, equipo: () => {user_id: string, nombre: string}[],
 *   moverUno: (c: any, pid: string, estado: EstadoCreador, texto: string) => Promise<unknown>,
 *   moverVarios: (c: any, ids: string[], estado: EstadoCreador) => Promise<unknown>,
 *   visible: () => boolean, repintar: () => void}} Contexto
 * @typedef {{pid: string, desde: EstadoCreador, sobre: EstadoCreador}} Levantada
 */

/** La preferencia de este aparato: 'tabla' o 'tablero'. */
const CLAVE_MODO = 'radar_campana_vista';
/** @returns {'tabla' | 'tablero'} */
export const modoActual = () => modoCampana(store.getTexto(CLAVE_MODO));
/** ¿Se ve el tablero? */
export const modoTablero = () => modoActual() === 'tablero';

/** @type {Contexto | null} */ let CTX = null;
/** La tarjeta que entra con Tab en su columna (la última con foco). @type {string | null} */ let FOCO = null;
/** La levantada con el teclado. @type {Levantada | null} */ let LEV = null;
/** La tarjeta con "Mover a…" abierto. @type {string | null} */ let MENU = null;
/** Las que se están moviendo en lote (ocupadas hasta que la base contesta). @type {Set<string>} */ const MOVIENDO = new Set();
/** Tras un repintado entero de la campaña, el foco vuelve a FOCO. */ let VOLVER_FOCO = false;
/** Mientras se repintan las columnas: el foco que se pierde con la tarjeta vieja no cancela nada. */ let PINTANDO = false;

/* ---------- lo que se pinta ---------- */

/** "21 nov". @param {string} iso */
const fechaCorta = iso => new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })
  .replace(/\.$/, '');

/** @param {Tarjeta} t */
const fechaHTML = t => {
  if (!t.proximaFecha) return '';
  const que = t.fechaTipo === 'publicada' ? 'Publicó' : t.vencida ? 'Vencida' : 'Próxima';
  return `<span class="tb-fecha${t.vencida ? ' vencida' : ''}">${que} · ${esc(fechaCorta(t.proximaFecha))}</span>`;
};

/** @param {Tarjeta} t @param {{user_id: string, nombre: string}[]} equipo */
const respHTML = (t, equipo) => {
  if (!t.responsable) return `<span class="tb-resp nadie" title="${SIN_RESPONSABLE.l}">—</span>`;
  const nombre = equipo.length ? nombreDe(equipo, t.responsable) : ALGUIEN_EQUIPO;
  return `<span class="tb-resp" title="${esc(nombre)}">${esc(equipo.length ? inicialesDe(nombre) : '…')}</span>`;
};

/** El menú "Mover a…" de una tarjeta: las otras tres columnas. @param {Tarjeta} t @param {EstadoCreador} estado */
const menuHTML = (t, estado) => `<div class="tb-menu" role="menu" aria-label="Mover a @${esc(t.usuario)} a">${ESTADOS
  .filter(e => e !== estado).map(e => `<button type="button" class="tb-mit" role="menuitem" tabindex="-1" data-accion="tb-mover-a"
    data-id="${esc(t.pid)}" data-estado="${e}">${ESTADO_LBL[e]}</button>`).join('')}</div>`;

/**
 * Una tarjeta.
 * @param {Tarjeta} t @param {EstadoCreador} estado la columna donde se ve
 * @param {{tab: boolean, elegida: boolean, ocupada: boolean, levantada: boolean, menu: boolean,
 *   equipo: {user_id: string, nombre: string}[]}} o
 */
const tarjetaHTML = (t, estado, o) => `<li class="tb-tarj${estado === 'rechazo' ? ' rechazo' : ''}${o.elegida ? ' elegida' : ''}${
  o.levantada ? ' levantada' : ''}${o.ocupada ? ' guardando' : ''}" data-sel-id="${esc(t.pid)}" data-pid="${esc(t.pid)}" data-estado="${estado}"
    tabindex="${o.tab ? 0 : -1}" aria-describedby="tbAyuda"${o.ocupada ? ' aria-busy="true"' : ''}>
    <div class="tb-tcab">
      <label class="tb-selbox">${casillaSel(t.pid, t.usuario, o.elegida).replace('<input ', `<input tabindex="${o.tab ? 0 : -1}" `)}</label>
      <button type="button" class="tb-u" data-accion="ficha" data-id="${esc(t.pid)}" tabindex="-1">@${esc(t.usuario)}</button>
      ${t.red ? `<span class="tb-red" title="${esc(RED[t.red] || t.red)}">${logo(t.red)}<span class="cv-sr">${esc(RED[t.red] || t.red)}</span></span>` : ''}
      <span class="tb-asa" aria-hidden="true" title="Arrastra desde acá">⠿</span>
    </div>
    <div class="tb-datos">
      <span class="tb-tarifa${t.tarifa == null && t.canje == null ? ' nada' : ''}">${t.tarifa != null ? esc(clp(t.tarifa))
        : t.canje != null ? 'Canje' : 'Sin tarifa'}</span>
      ${fechaHTML(t)}
      ${t.formulario ? `<span class="tb-form ${t.formulario}">${t.formulario === 'si' ? 'Respondió: acepta' : 'Respondió: no acepta'}</span>` : ''}
    </div>
    <div class="tb-pie">
      ${respHTML(t, o.equipo)}
      <span class="tb-mov">
        <button type="button" class="pbtn sec chico tb-mover" data-accion="tb-menu" data-id="${esc(t.pid)}" tabindex="${o.tab ? 0 : -1}"
          aria-haspopup="menu" aria-expanded="${o.menu}" aria-label="Mover a @${esc(t.usuario)} a otra columna">Mover a…</button>
        ${o.menu ? menuHTML(t, estado) : ''}
      </span>
    </div>
  </li>`;

/**
 * Las columnas, sin el marco (lo que se repinta al mover).
 * @param {Columna[]} columnas
 * @param {{foco?: string | null, elegidos?: ReadonlySet<string>, ocupados?: ReadonlySet<string>, menu?: string | null,
 *   levantada?: Levantada | null, equipo?: {user_id: string, nombre: string}[],
 *   arrastre?: {sobre: string | null, desde: string} | null, vivo?: string}} [o]
 */
const columnasHTML = (columnas, o = {}) => {
  const lev = o.levantada || null;
  // con una levantada, se ve en la columna donde va (al final) y esa columna se marca
  const cols = columnas.map(c => ({ ...c, tarjetas: c.tarjetas.filter(t => !lev || t.pid !== lev.pid) }));
  const suelta = lev ? columnas.flatMap(c => c.tarjetas).find(t => t.pid === lev.pid) : null;
  if (lev && suelta) cols.find(c => c.estado === lev.sobre)?.tarjetas.push(suelta);
  return cols.map(c => {
    const conTab = c.tarjetas.some(t => t.pid === (lev?.pid ?? o.foco)) ? (lev?.pid ?? o.foco) : c.tarjetas[0]?.pid;
    const n = lev && suelta ? columnas.find(x => x.estado === c.estado)?.n ?? 0 : c.n;
    const arr = o.arrastre || null;   // la columna sobre la que va la tarjeta que se arrastra con el puntero
    const destino = (lev?.sobre === c.estado && lev.sobre !== lev.desde) || (arr?.sobre === c.estado && arr.sobre !== arr.desde);
    return `<section class="tb-col ${c.estado}${destino ? ' destino' : ''}" data-col="${c.estado}"
      aria-labelledby="tbCol-${c.estado}">
      <div class="tb-ccab"><h3 id="tbCol-${c.estado}">${esc(c.titulo)}</h3><span class="tb-n" aria-label="${n} ${n === 1 ? 'creador' : 'creadores'}">${n}</span></div>
      <ul class="tb-lista" aria-labelledby="tbCol-${c.estado}">${c.tarjetas.map(t => tarjetaHTML(t, c.estado, {
        tab: t.pid === conTab, elegida: !!o.elegidos?.has(t.pid), ocupada: !!o.ocupados?.has(t.pid),
        levantada: lev?.pid === t.pid, menu: o.menu === t.pid, equipo: o.equipo || [] })).join('')}</ul>
      ${c.tarjetas.length ? '' : '<p class="tb-vacia">Nadie todavía</p>'}
    </section>`;
  }).join('');
};

/**
 * El tablero entero: las instrucciones para el lector de pantalla, la región que dice lo que pasa al mover con el
 * teclado y las columnas.
 * @param {Columna[]} columnas @param {Parameters<typeof columnasHTML>[1]} [o]
 */
export const tableroHTML = (columnas, o = {}) => `<div class="tb" id="cvTablero">
    <p id="tbAyuda" class="cv-sr">Espacio levanta la tarjeta; ← → la cambia de columna; Espacio o Enter la suelta y Esc
      cancela. X la elige. También puedes usar «Mover a…».</p>
    <p id="tbVivo" class="cv-sr" aria-live="assertive">${esc(o.vivo || '')}</p>
    <div class="tb-cols" id="tbCols">${columnasHTML(columnas, o)}</div>
  </div>`;

/** El selector Tabla | Tablero. @param {'tabla' | 'tablero'} modo */
export const selectorModoHTML = modo => `<div class="tb-modo" role="radiogroup" aria-label="Ver los creadores como">${
  [['tabla', 'Tabla'], ['tablero', 'Tablero']].map(([v, l]) => `<button type="button" class="tb-modop" role="radio" aria-checked="${modo === v}" tabindex="${
    modo === v ? 0 : -1}" data-accion="cv-modo" data-modo="${v}">${l}</button>`).join('')}</div>`;

/** Lo que pinta la vista de la campaña en el lugar de la tabla. @param {any} c */
export const tableroDeCampana = c => tableroHTML(columnasDe(c), opcionesPintar());

const columnasDe = c => (CTX ? columnasTablero(CTX.filas(c), { plan: CTX.plan(), hoy: CTX.hoy() }) : []);
const opcionesPintar = () => {
  const ocupados = new Set(MOVIENDO);
  const c = CTX?.campana();
  if (c && CTX) CTX.filas(c).forEach(f => { if (CTX?.ocupado(String(f.p.id))) ocupados.add(String(f.p.id)); });
  // Un repintado en vivo (cambio de otra persona, otra tabla) a mitad de un arrastre o después de un anuncio no borra
  // la columna marcada ni lo último que dijo #tbVivo (E2E s93 93.1 y 93.2 con la suite en paralelo). Un texto que ya
  // viene al insertar la región no se vuelve a anunciar.
  return { foco: FOCO, elegidos: CTX?.elegidos(), ocupados, menu: MENU, levantada: LEV, equipo: CTX?.equipo() || [],
    arrastre: ARR?.activo ? { sobre: ARR.sobre, desde: ARR.desde } : null, vivo: ANUNCIO };
};

/* ---------- repintar y el foco ---------- */

const cols = () => document.getElementById('tbCols');
const tarjetaEl = pid => /** @type {HTMLElement | null} */ (cols()?.querySelector(`.tb-tarj[data-pid="${CSS.escape(pid)}"]`) || null);
const enfocarTarjeta = pid => {
  const t = (pid && tarjetaEl(pid)) || /** @type {HTMLElement | null} */ (cols()?.querySelector('.tb-tarj'));
  t?.focus({ preventScroll: false });
};

/**
 * Repinta solo las columnas (no la campaña entera) y, si el foco estaba en el tablero, lo deja en la misma tarjeta.
 * Lo llaman el tablero y campana.js cuando cambia el estado de una tarjeta (también al deshacer).
 */
export const repintarTablero = () => {
  const el = cols(); if (!el || !CTX) return;
  const c = CTX.campana(); if (!c) return;
  const activo = document.activeElement;
  const adentro = !!activo && el.contains(activo);
  const enMenu = adentro && !!activo?.closest('.tb-menu');
  PINTANDO = true;
  try { el.innerHTML = columnasHTML(columnasDe(c), opcionesPintar()); } finally { PINTANDO = false; }
  if (enMenu && MENU) /** @type {HTMLElement | null} */ (el.querySelector('.tb-menu [role="menuitem"]'))?.focus();
  else if (adentro || VOLVER_FOCO) { VOLVER_FOCO = false; enfocarTarjeta(FOCO); }
};

/** Al final de pintarCampana: si se repintó todo tras mover desde el tablero, el foco vuelve a la tarjeta. */
export const trasPintarTablero = () => {
  if (!VOLVER_FOCO || !cols()) return;
  VOLVER_FOCO = false;
  enfocarTarjeta(FOCO);
};

/**
 * Pinta la campaña entera (campana.js, pintarCampana): mientras tanto, como en repintarTablero, el focusout de la
 * tarjeta vieja que se va con el HTML no suelta la levantada ni cierra el menú (Chrome lo avisa al sacar el nodo). El
 * foco vuelve a la tarjeta nueva con conservarFoco (ui/foco.js) en un repintado en vivo.
 * @template T @param {() => T} pintar @returns {T}
 */
export const pintandoCampana = pintar => {
  PINTANDO = true;
  try { return pintar(); } finally { PINTANDO = false; }
};

/** Al abrir otra campaña: nada levantado ni abierto. */
export const limpiarTablero = () => { FOCO = null; LEV = null; MENU = null; ANUNCIO = ''; MOVIENDO.clear(); cancelarArrastre(); };

let ANUNCIO = '';   // lo último que dijo #tbVivo (lo vuelve a poner un repintado de la campaña)
const anunciar = texto => {
  ANUNCIO = texto;
  const v = document.getElementById('tbVivo'); if (!v) return;
  v.textContent = '';
  requestAnimationFrame(() => { v.textContent = texto; });
};

/* ---------- mover ---------- */

/**
 * Mueve una tarjeta (o, si está elegida junto con otras, todas las elegidas que se ven) a `estado`.
 * @param {string} pid @param {EstadoCreador} estado
 */
const mover = async (pid, estado) => {
  if (!CTX) return;
  const c = CTX.campana(); if (!c) return;
  const filas = CTX.filas(c);
  const f = filas.find(x => String(x.p.id) === pid); if (!f) return;
  FOCO = pid;
  const sel = CTX.elegidos();
  if (sel.has(pid) && sel.size > 1) {
    const ids = filas.map(x => String(x.p.id)).filter(id => sel.has(id));
    ids.forEach(id => MOVIENDO.add(id));
    repintarTablero();
    try { await CTX.moverVarios(c, ids, estado); }
    finally { ids.forEach(id => MOVIENDO.delete(id)); VOLVER_FOCO = true; CTX.repintar(); }
    return;
  }
  if (estadoDe(f.h) === estado) { anunciar(textoCancelado(f.p.u, estado)); return; }
  if (CTX.ocupado(pid)) return;
  // el estado cambia en memoria al tiro (campana.js) y el tablero se repinta desde ahí, también si la base no lo acepta
  await CTX.moverUno(c, pid, estado, textoMovido(1, estado, f.p.u));
  repintarTablero();
};

/* ---------- el teclado ---------- */

/** @param {HTMLElement} t */
const columnaDe = t => /** @type {EstadoCreador} */ (t.closest('.tb-col')?.getAttribute('data-col'));
/** Las tarjetas de una columna. @param {string} estado */
const tarjetasDe = estado => /** @type {HTMLElement[]} */ ([...(cols()?.querySelectorAll(`.tb-col[data-col="${estado}"] .tb-tarj`) || [])]);

/** Con la tarjeta quieta: flechas para recorrer, Espacio levanta, Enter abre la ficha. @param {KeyboardEvent} e @param {HTMLElement} t */
const teclaQuieta = (e, t) => {
  const pid = t.dataset.pid || '', col = columnaDe(t);
  const lista = tarjetasDe(col), i = lista.indexOf(t);
  /** @type {HTMLElement | undefined} */ let ir;
  if (e.key === 'ArrowDown') ir = lista[Math.min(i + 1, lista.length - 1)];
  else if (e.key === 'ArrowUp') ir = lista[Math.max(i - 1, 0)];
  else if (e.key === 'Home' && !e.ctrlKey) ir = lista[0];
  else if (e.key === 'End' && !e.ctrlKey) ir = lista[lista.length - 1];
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    // a la columna de al lado que tenga tarjetas, a la misma altura
    const paso = e.key === 'ArrowRight' ? 1 : -1;
    for (let k = ESTADOS.indexOf(col) + paso; k >= 0 && k < ESTADOS.length; k += paso) {
      const otra = tarjetasDe(ESTADOS[k]);
      if (otra.length) { ir = otra[Math.min(i, otra.length - 1)]; break; }
    }
    if (!ir) { e.preventDefault(); return; }
  } else if (e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault(); e.stopPropagation();
    if (t.classList.contains('guardando')) return;
    LEV = { pid, desde: col, sobre: col }; MENU = null;
    sfx('tick');
    repintarTablero();
    anunciar(textoLevantada(usuarioDe(pid), col));
    return;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    /** @type {HTMLElement | null} */ (t.querySelector('.tb-u'))?.click();
    return;
  } else return;
  e.preventDefault();
  if (ir && ir !== t) ir.focus();
};

/** Con la tarjeta levantada: ← → Inicio Fin cambian de columna, Espacio o Enter suelta, Esc cancela. @param {KeyboardEvent} e */
const teclaLevantada = e => {
  if (!LEV) return;
  if (e.key === 'Escape' || e.key === 'Tab') {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
    cancelarLevantada();
    return;
  }
  e.preventDefault(); e.stopPropagation();
  if (e.key === ' ' || e.key === 'Enter') {
    const { pid, desde, sobre } = LEV;
    LEV = null;
    if (sobre === desde) { repintarTablero(); anunciar(textoCancelado(usuarioDe(pid), desde)); return; }
    repintarTablero();
    void mover(pid, sobre);
    return;
  }
  const destino = destinoPorTecla(LEV.sobre, e.key);
  if (!destino) return;
  LEV.sobre = destino;
  sfx('click');
  repintarTablero();
  anunciar(textoSobre(destino));
};

const cancelarLevantada = () => {
  if (!LEV) return;
  const { pid, desde } = LEV;
  LEV = null;
  repintarTablero();
  anunciar(textoCancelado(usuarioDe(pid), desde));
};

const usuarioDe = pid => {
  const c = CTX?.campana();
  return c && CTX ? CTX.filas(c).find(f => String(f.p.id) === pid)?.p.u ?? '' : '';
};

/** El menú "Mover a…": flechas, Inicio, Fin y Esc. @param {KeyboardEvent} e @param {HTMLElement} menu */
const teclaMenu = (e, menu) => {
  const items = /** @type {HTMLElement[]} */ ([...menu.querySelectorAll('[role="menuitem"]')]);
  const i = items.indexOf(/** @type {HTMLElement} */ (document.activeElement));
  const j = { ArrowDown: (i + 1) % items.length, ArrowUp: (i - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key];
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarMenu(true); return; }
  if (e.key === 'Tab') { cerrarMenu(false); return; }
  if (j === undefined) return;
  e.preventDefault();
  items[j]?.focus();
};

/** @param {boolean} volver si el foco vuelve a "Mover a…" */
const cerrarMenu = volver => {
  if (!MENU) return;
  const pid = MENU;
  MENU = null;
  repintarTablero();
  if (volver) /** @type {HTMLElement | null} */ (tarjetaEl(pid)?.querySelector('.tb-mover') || null)?.focus();
};

/** Tabla | Tablero con las flechas (un radiogroup). @param {KeyboardEvent} e */
const teclaModo = e => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  ponerModo(modoActual() === 'tabla' ? 'tablero' : 'tabla');
};

/** @param {'tabla' | 'tablero'} modo */
const ponerModo = modo => {
  if (modo === modoActual()) return;
  store.setTexto(CLAVE_MODO, modo);
  LEV = null; MENU = null; cancelarArrastre();
  sfx('tick');
  CTX?.repintar();
  /** @type {HTMLElement | null} */ (document.querySelector(`#vCampana .tb-modo [data-modo="${modo}"]`))?.focus();
};

/* ---------- arrastrar y soltar (eventos de puntero) ---------- */

/**
 * @type {null | {pid: string, desde: EstadoCreador, x0: number, y0: number, id: number, tarjeta: HTMLElement,
 *   activo: boolean, fantasma: HTMLElement | null, sobre: EstadoCreador | null, dx: number, dy: number}}
 */
let ARR = null;
const UMBRAL = 6;

/** @param {PointerEvent} e */
const alBajar = e => {
  if (!CTX?.visible() || !modoTablero() || e.button !== 0 || ARR || LEV) return;
  const tarjeta = e.target instanceof Element ? /** @type {HTMLElement | null} */ (e.target.closest('.tb-tarj')) : null;
  if (!tarjeta || tarjeta.classList.contains('guardando')) return;
  const asa = !!(/** @type {Element} */ (e.target).closest('.tb-asa'));
  // con el dedo, solo desde el asa: el resto de la tarjeta desplaza la pantalla
  if (e.pointerType === 'touch' && !asa) return;
  if (!asa && /** @type {Element} */ (e.target).closest('input, button, select, a, label, .tb-menu')) return;
  const r = tarjeta.getBoundingClientRect();
  ARR = { pid: tarjeta.dataset.pid || '', desde: columnaDe(tarjeta), x0: e.clientX, y0: e.clientY, id: e.pointerId, tarjeta,
    activo: false, fantasma: null, sobre: null, dx: e.clientX - r.left, dy: e.clientY - r.top };
  e.preventDefault();   // sin seleccionar texto; el foco va a la tarjeta
  tarjeta.focus({ preventScroll: true });
  document.addEventListener('pointermove', alMover);
  document.addEventListener('pointerup', alSoltar);
  document.addEventListener('pointercancel', cancelarArrastre);
};

/** @param {PointerEvent} e */
const alMover = e => {
  if (!ARR || e.pointerId !== ARR.id) return;
  if (!ARR.activo) {
    if (Math.hypot(e.clientX - ARR.x0, e.clientY - ARR.y0) < UMBRAL) return;
    ARR.activo = true;
    const r = ARR.tarjeta.getBoundingClientRect();
    const f = /** @type {HTMLElement} */ (ARR.tarjeta.cloneNode(true));
    f.classList.add('tb-fantasma');
    f.removeAttribute('data-sel-id'); f.removeAttribute('tabindex'); f.removeAttribute('aria-describedby');
    f.setAttribute('aria-hidden', 'true'); f.inert = true;
    f.style.width = `${r.width}px`;
    document.getElementById('vCampana')?.appendChild(f);
    ARR.fantasma = f;
    ARR.tarjeta.classList.add('origen');
    document.documentElement.classList.add('tb-arrastrando');
    sfx('tick');
  }
  e.preventDefault();
  if (ARR.fantasma) ARR.fantasma.style.transform = `translate(${e.clientX - ARR.dx}px, ${e.clientY - ARR.dy}px) rotate(-1.5deg)`;
  // cerca del borde, las columnas se desplazan solas (a 390 px se ve una a la vez)
  const zona = cols();
  if (zona) {
    const r = zona.getBoundingClientRect();
    if (e.clientX < r.left + 36) zona.scrollLeft -= 14; else if (e.clientX > r.right - 36) zona.scrollLeft += 14;
  }
  const bajo = document.elementFromPoint(e.clientX, e.clientY);
  const col = /** @type {HTMLElement | null} */ (bajo?.closest('#tbCols .tb-col') || null);
  const sobre = /** @type {EstadoCreador | null} */ (col?.dataset.col || null);
  if (sobre !== ARR.sobre) {
    ARR.sobre = sobre;
    cols()?.querySelectorAll('.tb-col').forEach(x => x.classList.toggle('destino', !!sobre && sobre !== ARR?.desde
      && /** @type {HTMLElement} */ (x).dataset.col === sobre));
  }
};

/** @param {PointerEvent} e */
const alSoltar = e => {
  if (!ARR || e.pointerId !== ARR.id) return;
  const { pid, desde, sobre, activo } = ARR;
  cancelarArrastre();
  if (!activo) return;
  // el clic que sigue a soltar no abre nada
  const tragar = (/** @type {MouseEvent} */ ev) => { ev.stopPropagation(); ev.preventDefault(); };
  document.addEventListener('click', tragar, { capture: true, once: true });
  setTimeout(() => document.removeEventListener('click', tragar, { capture: true }), 0);
  if (sobre && sobre !== desde) void mover(pid, sobre);
  else sfx('menos');
};

function cancelarArrastre() {
  document.removeEventListener('pointermove', alMover);
  document.removeEventListener('pointerup', alSoltar);
  document.removeEventListener('pointercancel', cancelarArrastre);
  if (!ARR) return;
  ARR.fantasma?.remove();
  ARR.tarjeta.classList.remove('origen');
  document.documentElement.classList.remove('tb-arrastrando');
  cols()?.querySelectorAll('.tb-col.destino').forEach(x => x.classList.remove('destino'));
  ARR = null;
}

/* ---------- montar ---------- */

/**
 * Engancha el tablero a la vista de la campaña. campana.js lo llama en su montarCampana.
 * @param {Contexto} ctx @param {HTMLElement} contenedor #cvCuerpo (se repinta por dentro; los oyentes quedan)
 */
export const montarTablero = (ctx, contenedor) => {
  CTX = ctx;
  // en captura: antes que las teclas de la selección (Esc quita la selección; con una levantada, la cancela)
  contenedor.addEventListener('keydown', e => {
    if (!ctx.visible()) return;
    const t = e.target instanceof HTMLElement ? e.target : null;
    if (!t) return;
    if (t.closest('.tb-modo')) { teclaModo(e); return; }
    const menu = /** @type {HTMLElement | null} */ (t.closest('.tb-menu'));
    if (menu) { teclaMenu(e, menu); return; }
    if (e.key === 'Escape' && ARR?.activo) { e.preventDefault(); e.stopPropagation(); cancelarArrastre(); return; }
    if (!t.classList.contains('tb-tarj')) return;
    if (LEV) teclaLevantada(e); else teclaQuieta(e, t);
  }, true);
  contenedor.addEventListener('focusin', e => {
    const t = e.target instanceof HTMLElement ? e.target.closest('.tb-tarj') : null;
    if (!(t instanceof HTMLElement)) return;
    // roving tabindex: la tarjeta con foco es la que entra con Tab en su columna
    FOCO = t.dataset.pid || null;
    t.closest('.tb-lista')?.querySelectorAll('.tb-tarj').forEach(x => {
      const tab = x === t ? '0' : '-1';
      x.setAttribute('tabindex', tab);
      x.querySelectorAll('input[data-sel], .tb-mover').forEach(c => c.setAttribute('tabindex', tab));
    });
  });
  contenedor.addEventListener('focusout', e => {
    if (PINTANDO) return;
    const a = e.relatedTarget instanceof Node ? e.relatedTarget : null;
    // la levantada se suelta donde estaba si el foco se va (un clic afuera); el menú se cierra
    if (LEV && !(a && tarjetaEl(LEV.pid)?.contains(a))) {
      if (!a || !cols()?.contains(a)) cancelarLevantada();
    }
    if (MENU && !(a && tarjetaEl(MENU)?.querySelector('.tb-mov')?.contains(a))) {
      const pid = MENU; MENU = null;
      if (a && cols()?.contains(a)) { repintarTablero(); tarjetaEl(pid)?.focus(); } else repintarTablero();
    }
  });
  contenedor.addEventListener('pointerdown', alBajar);
  acciones({
    'cv-modo': el => ponerModo(/** @type {'tabla' | 'tablero'} */ (modoCampana(el.dataset.modo))),
    'tb-menu': el => {
      const pid = el.dataset.id || null;
      if (!pid) return;
      sfx('click');
      if (MENU === pid) { cerrarMenu(true); return; }
      MENU = pid; FOCO = pid;
      repintarTablero();
      /** @type {HTMLElement | null} */ (tarjetaEl(pid)?.querySelector('.tb-menu [role="menuitem"]') || null)?.focus();
    },
    'tb-mover-a': el => {
      const pid = el.dataset.id || '', estado = /** @type {EstadoCreador} */ (el.dataset.estado);
      MENU = null; FOCO = pid; VOLVER_FOCO = true;
      repintarTablero();
      void mover(pid, estado);
    },
  });
};
