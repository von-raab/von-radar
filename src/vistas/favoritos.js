// S91 · Favoritos y recientes.
// - La estrella (`botonFavorito`) en la ficha del creador, la cabecera de la campaña y la de la propuesta, y la tecla S
//   con una de ellas abierta (registro de atajos de S90). Agregar y quitar avisan y entran al historial de Deshacer.
// - La barra de B: la sección "Favoritos" bajo la navegación, hasta 7 (los demás, con "Ver todos", que abre ⌘K con
//   los favoritos arriba); plegada, solo la inicial con su nombre en el `title`. Bajo 1100 px, dentro del menú.
// - Los recientes: las últimas 10 fichas abiertas en este aparato (`store`, con el uid de quien entró), para ⌘K.
// Son de cada uno (RLS por dueño, tabla `favoritos`) y viven en T.favoritos. Lo puro está en calculo/favoritos.js y
// calculo/recientes.js; la base, en datos/favoritos.js. Viene al entrar: lo usan la ficha, la campaña, Scouting y ⌘K.
// Cuando algo cambia avisa con `radar:favoritos`.
import { esc } from '../ui/formato.js';
import { sfx } from '../ui/sonido.js';
import { store } from '../ui/store.js';
import { acciones } from '../ui/acciones.js';
import { attrsAtajo, rotuloAtajo, registrarAtajos } from '../ui/atajos.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { T, PID, YO, todasCampanas } from '../app/estado.js';
import { textoAviso } from '../calculo/avisos.js';
import { esFavorito, ordenNuevo, fichasDeBarra, estrella, queFavorito } from '../calculo/favoritos.js';
import { sumarReciente, recientesDe } from '../calculo/recientes.js';
import { marcarFavorito, quitarFavorito } from '../datos/favoritos.js';

/** @typedef {import('../calculo/favoritos.js').Favorito} Favorito */
/** @typedef {{tipo: 'persona' | 'campana' | 'propuesta', id: string | number}} Ficha */

export const ESTRELLA = `<svg class="fav-ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2l2.7 5.5 6 .9-4.35 4.25 1.03 6L12 17l-5.38 2.85
  1.03-6L3.3 9.6l6-.9z"/></svg>`;

/** La ficha abierta y cómo abrir una (los pone main.js). */
let fichaActual = /** @type {() => Ficha | null} */ (() => null);
let irA = /** @type {(f: {tipo: string, id: string}) => unknown} */ (() => {});
let verTodos = () => {};

/* ---------- lo que hay en memoria ---------- */
const lista = () => /** @type {Favorito[]} */ (T.favoritos || []);
// C3 (S108): un creador fundido se guardó con uno de sus ids (el de la otra fila, o el de antes de que la fusión
// tuviera id estable). PID tiene todos: la ficha es la misma si lleva a la misma persona, y se nombra con su id de hoy.
/** @param {string} tipo @param {string | number} ref */
const refActual = (tipo, ref) => (tipo === 'persona' ? String(PID.get(String(ref))?.id ?? ref) : String(ref));
/** @param {{tipo: string, ref: string}} f */
const indiceDe = f => lista().findIndex(x => x.tipo === f.tipo && refActual(x.tipo, x.ref) === refActual(f.tipo, f.ref));
/**
 * Favoritos o recientes con la ref de hoy (la de un creador fundido, su id de ahora), sin repetir la misma ficha: para
 * la barra y para ⌘K.
 * @template {{tipo: string, ref: string}} X
 * @param {readonly X[]} l
 * @returns {X[]}
 */
export const fichasAlDia = l => {
  const vistas = new Set();
  return l.flatMap(x => {
    const ref = refActual(x.tipo, x.ref), k = `${x.tipo}:${ref}`;
    if (vistas.has(k)) return [];
    vistas.add(k);
    return [ref === x.ref ? x : { ...x, ref }];
  });
};
/** @param {Favorito} fila */
const poner = fila => { const i = indiceDe(fila); if (i < 0) lista().push(fila); else lista()[i] = fila; };
/** @param {{tipo: string, ref: string}} f */
const sacar = f => { const i = indiceDe(f); if (i >= 0) lista().splice(i, 1); };
const avisarCambio = () => document.dispatchEvent(new CustomEvent('radar:favoritos'));

/**
 * El nombre de una ficha para la barra y los avisos, o null si ya no está o no se ve.
 * @param {string} tipo @param {string} ref
 * @returns {string | null}
 */
