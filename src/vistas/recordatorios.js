// S89 · Recordatorios (solo en B): "Recordarme" en la ficha del creador, la cabecera de la campaña y la de la propuesta
// (y la tecla H o "Recordarme sobre…" en ⌘K con una de ellas abierta). Un <dialog> chico junto al botón ofrece esta
// tarde, mañana, en 3 días, el lunes o elegir fecha y hora, con "¿Qué tienes que hacer? (opcional)". En la ficha, cada
// recordatorio propio sin hacer es una línea "Recordatorio: mañana 9:00 · Posponer · Hecho"; Mi día los muestra en
// Vencido, Hoy y Recordatorios con las mismas acciones (data-accion rec-posponer y rec-hecho).
// Crear, posponer y marcar hecho entran al historial de Deshacer. Son personales (RLS): nadie más los ve.
// Lo puro está en calculo/recordatorios.js; la base, en datos/recordatorios.js. Viene al entrar: lo usan la ficha, la
// campaña, Scouting y Mi día. Cuando algo cambia avisa con `radar:recordatorios`.
import { esc } from '../ui/formato.js';
import { esB } from '../ui/version.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { T, PID, todasCampanas } from '../estado.js';
import { textoAviso } from '../calculo/avisos.js';
import { opcionesRecordar, opcionesPosponer, posponer, recordatoriosDe, cuandoRecordatorio, pospuestoTxt, fichaDe,
  instanteDeCampos, camposDe, queRecordatorio, estadoRecordatorio, esTeclaRecordar, diaCorto, TEXTO_MAX } from '../calculo/recordatorios.js';
import { crearRecordatorio, posponerRecordatorio, marcarRecordatorio, borrarRecordatorio } from '../datos/recordatorios.js';

/** @typedef {import('../calculo/recordatorios.js').Ficha} Ficha */
/** @typedef {import('../calculo/recordatorios.js').Recordatorio} Recordatorio */

const COLUMNA = { persona: 'persona_id', campana: 'campana_id', propuesta: 'propuesta_id' };
/** "Ahora" (una función: los E2E mueven el reloj). */
const ahora = () => new Date();

/** La ficha que está abierta (la pone main.js: la del creador, la campaña a la vista o la propuesta abierta). */
let fichaActual = /** @type {() => Ficha | null} */ (() => null);

