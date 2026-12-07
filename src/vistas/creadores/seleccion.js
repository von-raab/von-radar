// Creadores (vistas/creadores.js): elegir creadores. Armar una campaña desde la búsqueda (S34; S68 para agregar a una
// campaña que ya existe) y la selección en lote con su barra (S43 → S83), con el filtro "Ocultar los que ya están en
// «X»". resultados.js pinta las casillas con lo de acá.
import { esc } from '../../ui/formato.js';
import { $, olvidarHTML } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { acciones } from '../../ui/acciones.js';
import { irA } from '../../ui/navegacion.js';
import { P, PID, F, todasCampanas } from '../../app/estado.js';
import { guardando } from '../../ui/guardado.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso } from '../../calculo/avisos.js';
import { SEL } from '../campanas.js';
import { sumarSeleccion, restarSeleccion, estadoPagina, idsEnDestino, sinLosQueYaEstan, textoLote } from '../../calculo/lote.js';
import { guardarPropuesta, leerPropuesta } from '../../datos/trabajo.js';
import { montarSeleccion, casillaSel } from '../../ui/seleccion.js';
import { montarBarraLote, loteACampana } from '../lote.js';
import { scPropuestas, scGuardarYa, scSiAbiertaRecargar } from '../scouting.js';
import { abrirCampanaVista } from '../campana.js';
import { primeraPagina, resultados, repintar } from './busqueda.js';

const grid = document.getElementById('grid'), lbody = document.getElementById('lbody');

/* ---------- armar una campaña desde la búsqueda (S34) ----------
   "Crear campaña" en la barra de resultados pasa la grilla a modo selección: cada plantilla lleva una
   casilla y el clic la marca en vez de abrir la ficha. Una barra fija dice cuántos van y lleva a Crear
   campaña con ellos ya invitados, por el mismo SEL que usa esa vista. */
let ARMANDO = false;
export const ELEGIDOS = new Set();
// S68: "Agregar creadores" desde la vista de una campaña abre este mismo modo con la campaña ya elegida (DESTINO):
// la barra dice a cuál van y el botón los agrega ahí (como "Agregar a campaña…" del lote de S43) y vuelve a la campaña.
let DESTINO = null;
let armarMsg = '';
// S84: al agregar a una campaña, "Ocultar los que ya están en esta campaña" viene marcado (F.ocultarEn de S83); al
// salir vuelve el filtro que había antes.
/** @type {typeof F.ocultarEn | undefined} */ let OCULTAR_ANTES;
export const destinoCamp = () => DESTINO ? todasCampanas().find(c => String(c.id) === DESTINO) || null : null;
export const armando = () => ARMANDO;
export const casilla = p => `<button class="celegir" type="button" role="checkbox" data-accion="elegir" data-id="${esc(p.id)}"
    aria-checked="${ELEGIDOS.has(p.id)}" aria-label="Elegir a ${esc(p.u)} para la campaña"></button>`;
