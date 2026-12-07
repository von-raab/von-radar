// Historial (vistas/historial.js): pintar. La lista de una ficha (notas, cambios y grupos de cambios), los filtros, el
// formulario de la nota y el número de la cabecera. pintarLista repinta la lista y los filtros sin tocar el campo de la
// nota. Cada función recibe el estado de esa ficha (`st`, vistas/historial.js).
import { esc } from '../../ui/formato.js';
import { attrsAtajo, esMac } from '../../ui/atajos.js';
import { esqLineas, errorBloque } from '../../ui/esqueleto.js';
import { T, YO, PID, todasCampanas } from '../../app/estado.js';
import { equipoYaLeido } from '../../datos/responsables.js';
import {
  agruparEventos, filtrarEventos, textoEvento, quienEvento, mencionesDe, cuandoTexto, cuandoAbsoluto, cuentaHistorial,
  iniciales,
} from '../../calculo/historial.js';

/** @typedef {import('../../calculo/historial.js').Evento} Evento */

const VER = /** @type {const} */ ([['todo', 'Todo'], ['notas', 'Notas'], ['cambios', 'Cambios']]);

export const recursoDe = st => st.tipo === 'campana' ? todasCampanas().find(c => String(c.id) === st.id) || null
  : st.tipo === 'propuesta' ? T.propuestas.find(x => String(x.id) === st.id) || null : PID.get(st.id) || null;
const nombreFicha = st => {
  const r = recursoDe(st);
  if (st.tipo === 'persona') return r?.u ? `@${r.u}` : 'este creador';
  if (st.tipo === 'campana') return r?.nombre ? `«${r.nombre}»` : 'esta campaña';
  return r?.nombre ? `la propuesta «${r.nombre}»` : 'esta propuesta';
};
const AYUDA = { persona: 'Las notas de un creador las ve todo el equipo.', campana: 'Las ve quien ve esta campaña.',
  propuesta: 'Las ve quien ve esta propuesta.' };

export const equipo = () => equipoYaLeido() || [];
const contexto = st => {
  const ids = new Set(st.eventos.map(e => e.persona_id).filter(Boolean));
  return { tipo: st.tipo, nombres: equipo(), campanas: todasCampanas(), propuestas: T.propuestas,
    personas: [...ids].map(id => PID.get(id)).filter(Boolean) };
};
export const registro = st => `nota:${st.clave}`;

/* ---------- pintar ---------- */
const textoConMenciones = (texto, menciones) => {
  // solo se resalta a quien la base dejó en `menciones` (S85: quien es del equipo y ve la ficha)
  const gente = equipo().filter(m => (menciones || []).includes(m.user_id));
  return mencionesDe(texto, gente).partes
    .map(p => p.id ? `<mark class="hist-mencion">${esc(p.texto)}</mark>` : esc(p.texto)).join('');
};
const cuando = iso => `<time class="hist-cuando" datetime="${esc(iso)}" title="${esc(cuandoAbsoluto(iso))}">${esc(cuandoTexto(iso))}</time>`;
const RECUPERADO = '<span class="hist-recup">(recuperado del registro anterior)</span>';