export const tituloFicha = (tipo, ref) => {
  if (tipo === 'persona') { const p = PID.get(ref); return p ? (p.u ? '@' + String(p.u).replace(/^@+/, '') : p.nom || 'Sin usuario') : null; }
  if (tipo === 'campana') { const c = todasCampanas().find(x => String(x.id) === ref); return c ? c.nombre || 'Sin nombre' : null; }
  const x = (T.propuestas || []).find(y => String(y.id) === ref);
  return x ? x.nombre || x.brief?.cli || 'Sin nombre' : null;
};
const TIPO_TXT = { persona: 'Creador', campana: 'Campaña', propuesta: 'Propuesta' };

/* ---------- la estrella ---------- */
/**
 * La estrella de una ficha. `aria-pressed` dice si es favorita; el tooltip, qué hace y la tecla S.
 * @param {Ficha} f @param {string} [clase]
 */
export const botonFavorito = (f, clase = 'pbtn sec') => {
  const e = estrella(esFavorito(fichasAlDia(lista()), { tipo: f.tipo, id: refActual(f.tipo, f.id) }));
  return `<button type="button" class="${clase} fav-boton" data-accion="fav-alternar" data-fav-tipo="${esc(f.tipo)}"
  data-fav-ref="${esc(String(f.id))}" aria-pressed="${e.pulsada}"${attrsAtajo('favorito', e.accion)}>${ESTRELLA}<span>Favorito</span></button>`;
};
/** Las estrellas que ya están en la página, al día (sin repintar la ficha). */
const repintarEstrellas = () => {
  document.querySelectorAll('[data-accion="fav-alternar"]').forEach(b => {
    const el = /** @type {HTMLElement} */ (b);
    const tipo = el.dataset.favTipo || '';
    const e = estrella(esFavorito(fichasAlDia(lista()), { tipo, id: refActual(tipo, el.dataset.favRef || '') }));
    el.setAttribute('aria-pressed', String(e.pulsada));
    const r = rotuloAtajo('favorito', e.accion);
    el.title = r.title;
    if (r.aria) el.setAttribute('aria-keyshortcuts', r.aria); else el.removeAttribute('aria-keyshortcuts');
  });
};

/**
 * Agrega o quita la ficha de favoritos. Se ve al tiro; si la base no lo acepta, vuelve atrás. Avisa con Deshacer.
 * @param {Ficha} f
 */
export const alternarFavorito = async f => {
  const tipo = f.tipo, ref = String(f.id), clave = { tipo, ref };
  const nombre = tituloFicha(tipo, ref) || 'la ficha';
  const id = `${tipo}:${ref}`;
  const antes = lista()[indiceDe(clave)];
  if (!antes) {
    const fila = /** @type {Favorito} */ ({ tipo, ref, orden: ordenNuevo(lista()) });
    poner(fila); avisarCambio();
    const r = await guardando(marcarFavorito(fila), 'el favorito', { id, reintentar: () => { void alternarFavorito(f); } });
    if (!r.ok) { sacar(clave); avisarCambio(); sfx('nada'); return; }
    poner(/** @type {Favorito} */ (r.valor)); avisarCambio(); sfx('tick');
    avisar(textoAviso('agregar-favorito', nombre), { que: queFavorito(true, nombre), deshacer: async () => {
      const x = lista()[indiceDe(clave)];
      if (!x) return true;
      sacar(clave); avisarCambio();
      const y = await guardando(quitarFavorito({ tipo, ref: x.ref }), 'el favorito', { id });
      if (!y.ok) { poner(x); avisarCambio(); return false; }
      return true;
    } });
    return;
  }
  // la fila de la base, con la ref con que se guardó (C3: puede ser otro id del mismo creador)
  sacar(clave); avisarCambio();
  const r = await guardando(quitarFavorito({ tipo, ref: antes.ref }), 'el favorito',
    { id, reintentar: () => { void alternarFavorito(f); } });
  if (!r.ok) { poner(antes); avisarCambio(); sfx('nada'); return; }
  sfx('tick');
  avisar(textoAviso('quitar-favorito', nombre), { que: queFavorito(false, nombre), deshacer: async () => {
    if (indiceDe(clave) >= 0) return true;
    poner(antes); avisarCambio();
    // vuelve a su lugar en la barra (su mismo orden)
    const y = await guardando(marcarFavorito(antes), 'el favorito', { id });
    if (!y.ok) { sacar(clave); avisarCambio(); return false; }
    poner(/** @type {Favorito} */ (y.valor)); avisarCambio();
    return true;
  } });
};

