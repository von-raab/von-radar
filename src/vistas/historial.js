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
import { esc } from '../ui/formato.js';
import { acciones } from '../ui/acciones.js';
import { attrsAtajo, esMac } from '../ui/atajos.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { textoAviso } from '../calculo/avisos.js';
import { store } from '../ui/store.js';
import { sfx } from '../ui/sonido.js';
import { esqLineas, errorBloque, marcarBien } from '../ui/esqueleto.js';
import { teclaCombobox } from '../ui/combobox.js';
import { T, YO, PID, todasCampanas } from '../app/estado.js';
import { registrar } from '../datos/actividad.js';
import { leerEquipo, equipoYaLeido } from '../datos/responsables.js';
import { leerLineaDeTiempo, contarSistema, crearNota, editarNota, borrarNota, volverNota, escucharNotas } from '../datos/historial.js';
import {
  agruparEventos, filtrarEventos, textoEvento, quienEvento, mencionesDe, sugerirMencion, mencionEnCurso, cuandoTexto,
  cuandoAbsoluto, notaAEvento, juntarEventos, quienesVen, cuentaHistorial, iniciales, PAGINA_HISTORIAL,
} from '../calculo/historial.js';

/** @typedef {import('../calculo/historial.js').TipoFicha} TipoFicha */
/** @typedef {import('../calculo/historial.js').Evento} Evento */

const PREF_SISTEMA = 'radar_historial_sistema';
const VER = /** @type {const} */ ([['todo', 'Todo'], ['notas', 'Notas'], ['cambios', 'Cambios']]);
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
const recursoDe = st => st.tipo === 'campana' ? todasCampanas().find(c => String(c.id) === st.id) || null
  : st.tipo === 'propuesta' ? T.propuestas.find(x => String(x.id) === st.id) || null : PID.get(st.id) || null;
const nombreFicha = st => {
  const r = recursoDe(st);
  if (st.tipo === 'persona') return r?.u ? `@${r.u}` : 'este creador';
  if (st.tipo === 'campana') return r?.nombre ? `«${r.nombre}»` : 'esta campaña';
  return r?.nombre ? `la propuesta «${r.nombre}»` : 'esta propuesta';
};
const AYUDA = { persona: 'Las notas de un creador las ve todo el equipo.', campana: 'Las ve quien ve esta campaña.',
  propuesta: 'Las ve quien ve esta propuesta.' };

const equipo = () => equipoYaLeido() || [];
const contexto = st => {
  const ids = new Set(st.eventos.map(e => e.persona_id).filter(Boolean));
  return { tipo: st.tipo, nombres: equipo(), campanas: todasCampanas(), propuestas: T.propuestas,
    personas: [...ids].map(id => PID.get(id)).filter(Boolean) };
};
const registro = st => `nota:${st.clave}`;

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