const notaHTML = (st, e) => {
  const quien = quienEvento(e, equipo());
  const mia = !!YO.id && e.actor === YO.id;
  const puedeBorrar = mia || YO.rol === 'admin';
  const editando = st.editando === e.id;
  return `<li class="hist-ev hist-nota${st.nuevas.has(e.id) ? ' nueva' : ''}" data-nota="${e.id}">
    <span class="hist-ini" aria-hidden="true">${esc(iniciales(quien))}</span>
    <div class="hist-cuerpo">
      <p class="hist-meta"><b>${esc(quien)}</b> <span class="hist-sr">escribió</span> ${cuando(e.creado)}${
        e.editada_en ? ' <span class="hist-editada">· editada</span>' : ''}</p>
      ${editando ? `<div class="hist-editar">
          <label class="hist-sr" for="hist-ed-${st.n}">Editar la nota</label>
          <textarea id="hist-ed-${st.n}" class="hist-area" rows="3" maxlength="4000" data-hist-editar>${esc(st.editTexto)}</textarea>
          <div class="hist-acc"><button type="button" class="pbtn chico" data-accion="hist-guardar-edicion" data-id="${e.id}">Guardar cambios</button>
            <button type="button" class="pbtn sec chico" data-accion="hist-cancelar" data-id="${e.id}">Cancelar</button></div></div>`
        : `<p class="hist-texto">${textoConMenciones(e.texto || '', e.menciones)}</p>`}
      ${!editando && (mia || puedeBorrar) ? `<div class="hist-nacc">
        ${mia ? `<button type="button" class="lnk" data-accion="hist-editar" data-id="${e.id}">Editar<span class="hist-sr"> la nota</span></button>` : ''}
        ${puedeBorrar ? `<button type="button" class="lnk" data-accion="hist-borrar" data-id="${e.id}">Borrar<span class="hist-sr"> la nota</span></button>` : ''}
      </div>` : ''}
    </div></li>`;
};
const cambioHTML = (st, e, ctx) => {
  const quien = quienEvento(e, equipo());
  return `<li class="hist-ev hist-cambio">
    <span class="hist-ini sis" aria-hidden="true">${esc(iniciales(quien))}</span>
    <div class="hist-cuerpo"><p class="hist-linea"><b>${esc(quien)}</b> ${esc(textoEvento(e, ctx))} ${cuando(e.creado)}${
      e.recuperado ? ' ' + RECUPERADO : ''}</p></div></li>`;
};
const grupoHTML = (st, g, ctx) => {
  const quien = quienEvento(g, equipo());
  const abierto = st.abiertos.has(g.id);
  const idLista = `hist-g-${st.n}-${g.id}`;
  return `<li class="hist-ev hist-grupo">
    <span class="hist-ini sis" aria-hidden="true">${esc(iniciales(quien))}</span>
    <div class="hist-cuerpo">
      <p class="hist-linea"><b>${esc(quien)}</b> cambió ${g.eventos.length} cosas ${cuando(g.creado)}
        <button type="button" class="lnk hist-abrir" data-accion="hist-grupo" data-grupo="${esc(g.id)}" aria-expanded="${abierto}"
          aria-controls="${idLista}">${abierto ? 'Ocultar' : 'Ver cuáles'}<span class="hist-sr">: los ${g.eventos.length} cambios de ${esc(quien)}</span></button></p>
      <ul class="hist-sub" id="${idLista}"${abierto ? '' : ' hidden'}>
        ${g.eventos.map(e => `<li>${esc(textoEvento(e, ctx))} ${cuando(e.creado)}${e.recuperado ? ' ' + RECUPERADO : ''}</li>`).join('')}
      </ul>
    </div></li>`;
};

const vacioTexto = st => st.ver === 'notas' ? 'Todavía no hay notas. Escribe la primera arriba.'
  : st.ver === 'cambios' ? (st.sistema ? 'Todavía no hay cambios.' : 'No hay cambios del equipo. Enciende "Mostrar cambios del sistema" para ver los demás.')
    : 'Todavía no hay nada acá. Escribe la primera nota.';

const listaHTML = st => {
  if (st.estado === 'error') return errorBloque({ que: 'el historial', clave: `hist:${st.clave}`, accion: 'hist-reintentar' });
  if (st.estado !== 'listo') return esqLineas({ que: 'el historial', lineas: 3 });
  const ver = filtrarEventos(st.eventos, { ver: st.ver, sistema: st.sistema });
  const ctx = contexto(st);
  const items = agruparEventos(ver);
  return `${items.length ? `<ol class="hist-lista" aria-label="Historial de ${esc(nombreFicha(st))}">${items.map(x =>
      x.clase === 'nota' ? notaHTML(st, /** @type {Evento} */ (x)) : x.clase === 'grupo' ? grupoHTML(st, x, ctx)
        : cambioHTML(st, /** @type {Evento} */ (x), ctx)).join('')}</ol>`
    : `<p class="hist-vacio">${esc(vacioTexto(st))}</p>`}
    ${st.hayMas ? `<button type="button" class="pbtn sec chico hist-mas" data-accion="hist-mas"${st.pidiendoMas ? ' aria-busy="true" disabled' : ''}>${
      st.pidiendoMas ? 'Cargando…' : 'Ver más'}</button>` : ''}`;
};