/* ---------- la barra ---------- */
const inicial = t => (String(t).replace(/^[@«\s]+/, '').trim()[0] || '·').toUpperCase();
/** @param {{tipo: string, ref: string, titulo: string}} it @param {string} clase */
const itemHTML = (it, clase) => `<li><button type="button" class="${clase}" data-accion="fav-ir" data-fav-tipo="${esc(it.tipo)}"
  data-fav-ref="${esc(it.ref)}" title="${esc(`${TIPO_TXT[it.tipo] || ''} · ${it.titulo}`)}"><span class="fav-ini" aria-hidden="true">${
    esc(inicial(it.titulo))}</span><span class="lbl">${esc(it.titulo)}</span><span class="fav-sr"> (${esc((TIPO_TXT[it.tipo] || '').toLowerCase())})</span></button></li>`;

/** Pinta "Favoritos" en la barra (escritorio) y en el menú (bajo 1100 px). Sin favoritos, no se ve. */
export const pintarBarraFavoritos = () => {
  const barra = document.getElementById('bFavs'), menu = document.getElementById('mFavs');
  const { items, total } = fichasDeBarra(fichasAlDia(lista()), tituloFicha);
  const todos = total > items.length
    ? `<button type="button" class="fav-todos" data-accion="fav-todos">Ver todos (${total})</button>` : '';
  if (barra) {
    barra.hidden = !items.length;
    barra.innerHTML = items.length ? `<h2 class="bfavs-tit" id="bFavsTit">Favoritos</h2>
      <ul class="bfavs-lista" aria-labelledby="bFavsTit">${items.map(it => itemHTML(it, 'fav-ir')).join('')}</ul>${todos}` : '';
  }
  if (menu) {
    menu.hidden = !items.length;
    menu.innerHTML = items.length ? `<span class="eyebrow" id="mFavsTit">Favoritos</span>
      <ul class="mfavs-lista" aria-labelledby="mFavsTit">${items.map(it => itemHTML(it, 'mit fila fav-ir')).join('')}</ul>${
        total > items.length ? `<button type="button" class="mit fila" data-accion="fav-todos"><b>Ver todos</b><span class="val">${total} favoritos</span></button>` : ''}` : '';
  }
};

/* ---------- los recientes ---------- */
const CLAVE_RECIENTES = 'radar_recientes';
/** Las últimas fichas abiertas en este aparato por quien entró (para ⌘K). */
export const recientes = () => recientesDe(store.get(CLAVE_RECIENTES, null), String(YO.id || ''));
/**
 * Anota que se abrió una ficha (la del creador, una campaña o una propuesta guardada).
 * @param {Ficha} f
 */
export const anotarReciente = f => {
  if (!YO.id || f.id == null || f.id === '') return;
  store.set(CLAVE_RECIENTES, { uid: String(YO.id), lista: sumarReciente(recientes(), { tipo: f.tipo, ref: f.id }) });
};

/**
 * Se llama una vez, al arrancar (main.js).
 * @param {{fichaActual: () => Ficha | null, ir: (f: {tipo: string, id: string}) => unknown, verTodos: () => unknown}} o
 */
export const montarFavoritos = o => {
  fichaActual = o.fichaActual; irA = o.ir; verTodos = () => { o.verTodos(); };
  acciones({
    'fav-alternar': el => { void alternarFavorito({ tipo: /** @type {any} */ (el.dataset.favTipo), id: el.dataset.favRef || '' }); },
    'fav-ir': el => { sfx('nav'); void irA({ tipo: el.dataset.favTipo || '', id: el.dataset.favRef || '' }); },
    'fav-todos': () => verTodos(),
  });
  // la tecla S (S90): sin una ficha abierta, sigue de largo
  registrarAtajos({ favorito: () => { const f = fichaActual(); if (!f) return false; void alternarFavorito(f); } });
  document.addEventListener('radar:favoritos', () => { repintarEstrellas(); pintarBarraFavoritos(); });
  // con la carga nueva (otra campaña, una propuesta borrada) y al cambiar los atajos
  ['radar:datos', 'radar:atajos'].forEach(ev => document.addEventListener(ev, () => { repintarEstrellas(); pintarBarraFavoritos(); }));
  pintarBarraFavoritos();
};