export const pintarArmar = () => {
  const barra = $('armarBarra'), btn = $('bArmarCamp');
  const on = armando();
  btn.setAttribute('aria-pressed', String(on));
  barra.classList.toggle('on', on);
  barra.toggleAttribute('hidden', !on);
  document.body.classList.toggle('armando', on);
  if (!on) { barra.innerHTML = ''; return; }
  const n = ELEGIDOS.size;
  const dest = destinoCamp();
  if (dest) {
    barra.innerHTML = `<span class="n"><b>${n}</b> ${n === 1 ? 'elegido' : 'elegidos'}</span>
      <span class="ayuda">${armarMsg ? esc(armarMsg) : `Para «${esc(dest.nombre || 'la campaña')}». Los que ya están no se repiten.`}</span>
      <label class="armar-ocultar"><input type="checkbox" class="selcas" data-armar-ocultar${
        F.ocultarEn?.tipo === 'campana' && String(F.ocultarEn.id) === String(dest.id) ? ' checked' : ''}> Ocultar los que ya están en esta campaña</label>
      <button class="pbtn sec" type="button" data-accion="armarCancelar">Volver a la campaña</button>
      <button class="pbtn" type="button" data-accion="armarCrear" ${n ? '' : 'disabled'}>Agregar${n ? ` ${n}` : ''} a la campaña</button>`;
    return;
  }
  barra.innerHTML = `<span class="n"><b>${n}</b> ${n === 1 ? 'elegido' : 'elegidos'}</span>
    <span class="ayuda">${n ? 'Marca más o crea la campaña con estos.' : 'Marca las plantillas que quieres invitar.'}</span>
    <button class="pbtn sec" type="button" data-accion="armarCancelar">Cancelar</button>
    <button class="pbtn" type="button" data-accion="armarCrear" ${n ? '' : 'disabled'}>Crear campaña${n ? ` con ${n}` : ''}</button>`;
};
export const armarToggle = () => {
  ARMANDO = !ARMANDO;
  if (!ARMANDO) {
    ELEGIDOS.clear(); DESTINO = null; armarMsg = '';
    if (OCULTAR_ANTES !== undefined) { F.ocultarEn = OCULTAR_ANTES; OCULTAR_ANTES = undefined; }
  }
  sfx(ARMANDO ? 'mas' : 'menos');
  repintar();
};
export const elegir = id => {
  if (ELEGIDOS.has(id)) ELEGIDOS.delete(id); else ELEGIDOS.add(id);
  sfx('tick');
  const on = ELEGIDOS.has(id);
  olvidarHTML(grid);   // la grilla cambia acá sin render: el próximo render la vuelve a poner
  grid.querySelectorAll(`.item[data-id="${CSS.escape(id)}"]`).forEach(it => {
    it.classList.toggle('elegido', on);
    it.querySelector('.celegir')?.setAttribute('aria-checked', String(on));
  });
  pintarArmar();
};
// Crear campaña con los elegidos: entran a SEL (una pieza cada uno, como el "+" de las sugerencias)
// y se abre la vista, que los pinta como invitados.
export const armarCrear = async () => {
  if (!ELEGIDOS.size) return;
  if (DESTINO) { await armarAgregar(); return; }
  ELEGIDOS.forEach(id => { if (!SEL.has(id)) SEL.set(id, 1); });
  ELEGIDOS.clear(); ARMANDO = false;
  repintar();
  irA('camp');
};

/**
 * S68: Creadores en modo "armar campaña" para agregar gente a una campaña que ya existe (en grilla, con las casillas).
 * @param {string} id la campaña
 */
export const armarEnCampana = async id => {
  ARMANDO = true; DESTINO = String(id); armarMsg = ''; ELEGIDOS.clear();
  if (OCULTAR_ANTES === undefined) OCULTAR_ANTES = F.ocultarEn;
  const dest = destinoCamp();
  F.ocultarEn = dest ? { tipo: 'campana', id: String(dest.id), nombre: dest.nombre || '' } : F.ocultarEn;
  primeraPagina();
  const bl = $('bLista');
  if (bl.getAttribute('aria-pressed') === 'true') { bl.setAttribute('aria-pressed', 'false'); bl.textContent = 'Vista lista'; }
  await irA('busca');
  repintar();
  /** @type {HTMLElement | null} */ ($('armarBarra').querySelector('[data-accion="armarCancelar"]'))?.focus({ preventScroll: true });
};
export const armarSalir = () => {
  const id = DESTINO; ARMANDO = false; DESTINO = null; armarMsg = ''; ELEGIDOS.clear();
  if (OCULTAR_ANTES !== undefined) { F.ocultarEn = OCULTAR_ANTES; OCULTAR_ANTES = undefined; }
  repintar(); return id;
};
const armarAgregar = async () => {
  const dest = destinoCamp();
  if (!dest) { armarSalir(); return; }
  const gente = [...ELEGIDOS].map(id => PID.get(id)).filter(Boolean);
  const btn = /** @type {HTMLButtonElement | null} */ ($('armarBarra').querySelector('[data-accion="armarCrear"]'));
  if (btn) { btn.disabled = true; btn.textContent = 'Agregando…'; }
  const r = await loteACampana(String(dest.id), gente);
  if (!r.ok) { armarMsg = r.texto; sfx('nada'); pintarArmar(); return; }
  const id = armarSalir();
  sfx(r.agregados ? 'listo' : 'nada');
  await abrirCampanaVista(id);
  avisar(r.agregados ? textoAviso('agregar-a-campana', `${r.agregados} ${r.agregados === 1 ? 'creador' : 'creadores'}`) : r.texto);
};