const filtrosHTML = st => `<div class="hist-ver" role="group" aria-label="Qué mostrar">${VER.map(([k, l]) =>
    `<button type="button" data-accion="hist-ver" data-ver="${k}" aria-pressed="${st.ver === k}">${l}</button>`).join('')}</div>
  <label class="hist-sis"><input type="checkbox" data-hist-sistema${st.sistema ? ' checked' : ''}>
    <span>Mostrar cambios del sistema${st.nSistema != null ? ` (${st.nSistema})` : ''}</span></label>`;

export const formHTML = st => {
  const atajo = esMac() ? '⌘ Enter' : 'Ctrl Enter';
  return `<form class="hist-nueva" data-hist-form novalidate>
    <label class="hist-sr" for="hist-nota-${st.n}">Nota para el equipo</label>
    <div class="hist-campo">
      <textarea id="hist-nota-${st.n}" class="hist-area" rows="2" maxlength="4000" data-hist-nota
        placeholder="Escribe una nota para el equipo… (@ para mencionar)" aria-autocomplete="list"
        aria-controls="hist-sug-${st.n}" aria-describedby="hist-ayuda-${st.n}"${attrsAtajo('nota', 'Nota para el equipo')}>${esc(st.borrador)}</textarea>
      <ul class="hist-sug" id="hist-sug-${st.n}" role="listbox" aria-label="Mencionar a" hidden></ul>
    </div>
    <div class="hist-pie">
      <p class="hist-ayuda" id="hist-ayuda-${st.n}">${esc(AYUDA[st.tipo])} <span class="hist-atajo">${atajo} guarda.</span></p>
      <button type="submit" class="pbtn chico">Guardar nota</button>
    </div>
    <p class="hist-error" id="hist-err-${st.n}" role="alert"></p>
    <p class="hist-sr" role="status" data-hist-sugvivo></p>
  </form>`;
};

export const contar = st => {
  const n = filtrarEventos(st.eventos, { ver: 'todo', sistema: st.sistema }).length;
  return st.estado === 'listo' ? cuentaHistorial(n, st.hayMas) : '';
};

/** Repinta la lista y los filtros (no el campo: así no se pierde lo que se está escribiendo ni el foco). */
export const pintarLista = st => {
  const raiz = st.raiz;
  if (!raiz || !raiz.isConnected) return;
  const enEdicion = raiz.querySelector('[data-hist-editar]') === document.activeElement;
  const enFiltro = raiz.querySelector('.hist-filtros')?.contains(document.activeElement)
    ? /** @type {HTMLElement} */ (document.activeElement) : null;
  const filtro = enFiltro ? (enFiltro.dataset.ver ? `[data-ver="${enFiltro.dataset.ver}"]` : '[data-hist-sistema]') : null;
  /** @type {HTMLElement} */ (raiz.querySelector('.hist-filtros')).innerHTML = filtrosHTML(st);
  /** @type {HTMLElement} */ (raiz.querySelector('.hist-datos')).innerHTML = listaHTML(st);
  /** @type {HTMLElement} */ (raiz.querySelector('.hist-llego')).textContent = st.llego;
  const n = raiz.querySelector('.hist-n');
  if (n) n.textContent = contar(st) ? `(${contar(st)})` : '';
  if (filtro) /** @type {HTMLElement | null} */ (raiz.querySelector(filtro))?.focus();
  const ed = /** @type {HTMLTextAreaElement | null} */ (raiz.querySelector('[data-hist-editar]'));
  if (ed && enEdicion) { ed.focus(); ed.selectionStart = ed.selectionEnd = ed.value.length; }
  st.alContar?.(contar(st));
};