export const CAMPANITA = `<svg class="rec-ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;

/* ---------- lo que hay en memoria ---------- */
const lista = () => /** @type {Recordatorio[]} */ (T.recordatorios || []);
/** @param {number | string} id */
const porId = id => lista().find(r => String(r.id) === String(id)) || null;
const avisarCambio = () => document.dispatchEvent(new CustomEvent('radar:recordatorios'));
/** @param {Recordatorio} fila */
const ponerEnMemoria = fila => {
  const x = porId(fila.id);
  if (x) Object.assign(x, fila); else lista().push({ ...fila });
};
/** @param {number | string} id */
const sacarDeMemoria = id => {
  const l = lista(), i = l.findIndex(r => String(r.id) === String(id));
  if (i >= 0) l.splice(i, 1);
};

/**
 * Cómo se nombra una ficha: "@usuario", el nombre de la campaña o "la propuesta «X»".
 * @param {{tipo: string, id: string | number}} f
 */
export const nombreFicha = f => {
  if (f.tipo === 'persona') { const p = PID.get(String(f.id)); return p?.u ? `@${String(p.u).replace(/^@+/, '')}` : 'un creador'; }
  if (f.tipo === 'campana') return todasCampanas().find(c => String(c.id) === String(f.id))?.nombre || 'una campaña';
  const x = (T.propuestas || []).find(y => String(y.id) === String(f.id));
  return x?.nombre ? `la propuesta «${x.nombre}»` : 'una propuesta';
};
/** Los ids de un creador fundido (para juntar sus recordatorios). @param {Ficha} f */
const conIds = f => {
  if (f.tipo !== 'persona') return f;
  const p = PID.get(String(f.id));
  return { ...f, ids: Array.isArray(p?.ids) ? p.ids : null };
};

/** Mis recordatorios sin hacer, con el nombre de su ficha (`sobre`), para Mi día. */
export const recordatoriosParaMiDia = () => lista().map(r => ({ ...r, sobre: nombreFicha(fichaDe(r)) }));

/* ---------- en la ficha ---------- */
/**
 * El botón "Recordarme" de una ficha (solo en B).
 * @param {Ficha} f @param {string} [clase]
 */
export const botonRecordar = (f, clase = 'pbtn sec') => !esB() ? '' : `<button type="button" class="${clase} rec-boton"
  data-accion="rec-abrir" data-rec-tipo="${esc(f.tipo)}" data-rec-id="${esc(f.id)}" aria-haspopup="dialog"
  aria-keyshortcuts="H" title="Recordarme (H)">${CAMPANITA}<span>Recordarme</span></button>`;

/** @param {Recordatorio} r */
const lineaHTML = r => {
  const est = estadoRecordatorio(r, ahora());
  const texto = String(r.texto || '').trim();
  return `<li class="rec-linea${est === 'vencido' ? ' vencido' : ''}" data-rec-linea="${esc(r.id)}">
    ${CAMPANITA}<span class="rec-txt"><b>Recordatorio:</b> ${esc(cuandoRecordatorio(r.para, ahora()))}${
      texto ? ` <span class="rec-que">· ${esc(texto)}</span>` : ''}${
      r.pospuesto ? ` <span class="rec-posp">· ${esc(pospuestoTxt(r.pospuesto))}</span>` : ''}</span>
    <span class="rec-acc"><button type="button" class="lnk" data-accion="rec-posponer" data-rec="${esc(r.id)}"
      aria-haspopup="dialog">Posponer</button><span aria-hidden="true">·</span><button type="button" class="lnk"
      data-accion="rec-hecho" data-rec="${esc(r.id)}">Hecho</button></span></li>`;
};

/**
 * Las líneas de mis recordatorios sin hacer de una ficha, en un contenedor que se repinta solo cuando cambian.
 * @param {Ficha} f
 */
export const lineasRecordatorios = f => !esB() ? '' : `<div class="rec-lineas" data-rec-lineas data-rec-tipo="${esc(f.tipo)}"
  data-rec-id="${esc(f.id)}">${lineasDe(f)}</div>`;
/** @param {Ficha} f */
const lineasDe = f => {
  const mios = recordatoriosDe(lista(), conIds(f));
  return mios.length ? `<ul aria-label="Tus recordatorios">${mios.map(lineaHTML).join('')}</ul>` : '';
};
const repintarLineas = () => {
  document.querySelectorAll('[data-rec-lineas]').forEach(el => {
    const d = /** @type {HTMLElement} */ (el).dataset;
    const f = /** @type {Ficha} */ ({ tipo: d.recTipo, id: d.recId });
    const a = document.activeElement, foco = a instanceof HTMLElement && el.contains(a)
      ? `[data-accion="${a.dataset.accion}"][data-rec="${CSS.escape(a.dataset.rec || '')}"]` : null;
    el.innerHTML = lineasDe(f);
    if (foco) /** @type {HTMLElement | null} */ (el.querySelector(foco) || document.querySelector(`[data-accion="rec-abrir"][data-rec-tipo="${f.tipo}"][data-rec-id="${CSS.escape(String(f.id))}"]`))?.focus({ preventScroll: true });
  });
};

/* ---------- el diálogo ---------- */
/** @type {HTMLDialogElement | null} */ let DLG = null;
/** Lo que está abierto: crear sobre una ficha o posponer uno. @type {{modo: 'crear', ficha: Ficha} | {modo: 'posponer', id: number | string} | null} */
let ABIERTO = null;
/** @type {HTMLElement | null} */ let ABRIDOR = null;

const dialogo = () => {
  if (DLG) return DLG;
  DLG = document.createElement('dialog');
  DLG.id = 'recDlg';
  DLG.className = 'rec-dlg';
  DLG.setAttribute('aria-labelledby', 'recDlgTit');
  document.body.append(DLG);
  DLG.addEventListener('click', e => { if (e.target === DLG) cerrarDialogo(); });   // el fondo
  DLG.addEventListener('cancel', e => { e.preventDefault(); cerrarDialogo(); });
  DLG.addEventListener('submit', e => { e.preventDefault(); void elegirAMano(); });
  DLG.addEventListener('keydown', e => {
    // Enter en "¿Qué tienes que hacer?" lleva a las opciones (no elige por ti); con "Elegir fecha y hora" abierto, guarda
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.name === 'texto'
      && DLG?.querySelector('.rec-elegir')?.hasAttribute('hidden')) {
      e.preventDefault();
      /** @type {HTMLElement | null} */ (DLG?.querySelector('[data-rec-op]'))?.focus();
    }
    const ops = [...(DLG?.querySelectorAll('[data-rec-op]') || [])];
    const i = ops.indexOf(/** @type {Element} */ (e.target));
    if (i >= 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      /** @type {HTMLElement} */ (ops[(i + (e.key === 'ArrowDown' ? 1 : -1) + ops.length) % ops.length]).focus();
    }
  });
  return DLG;
};

/** Lo pone junto al botón que lo abrió (en el celular, abajo: lo hace el CSS). */
const ubicar = () => {
  if (!DLG) return;
  const r = ABRIDOR?.isConnected ? ABRIDOR.getBoundingClientRect() : null;
  if (!r || window.innerWidth < 700) { DLG.style.top = ''; DLG.style.left = ''; DLG.classList.remove('anclado'); return; }
  const ancho = DLG.offsetWidth || 320, alto = DLG.offsetHeight || 360;
  const top = r.bottom + 6 + alto > window.innerHeight - 8 ? Math.max(8, r.top - 6 - alto) : r.bottom + 6;
  DLG.style.top = `${Math.round(top)}px`;
  DLG.style.left = `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - ancho - 8)))}px`;
  DLG.classList.add('anclado');
};

/** @param {import('../calculo/recordatorios.js').Opcion[]} ops */
const opcionesHTML = ops => `<div class="rec-ops" role="group" aria-labelledby="recCuando">
    <p class="rec-cuando" id="recCuando">¿Cuándo?</p>
    ${ops.map(o => o.clave === 'elegir'
      ? `<button type="button" class="rec-op rec-op-elegir" data-rec-op="elegir" aria-expanded="false" aria-controls="recElegir">${esc(o.texto)}</button>`
      : `<button type="button" class="rec-op" data-rec-op="${o.clave}">${esc(o.texto)}${o.para && o.clave !== 'tarde'
        ? `<span class="rec-op-cuando">${esc(o.clave === 'hora' ? cuandoRecordatorio(o.para, ahora()) : diaCorto(o.para))}</span>` : ''}</button>`).join('')}
  </div>`;

const elegirHTML = (fecha, hora, boton) => `<div class="rec-elegir" id="recElegir" hidden>
    <label><span>Fecha</span><input type="date" name="fecha" value="${esc(fecha)}" required></label>
    <label><span>Hora</span><input type="time" name="hora" value="${esc(hora)}" step="300"></label>
    <button type="submit" class="pbtn chico">${esc(boton)}</button>
    <p class="rec-err" id="recErr" role="alert" hidden></p>
  </div>`;

/**
 * Abre "Recordarme" sobre una ficha, junto al botón que lo pidió (o al de esa ficha, si se abrió con H o ⌘K).
 * @param {Ficha} ficha @param {HTMLElement | null} [desde]
 */
export const abrirRecordar = (ficha, desde = null) => {
  if (!esB() || !ficha) return;
  const d = dialogo();
  ABIERTO = { modo: 'crear', ficha };
  ABRIDOR = desde || /** @type {HTMLElement | null} */ (document.querySelector(
    `[data-accion="rec-abrir"][data-rec-tipo="${ficha.tipo}"][data-rec-id="${CSS.escape(String(ficha.id))}"]`))
    || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const manana = camposDe(opcionesRecordar(ahora()).find(o => o.clave === 'manana')?.para || ahora().toISOString());
  d.innerHTML = `<form class="rec-form" novalidate>
    <h2 id="recDlgTit">Recordarme sobre ${esc(nombreFicha(ficha))}</h2>
    <label class="rec-texto"><span>¿Qué tienes que hacer? <i>(opcional)</i></span>
      <input name="texto" maxlength="${TEXTO_MAX}" autocomplete="off" placeholder="Por ejemplo, escribirle por el brief"></label>
    ${opcionesHTML(opcionesRecordar(ahora()))}
    ${elegirHTML(manana.fecha, '09:00', 'Recordarme')}
    <p class="rec-pie">Solo lo ves tú, en Mi día y en esta ficha.</p>
  </form>`;
  if (!d.open) d.showModal();
  ubicar();
  sfx('abrir');
  /** @type {HTMLElement | null} */ (d.querySelector('input[name="texto"]'))?.focus();
};

/**
 * Abre "Posponer" de un recordatorio.
 * @param {number | string} id @param {HTMLElement | null} [desde]
 */
export const abrirPosponer = (id, desde = null) => {
  const r = porId(id);
  if (!esB() || !r) return;
  const d = dialogo();
  ABIERTO = { modo: 'posponer', id: r.id };
  ABRIDOR = desde;
  const texto = String(r.texto || '').trim();
  d.innerHTML = `<form class="rec-form" novalidate>
    <h2 id="recDlgTit">Posponer ${texto ? `«${esc(texto)}»` : `el recordatorio sobre ${esc(nombreFicha(fichaDe(r)))}`}</h2>
    <p class="rec-era">Era para ${esc(cuandoRecordatorio(r.para, ahora()))}${r.pospuesto ? ` · ${esc(pospuestoTxt(r.pospuesto))}` : ''}</p>
    ${opcionesHTML(opcionesPosponer(ahora()))}
  </form>`;
  if (!d.open) d.showModal();
  ubicar();
  sfx('click');
  /** @type {HTMLElement | null} */ (d.querySelector('[data-rec-op]'))?.focus();
};

const cerrarDialogo = (volver = true) => {
  if (!DLG?.open) return;
  DLG.close();
  ABIERTO = null;
  if (volver) volverAlAbridor();
};
const volverAlAbridor = () => {
  const a = ABRIDOR;
  if (a?.isConnected) { a.focus({ preventScroll: true }); return; }
  const d = a?.dataset;
  const sel = d?.rec ? `[data-accion="${d.accion}"][data-rec="${CSS.escape(d.rec)}"]`
    : d?.recTipo ? `[data-accion="rec-abrir"][data-rec-tipo="${d.recTipo}"][data-rec-id="${CSS.escape(d.recId || '')}"]` : null;
  /** @type {HTMLElement | null} */ (sel ? document.querySelector(sel) : null)?.focus({ preventScroll: true });
};

/* ---------- las acciones ---------- */
/** @param {Ficha} ficha @param {string} para @param {string} texto */
const crear = async (ficha, para, texto) => {
  const col = COLUMNA[ficha.tipo];
  const intento = () => crearRecordatorio({ [col]: ficha.tipo === 'propuesta' ? Number(ficha.id) : String(ficha.id), texto, para });
  const r = await guardando(intento(), 'el recordatorio', { id: `${ficha.tipo}:${ficha.id}`, reintentar: () => { void crear(ficha, para, texto); } });
  if (!r.ok) { sfx('nada'); return false; }
  const fila = /** @type {Recordatorio} */ (r.valor);
  ponerEnMemoria(fila);
  avisarCambio();
  sfx('mas');
  const sobre = nombreFicha(ficha);
  avisar(textoAviso('crear-recordatorio', cuandoRecordatorio(fila.para, ahora())), { que: queRecordatorio('crear', fila, sobre),
    deshacer: async () => {
      if (!porId(fila.id)) return { ok: false, motivo: 'Ese recordatorio ya no está.' };
      const x = await guardando(borrarRecordatorio(fila.id), 'el recordatorio', { id: fila.id });
      if (!x.ok) return false;
      sacarDeMemoria(fila.id);
      avisarCambio();
      return true;
    } });
  return true;
};

/**
 * Pospone un recordatorio (`opcion`: una clave de opcionesPosponer o `{para}`). Se ve al tiro; si la base no lo
 * acepta, vuelve a como estaba.
 * @param {number | string} id @param {string | {para: string}} opcion
 */
export const posponerUno = async (id, opcion) => {
  const rec = porId(id); if (!rec) return false;
  const cambios = posponer(rec, opcion, ahora()); if (!cambios) return false;
  const antes = { para: rec.para, pospuesto: Number(rec.pospuesto) || 0 };
  Object.assign(rec, cambios); avisarCambio();
  const r = await guardando(posponerRecordatorio(rec.id, cambios), 'el recordatorio',
    { id: rec.id, reintentar: () => { void posponerUno(id, { para: cambios.para }); } });
  if (!r.ok) { Object.assign(rec, antes); avisarCambio(); sfx('nada'); return false; }
  ponerEnMemoria(r.valor); avisarCambio();
  sfx('tick');
  const sobre = nombreFicha(fichaDe(rec));
  avisar(textoAviso('posponer-recordatorio', cuandoRecordatorio(cambios.para, ahora())), { que: queRecordatorio('posponer', rec, sobre),
    deshacer: async () => {
      const x = porId(rec.id);
      if (!x) return { ok: false, motivo: 'Ese recordatorio ya no está.' };
      if (x.para !== r.valor.para) return { ok: false, motivo: 'Lo volviste a cambiar después: queda como lo dejaste.' };
      const ahoraEs = { para: x.para, pospuesto: Number(x.pospuesto) || 0 };
      Object.assign(x, antes); avisarCambio();
      const y = await guardando(posponerRecordatorio(x.id, antes), 'el recordatorio', { id: x.id });
      if (!y.ok) { Object.assign(x, ahoraEs); avisarCambio(); return false; }
      ponerEnMemoria(y.valor); avisarCambio();
      return true;
    } });
  return true;
};

/**
 * Marca hecho un recordatorio (sale de la ficha y de Mi día al tiro; si la base no lo acepta, vuelve).
 * @param {number | string} id
 */
export const marcarHecho = async id => {
  const rec = porId(id); if (!rec || rec.hecho_en) return false;
  rec.hecho_en = new Date().toISOString(); avisarCambio();
  const r = await guardando(marcarRecordatorio(rec.id, true), 'el recordatorio', { id: rec.id, reintentar: () => { void marcarHecho(id); } });
  if (!r.ok) { rec.hecho_en = null; avisarCambio(); sfx('nada'); return false; }
  ponerEnMemoria(r.valor); avisarCambio();
  sfx('listo');
  const sobre = nombreFicha(fichaDe(rec));
  avisar(textoAviso('recordatorio-hecho'), { que: queRecordatorio('hecho', rec, sobre), deshacer: async () => {
    const x = porId(rec.id);
    if (!x) return { ok: false, motivo: 'Ese recordatorio ya no está.' };
    if (!x.hecho_en) return true;
    const era = x.hecho_en;
    x.hecho_en = null; avisarCambio();
    const y = await guardando(marcarRecordatorio(x.id, false), 'el recordatorio', { id: x.id });
    if (!y.ok) { x.hecho_en = era; avisarCambio(); return false; }
    ponerEnMemoria(y.valor); avisarCambio();
    return true;
  } });
  return true;
};

/** "Elegir fecha y hora…": guarda con los campos. */
const elegirAMano = async () => {
  if (!DLG || !ABIERTO || ABIERTO.modo !== 'crear') return;
  const f = /** @type {HTMLFormElement} */ (DLG.querySelector('form'));
  const datos = new FormData(f);
  const para = instanteDeCampos(String(datos.get('fecha') || ''), String(datos.get('hora') || ''));
  const err = /** @type {HTMLElement | null} */ (DLG.querySelector('#recErr'));
  const campo = /** @type {HTMLInputElement | null} */ (DLG.querySelector('input[name="fecha"]'));
  if (!para) {
    if (err) { err.textContent = 'Elige una fecha.'; err.hidden = false; }
    campo?.setAttribute('aria-invalid', 'true'); campo?.focus();
    return;
  }
  const { ficha } = ABIERTO;
  const texto = String(datos.get('texto') || '');
  cerrarDialogo();
  await crear(ficha, para, texto);
};

/** @param {string} clave */
const elegirOpcion = async clave => {
  if (!DLG || !ABIERTO) return;
  if (clave === 'elegir') {
    const panel = DLG.querySelector('.rec-elegir'), boton = DLG.querySelector('[data-rec-op="elegir"]');
    const abrir = !!panel?.hasAttribute('hidden');
    panel?.toggleAttribute('hidden', !abrir);
    boton?.setAttribute('aria-expanded', String(abrir));
    if (abrir) /** @type {HTMLElement | null} */ (DLG.querySelector('input[name="fecha"]'))?.focus();
    ubicar();
    return;
  }
  if (ABIERTO.modo === 'posponer') {
    const id = ABIERTO.id;
    cerrarDialogo();
    await posponerUno(id, clave);
    return;
  }
  const op = opcionesRecordar(ahora()).find(o => o.clave === clave);
  if (!op?.para) return;
  const { ficha } = ABIERTO;
  const texto = String(/** @type {HTMLInputElement | null} */ (DLG.querySelector('input[name="texto"]'))?.value || '');
  cerrarDialogo();
  await crear(ficha, op.para, texto);
};

/**
 * Se llama una vez, al arrancar (main.js). `actual`: la ficha que está abierta (para la tecla H y ⌘K).
 * @param {{fichaActual: () => Ficha | null}} o
 */
export const montarRecordatorios = ({ fichaActual: actual }) => {
  fichaActual = actual;
  acciones({
    'rec-abrir': el => abrirRecordar(/** @type {Ficha} */ ({ tipo: el.dataset.recTipo, id: el.dataset.recId || '' }), el),
    'rec-posponer': el => abrirPosponer(el.dataset.rec || '', el),
    'rec-hecho': el => { void marcarHecho(el.dataset.rec || ''); },
  });
  // los botones del diálogo (está en el body: el listener de acciones también lo vería, pero así no compite)
  document.addEventListener('click', e => {
    const b = e.target instanceof Element ? e.target.closest('#recDlg [data-rec-op]') : null;
    if (b) { e.preventDefault(); void elegirOpcion(/** @type {HTMLElement} */ (b).dataset.recOp || ''); }
  });
  document.addEventListener('keydown', e => {
    if (!esB()) return;
    const t = e.target;
    const enCampo = t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"]');
    if (!esTeclaRecordar(e, { enCampo, conDialogo: !!document.querySelector('dialog[open]') })) return;
    const f = fichaActual();
    if (!f) return;
    e.preventDefault();
    abrirRecordar(f);
  });
  document.addEventListener('radar:recordatorios', repintarLineas);
  // al volver a la pestaña (puede ser otro día) y con la carga nueva: "mañana" pudo pasar a "hoy"
  ['radar:datos', 'radar:diseno'].forEach(ev => document.addEventListener(ev, repintarLineas));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') repintarLineas(); });
  window.addEventListener('resize', () => { if (DLG?.open) ubicar(); });
  document.addEventListener('radar:diseno', () => { if (!esB()) cerrarDialogo(false); });
};

/** La ficha abierta, para ⌘K ("Recordarme sobre…"). */
export const fichaParaRecordar = () => (esB() ? fichaActual() : null);