/* ---------- la selección y las acciones en lote (S43 → S83) ----------
   En la lista y en la grilla de plantillas cada creador lleva su casilla (en la grilla aparece al pasar el mouse o
   con el foco, y siempre si ya hay alguien elegido); la cabecera de la lista, una para toda la página. Shift + clic
   marca el rango, X la fila o tarjeta con foco, Ctrl/⌘ A todo lo filtrado y Esc quita la selección (ui/seleccion.js).
   La selección sobrevive a la página y a los filtros: la barra dice cuántos no se ven con el filtro de ahora. La
   barra (vistas/lote.js) trae Agregar a propuesta…, Agregar a campaña…, Etiquetar…, Exportar a Excel y Quitar
   selección, cada una con su aviso y "Deshacer". Mientras se arma una campaña (S34/S68) manda ese modo. */
export const loteOn = () => !armando();
const enLista = () => $('bLista').getAttribute('aria-pressed') === 'true';
/** La selección (ui/seleccion.js) y su barra (vistas/lote.js): se arman en montarLote. */
let SELC = null, BARRA = null;
export const elegido = id => !!SELC?.tiene(id);
const idsPagina = () => (enLista() ? [...lbody.querySelectorAll('input[data-sel]')] : [...grid.querySelectorAll('input[data-sel]')])
  .map(el => /** @type {HTMLElement} */ (el).dataset.sel || '');
export const loteCasilla = p => `<td class="lsel">${casillaSel(p.id, p.u, elegido(p.id))}</td>`;
// A una propuesta: se lee como está ahora en la base, se suman los que faltan y se guarda con esa versión
// (como el guardado de Scouting); si alguien guardó entre medio, la base no la cambia y se avisa.
const loteAPropuesta = async (id, ids) => {
  const x = scPropuestas().find(y => String(y.id) === id);
  if (!x) return { ok: false, texto: 'Esa propuesta ya no está.' };
  await scGuardarYa();
  const lei = await guardando(leerPropuesta(x.id), 'la propuesta', { id: x.id });
  if (!lei.ok) return { ok: false, texto: lei.error?.message || 'No se pudo leer la propuesta.' };
  const s = sumarSeleccion(lei.valor.seleccion, ids);
  if (s.agregados.length) {
    const g = await guardando(guardarPropuesta(x.id, lei.valor.version, { seleccion: s.seleccion }), 'la propuesta', { id: x.id });
    if (!g.ok) return { ok: false, texto: g.error?.message || 'No se guardó la propuesta.' };
    Object.assign(x, g.valor);
  } else Object.assign(x, lei.valor);
  scSiAbiertaRecargar(x);
  const texto = textoLote({ accion: 'agregar', n: s.agregados.length, destino: x.nombre || 'la propuesta',
    yaEstaban: s.yaEstaban.length });
  const agregados = s.agregados;
  return { ok: true, n: agregados.length, accion: 'a-propuesta', texto, que: texto,
    deshacer: agregados.length ? () => quitarDePropuesta(x, agregados) : undefined };
};
// "Deshacer" de "Agregar a propuesta…": la lee como está en la base y saca solo los que se agregaron, guardando con
// esa versión (la misma verificación que al agregar: lo que otro sumó o cambió después se queda).
const quitarDePropuesta = async (x, ids) => {
  await scGuardarYa();
  const lei = await guardando(leerPropuesta(x.id), 'la propuesta', { id: x.id });
  if (!lei.ok) return false;
  const s = restarSeleccion(lei.valor.seleccion, ids);
  if (!s.sacados.length) {
    Object.assign(x, lei.valor); scSiAbiertaRecargar(x);
    return { ok: false, motivo: 'Ya no estaban en la propuesta: alguien los sacó antes.' };
  }
  const g = await guardando(guardarPropuesta(x.id, lei.valor.version, { seleccion: s.seleccion }), 'la propuesta', { id: x.id });
  if (!g.ok) return false;
  Object.assign(x, g.valor);
  scSiAbiertaRecargar(x);
  if (F.ocultarEn) repintar();
  return true;
};
/* "Ocultar los que ya están en «X»" (S83): un filtro de la sesión, con su chip en la barra de filtros. No entra a
   los filtros guardados de S42 (serializarFiltros no lo conoce). Una persona fundida está si cualquiera de sus ids
   está (calculo/lote.js, idsEnDestino y sinLosQueYaEstan). */