const formHTML = st => {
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

const contar = st => {
  const n = filtrarEventos(st.eventos, { ver: 'todo', sistema: st.sistema }).length;
  return st.estado === 'listo' ? cuentaHistorial(n, st.hayMas) : '';
};

/** Repinta la lista y los filtros (no el campo: así no se pierde lo que se está escribiendo ni el foco). */
const pintarLista = st => {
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

/* ---------- leer ---------- */
/**
 * El cursor de "Ver más": el último evento de la página tal como lo ordenó la base (creado con sus microsegundos,
 * clase e id). No el último de `st.eventos`: ese orden es del Radar (milisegundos) y lo nuevo en vivo se le junta.
 * @param {any[]} filas
 */
const cursorDe = filas => {
  const u = filas[filas.length - 1];
  return u ? { creado: u.creado, clase: u.clase, id: u.id } : null;
};
// Sin `silencioso`, la primera página reemplaza lo que había (al entrar o al cambiar el interruptor del sistema); con
// él (volver a una ficha ya leída), lo nuevo se junta con lo que ya estaba y no se ve "Cargando".
const cargarHistorial = async (st, { silencioso = false } = {}) => {
  if (!silencioso && st.estado !== 'listo') { st.estado = 'cargando'; pintarLista(st); }
  const sistema = st.sistema;
  try {
    const filas = await leerLineaDeTiempo({ tipo: st.tipo, id: st.id, sistema });
    if (sistema !== st.sistema) return;   // cambió el interruptor mientras tanto: manda la lectura nueva
    if (silencioso && st.estado === 'listo') st.eventos = juntarEventos(st.eventos, filas);
    else { st.eventos = juntarEventos([], filas); st.hayMas = filas.length === PAGINA_HISTORIAL; st.cursor = cursorDe(filas); }
    st.estado = 'listo'; st.leidoEn = Date.now();
    marcarBien(`hist:${st.clave}`);
  } catch {
    if (st.estado !== 'listo') st.estado = 'error';
    else if (!silencioso) avisar('No se pudo leer el historial. Vuelve a intentar.');
  }
  pintarLista(st);
};
const cargarMas = async st => {
  if (st.pidiendoMas || !st.hayMas) return;
  const antes = st.cursor;
  st.pidiendoMas = true; pintarLista(st);
  try {
    const filas = await leerLineaDeTiempo({ tipo: st.tipo, id: st.id, sistema: st.sistema, antes });
    st.eventos = juntarEventos(st.eventos, filas);
    st.hayMas = filas.length === PAGINA_HISTORIAL;
    st.cursor = cursorDe(filas) || st.cursor;
  } catch {
    avisar('No se pudo cargar más del historial. Vuelve a intentar.');
  }
  st.pidiendoMas = false;
  pintarLista(st);
  /** @type {HTMLElement | null} */ (st.raiz?.querySelector('.hist-mas, .hist-lista li:last-child button, .hist-lista'))?.focus?.();
};
const contarDelSistema = async st => {
  // C3 (S108): de un creador fundido, los de todas sus filas (la línea de tiempo ya trae la familia)
  const ids = st.tipo === 'persona' ? PID.get(st.id)?.ids ?? null : null;
  st.nSistema = await contarSistema({ tipo: st.tipo, id: st.id, ids });
  pintarLista(st);
};

/* ---------- en vivo ---------- */
const escribiendo = st => {
  const a = st.raiz?.querySelector('[data-hist-nota]');
  return !!a && (a === document.activeElement || !!/** @type {HTMLTextAreaElement} */ (a).value.trim());
};
const escuchar = st => {
  if (st.dejar) return;
  st.dejar = escucharNotas(st.tipo, st.id, ({ tipo, fila }) => {
    if (!st.raiz?.isConnected) { soltar(st); return; }
    if (tipo === 'DELETE') { st.eventos = st.eventos.filter(e => !(e.clase === 'nota' && e.id === Number(fila.id))); pintarLista(st); return; }
    const ev = notaAEvento(fila);
    const nueva = tipo === 'INSERT' && ev.actor !== YO.id && !st.eventos.some(e => e.clase === 'nota' && e.id === ev.id);
    st.eventos = juntarEventos(st.eventos, [ev]);
    if (nueva) {
      st.nuevas.add(ev.id);
      // no mueve el foco: si estás escribiendo, solo un aviso discreto (role="status") arriba de la lista
      st.llego = escribiendo(st) ? `Llegó una nota de ${quienEvento(ev, equipo())}.` : '';
    }
    pintarLista(st);
  });
};
const soltar = st => { st.dejar?.(); st.dejar = null; };

/* ---------- las menciones (la @) ---------- */
const sugCerrar = st => {
  st.sug = null;
  const raiz = st.raiz; if (!raiz) return;
  const lista = /** @type {HTMLElement} */ (raiz.querySelector('.hist-sug'));
  lista.hidden = true; lista.innerHTML = '';
  raiz.querySelector('[data-hist-nota]')?.setAttribute('aria-activedescendant', '');
};
const sugPintar = st => {
  const raiz = st.raiz; if (!raiz || !st.sug) return;
  const lista = /** @type {HTMLElement} */ (raiz.querySelector('.hist-sug'));
  const s = st.sug;
  lista.innerHTML = s.lista.length ? s.lista.map((m, i) => `<li id="hist-sug-${st.n}-${i}" role="option" class="cbx-op${
    i === s.activo ? ' activo' : ''}" aria-selected="${i === s.activo}" data-i="${i}">${esc(m.nombre)}</li>`).join('')
    : `<li class="cbx-nada" role="presentation">${equipoYaLeido() ? 'Nadie más ve esta ficha con ese nombre' : 'Cargando el equipo…'}</li>`;
  lista.hidden = false;
  raiz.querySelector('[data-hist-nota]')?.setAttribute('aria-activedescendant', s.activo >= 0 ? `hist-sug-${st.n}-${s.activo}` : '');
  const vivo = raiz.querySelector('[data-hist-sugvivo]');
  if (vivo) vivo.textContent = s.lista.length ? `${s.lista.length === 1 ? 'Una persona' : `${s.lista.length} personas`} para mencionar. Flechas para elegir, Enter para mencionar.` : '';
};
const sugActualizar = (st, area) => {
  const m = mencionEnCurso(area.value, area.selectionStart ?? area.value.length);
  if (!m) { if (st.sug) sugCerrar(st); return; }
  if (!equipoYaLeido()) leerEquipo().then(() => { if (st.sug) sugActualizar(st, area); }, () => {});
  const gente = quienesVen({ tipo: st.tipo, recurso: recursoDe(st), responsables: T.responsables, equipo: equipo(), yo: YO.id });
  st.sug = { ...m, lista: sugerirMencion(m.prefijo, gente), activo: st.sug?.prefijo === m.prefijo ? st.sug.activo : 0 };
  if (!st.sug.lista.length) st.sug.activo = -1;
  sugPintar(st);
};
const sugElegir = (st, area, i) => {
  const s = st.sug; const m = s?.lista[i]; if (!s || !m) return;
  const fin = area.selectionStart ?? area.value.length;
  const poner = `@${m.nombre} `;
  area.value = area.value.slice(0, s.inicio) + poner + area.value.slice(fin);
  const cursor = s.inicio + poner.length;
  area.setSelectionRange(cursor, cursor);
  st.borrador = area.value;
  sugCerrar(st);
  area.focus();
  sfx('tick');
};

/* ---------- escribir, editar, borrar ---------- */
const errorCampo = (st, texto) => {
  const p = st.raiz?.querySelector('.hist-error');
  if (p) p.textContent = texto;
  const area = st.raiz?.querySelector('[data-hist-nota]');
  if (texto) area?.setAttribute('aria-invalid', 'true'); else area?.removeAttribute('aria-invalid');
};
const mencionesDeTexto = (st, texto) => mencionesDe(texto,
  quienesVen({ tipo: st.tipo, recurso: recursoDe(st), responsables: T.responsables, equipo: equipo(), yo: YO.id })).ids;

const borrarCallado = async (st, id) => {
  const r = await guardando(borrarNota(id), 'la nota', { id: registro(st) });
  if (r.ok) { st.eventos = juntarEventos(st.eventos, [notaAEvento(r.valor)]); pintarLista(st); }
  return r.ok;
};
const guardarNota = async st => {
  const area = /** @type {HTMLTextAreaElement | null} */ (st.raiz?.querySelector('[data-hist-nota]'));
  if (!area) return;
  const texto = area.value.trim();
  if (!texto) { errorCampo(st, 'Escribe la nota antes de guardarla.'); area.focus(); return; }
  errorCampo(st, '');
  const boton = /** @type {HTMLButtonElement | null} */ (st.raiz?.querySelector('.hist-nueva [type="submit"]'));
  if (boton?.getAttribute('aria-busy') === 'true') return;
  boton?.setAttribute('aria-busy', 'true'); if (boton) boton.textContent = 'Guardando…';
  const intento = () => crearNota({ tipo: st.tipo, id: st.id, texto, menciones: mencionesDeTexto(st, texto) });
  const r = await guardando(intento(), 'la nota', { id: registro(st), reintentar: () => guardarNota(st) });
  boton?.removeAttribute('aria-busy'); if (boton) boton.textContent = 'Guardar nota';
  if (!r.ok) { errorCampo(st, `No se guardó la nota. ${r.error?.message || ''} Lo que escribiste sigue acá.`); return; }
  const ev = notaAEvento(r.valor);
  st.eventos = juntarEventos(st.eventos, [ev]);
  if (st.raiz?.querySelector('[data-hist-nota]') === area && area.value.trim() === texto) { area.value = ''; st.borrador = ''; }
  st.llego = '';
  pintarLista(st);
  registrar('nota', { [`${st.tipo}_id`]: st.id });
  sfx('listo');
  avisar(textoAviso('escribir-nota'), { que: 'la nota nueva', deshacer: () => borrarCallado(st, ev.id) });
};
const guardarEdicion = async (st, id) => {
  const ev = st.eventos.find(e => e.clase === 'nota' && e.id === id); if (!ev) return;
  const area = /** @type {HTMLTextAreaElement | null} */ (st.raiz?.querySelector('[data-hist-editar]'));
  const texto = (area?.value ?? st.editTexto).trim();
  if (!texto) { area?.focus(); errorCampo(st, 'La nota no puede quedar vacía. Para sacarla, usa Borrar.'); return; }
  errorCampo(st, '');
  if (texto === ev.texto) { st.editando = null; pintarLista(st); return; }
  const antes = { texto: ev.texto || '', menciones: ev.menciones || [] };
  st.eventos = juntarEventos(st.eventos, [{ ...ev, texto, editada_en: new Date().toISOString() }]);
  st.editando = null; pintarLista(st);
  focoNota(st, id);
  const r = await guardando(editarNota(id, { texto, menciones: mencionesDeTexto(st, texto) }), 'la nota', { id: registro(st) });
  if (!r.ok) { st.eventos = juntarEventos(st.eventos, [ev]); st.editando = id; st.editTexto = texto; pintarLista(st); return; }
  st.eventos = juntarEventos(st.eventos, [notaAEvento(r.valor)]);
  pintarLista(st);
  sfx('listo');
  avisar(textoAviso('editar-nota'), { que: 'la edición de la nota', deshacer: async () => {
    const x = await guardando(editarNota(id, antes), 'la nota', { id: registro(st) });
    if (x.ok) { st.eventos = juntarEventos(st.eventos, [notaAEvento(x.valor)]); pintarLista(st); }
    return x.ok;
  } });
};
const borrar = async (st, id) => {
  const ev = st.eventos.find(e => e.clase === 'nota' && e.id === id); if (!ev) return;
  st.eventos = juntarEventos(st.eventos, [{ ...ev, borrada_en: new Date().toISOString() }]);
  pintarLista(st);
  /** @type {HTMLElement | null} */ (st.raiz?.querySelector('[data-hist-nota]'))?.focus({ preventScroll: true });
  sfx('menos');
  const r = await guardando(borrarNota(id), 'la nota', { id: registro(st) });
  if (!r.ok) { st.eventos = juntarEventos(st.eventos, [ev]); pintarLista(st); return; }
  st.eventos = juntarEventos(st.eventos, [notaAEvento(r.valor)]);
  avisar(textoAviso('borrar-nota'), { que: 'borrar la nota', deshacer: async () => {
    const x = await guardando(volverNota(id), 'la nota', { id: registro(st) });
    if (x.ok) { st.eventos = juntarEventos(st.eventos, [notaAEvento(x.valor)]); pintarLista(st); }
    return x.ok;
  } });
};
const focoNota = (st, id) => /** @type {HTMLElement | null} */ (st.raiz?.querySelector(`[data-nota="${id}"] [data-accion="hist-editar"]`))?.focus();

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