const filasCampanaEnMemoria = () => P.flatMap(p => (p.hist || []).filter(h => h.cid != null)
  .map(h => ({ campana_id: h.cid, persona_id: p.id })));
export const sinLosDelDestino = r => {
  if (!F.ocultarEn) return r;
  return sinLosQueYaEstan(r, idsEnDestino(F.ocultarEn, { propuestas: scPropuestas(), filasCampana: filasCampanaEnMemoria() }));
};
export const pintarOcultar = () => {
  const el = $('fOcultar');
  const d = F.ocultarEn;
  el.hidden = !d;
  if (!d) return;
  const t = `Sin los de «${d.nombre || 'ese destino'}»`;
  /** @type {HTMLElement} */ (el.querySelector('.n')).textContent = t;
  el.querySelector('button')?.setAttribute('aria-label', `${t}: quitar este filtro`);
};
const ponerOcultar = d => { F.ocultarEn = d; primeraPagina(); repintar(); };
export const pintarLote = () => {
  if (!SELC || !BARRA) return;
  const todos = /** @type {HTMLInputElement} */ ($('loteTodos'));
  const on = loteOn() && enLista();
  /** @type {HTMLElement} */ (todos.closest('th')).hidden = !on;
  if (on) {
    const est = estadoPagina(idsPagina(), /** @type {Set<string>} */ (SELC.sel()));
    todos.checked = est === 'todos'; todos.indeterminate = est === 'algunos';
  }
  grid.classList.toggle('con-sel', loteOn() && SELC.n() > 0);
  BARRA.pintar();
};
export const montarLote = () => {
  SELC = montarSeleccion([grid, $('listaw')], { ids: () => resultados().map(p => p.id), activo: loteOn,
    alCambiar: () => { olvidarHTML(grid); olvidarHTML(lbody); pintarLote(); } });
  BARRA = montarBarraLote($('loteBarra'), {
    pre: 'lote', sel: SELC, visible: () => loteOn() && !$('vBusca').classList.contains('oculto'),
    visibles: () => resultados().map(p => p.id), pagina: idsPagina,
    acciones: ['propuesta', 'campana', 'etiqueta', 'excel'],
    propuesta: { opciones: () => scPropuestas().filter(x => x.id).map(x => ({ v: String(x.id), l: x.nombre || 'Sin cliente' })),
      agregar: loteAPropuesta },
    alOcultar: ponerOcultar, ocultoEn: () => F.ocultarEn,
    alTerminar: () => repintar(),
    foco: () => (enLista() ? $('loteTodos') : grid.querySelector('.carta-abrir')),
  });
  acciones({ 'quitar-ocultar': () => { sfx('menos'); ponerOcultar(null); $('q').focus(); } });
  const todos = /** @type {HTMLInputElement} */ ($('loteTodos'));
  todos.addEventListener('change', () => { SELC?.marcar(idsPagina(), todos.checked); sfx(todos.checked ? 'tick' : 'menos'); });
  // la celda de la casilla es parte de la casilla: un clic al lado de ella la marca y no abre la ficha
  lbody.addEventListener('click', e => {
    const td = e.target instanceof Element ? e.target.closest('td.lsel') : null;
    if (td && e.target === td) { e.stopPropagation(); /** @type {HTMLElement | null} */ (td.querySelector('input'))?.click(); }
  });
};
