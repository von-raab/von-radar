// S92 · Avisos: la bandeja. Lo que te toca, dentro del Radar y sin correo, push ni sonido (U7): el cliente
// respondió o confirmó una lista, un creador respondió el formulario, te asignaron algo o te mencionaron en una nota.
// - La campana #bAvisos de la barra, junto a "Buscar…" y Deshacer: el número de sin leer ("9+"; el lector oye el número
//   entero). Abre el panel #bandeja (un <dialog> modal como la ayuda: atrapa el foco, Esc cierra y el foco vuelve).
//   También G luego B (registro de S90) y la línea "N avisos sin leer →" de Mi día.
// - El panel: "Sin leer" y "Leídos", agrupados por día. Un aviso abre su destino (la nota, la fila del creador, el paso)
//   y queda leído; "Marcar todo como leído" y "Archivar" avisan con Deshacer (una entrada cada uno).
// - En vivo (datos/vivo.js, el mismo canal): el número sube y, solo para menciones y pasos asignados, un aviso breve con
//   "Ver" (las asignaciones de campaña, propuesta y creadores ya tienen el suyo, de S81 y S84).
// Los sin leer viven en T.avisos (los trae la carga; no van a la copia local). Los leídos los pide el panel al abrirse.
// Lo puro está en calculo/bandeja.js; la base, en datos/avisos.js. Viene al entrar: la campana está en la barra.
import { esc } from '../ui/formato.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { conAtajo, registrarAtajos } from '../ui/atajos.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { focoAlCerrar } from '../ui/dom.js';
import { T, PID, YO, todasCampanas } from '../app/estado.js';
import { textoAviso as fraseAccion } from '../calculo/avisos.js';
import { textoAviso, destinoDe, porDia, contarNoLeidos, cuentaCampana, rotuloCampana, normalizarAviso, aplicarAviso,
  conAvisoBreve, separarBandeja, queMarcar } from '../calculo/bandeja.js';
import { leerAvisos, marcarLeidos, marcarSinLeer, marcarTodoLeido, archivarAviso, desarchivarAviso, LIMITE_AVISOS } from '../datos/avisos.js';
import { escucharAvisos } from '../datos/vivo.js';
import { leerTablas } from '../datos/cargar.js';
import { anotarFilas, quitarFilas } from '../datos/memoria.js';
import { leerEquipo, equipoYaLeido } from '../datos/responsables.js';
import { pasosLeidos } from './alertas.js';

/** @typedef {import('../calculo/bandeja.js').Aviso} Aviso */
/** @typedef {import('../calculo/bandeja.js').Destino} Destino */

const AVISO_MS = 8000;
const VACIO = 'Sin avisos. Te avisamos cuando el cliente o un creador respondan, cuando te asignen algo o te mencionen.';

/** Cómo abrir una ficha (lo pone main.js). */
let ir = /** @type {(f: {tipo: string, id: string}) => unknown} */ (() => {});
/** Los leídos que trajo el panel (los sin leer están en T.avisos). @type {Aviso[]} */
let leidos = [];
let estadoLeidos = /** @type {'nada' | 'leyendo' | 'ok' | 'error'} */ ('nada');
let hayMas = false;
/** Los ids que llegaron con el panel abierto (se marcan "nuevo" un momento). */
const NUEVOS = new Set();
/** Los textos de los avisos breves (lo usan los E2E). */
const HISTORIAL = [];

/* ---------- lo que hay en memoria ---------- */
const sinLeer = () => /** @type {Aviso[]} */ (T.avisos || []);
/** @param {Aviso[]} l */
const ponerSinLeer = l => { T.avisos.splice(0, T.avisos.length, ...l); };
const todos = () => [...sinLeer(), ...leidos.filter(a => !sinLeer().some(x => Number(x.id) === Number(a.id)))];
/** @param {number | string} id */
const buscarAviso = id => todos().find(a => Number(a.id) === Number(id)) || null;

/**
 * Deja un aviso donde va según como quedó: sin leer en T.avisos (y en las filas de la carga), leído en `leidos`,
 * archivado o borrado en ninguna.
 * @param {Aviso | null} fila @param {number} id
 */
const ubicar = (fila, id) => {
  const unread = !!fila && !fila.leido_en && !fila.archivado_en;
  const leido = !!fila && !!fila.leido_en && !fila.archivado_en;
  ponerSinLeer(aplicarAviso(sinLeer(), unread ? { tipo: 'UPDATE', fila, id } : { tipo: 'DELETE', fila: null, id }));
  leidos = aplicarAviso(leidos, leido ? { tipo: 'UPDATE', fila, id } : { tipo: 'DELETE', fila: null, id });
  // las filas de la carga son los sin leer: un rearmado (un cambio en vivo de otra tabla) los vuelve a leer de ahí
  if (unread && fila) anotarFilas('avisos', [fila]); else quitarFilas('avisos', [id]);
};

/* ---------- los nombres ---------- */
const nombres = () => {
  const equipo = equipoYaLeido() || [];
  return {
    nombres: uid => equipo.find(m => m.user_id === uid)?.nombre || (uid && uid === YO.id ? YO.nombre : null),
    campanas: id => todasCampanas().find(c => String(c.id) === String(id))?.nombre || null,
    propuestas: id => {
      const x = (T.propuestas || []).find(y => String(y.id) === String(id));
      return x ? x.nombre || x.brief?.cli || null : null;
    },
    creadores: id => { const p = PID.get(id); return p?.u ? '@' + String(p.u).replace(/^@+/, '') : p?.nom || null; },
    pasos: id => (pasosLeidos() || []).find(x => String(x.id) === String(id))?.paso || null,
  };
};
/** @param {Aviso} a */
const frase = a => textoAviso(a, nombres());

/* ---------- la campana y Mi día ---------- */
const campana = () => document.getElementById('bAvisos');
export const pintarCampana = () => {
  const b = campana(), k = contarNoLeidos(sinLeer());
  if (b) {
    const n = /** @type {HTMLElement | null} */ (b.querySelector('.bav-n'));
    if (n) {
      const antes = n.textContent;
      n.textContent = cuentaCampana(k);
      n.hidden = !k;
      // sube: un pulso corto (sin sonido); con movimiento reducido, nada
      if (k && antes !== n.textContent && antes !== '') { n.classList.remove('sube'); void n.offsetWidth; n.classList.add('sube'); }
    }
    b.setAttribute('aria-label', rotuloCampana(k));
    b.dataset.sinLeer = String(k);
  }
  const md = document.getElementById('mdAvisos');
  if (md) {
    md.hidden = !k;
    md.innerHTML = k ? `<button type="button" class="md-avisos-btn" data-accion="bandeja-abrir">${esc(
      k === 1 ? '1 aviso sin leer' : `${k.toLocaleString('es-CL')} avisos sin leer`)} <span aria-hidden="true">→</span></button>` : '';
  }
};

/* ---------- el panel ---------- */
const dialogo = () => /** @type {HTMLDialogElement | null} */ (document.getElementById('bandeja'));
const abierto = () => !!dialogo()?.open;

const hoyLocal = () => new Date();
/** La hora ("10:42") de hoy o ayer; si no, el día ("18 nov."). @param {string} iso @param {string} grupo */
const cuando = (iso, grupo) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return grupo === 'Hoy' || grupo === 'Ayer'
    ? d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
};
const ICONO = {
  mencion: '<path d="M16 12a4 4 0 1 1-1.2-2.9M16 8v5a2.5 2.5 0 0 0 5 0v-1a9 9 0 1 0-3.5 7.1"/>',
  asignacion: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
  cliente: '<path d="M4 5h16v11H8l-4 4z"/>',
  creador: '<path d="M4 4h16v16H4z"/><path d="m8 12 3 3 5-6"/>',
};
/** @param {Aviso} a */
const icono = a => ICONO[a.tipo === 'mencion' ? 'mencion' : a.tipo === 'asignacion' ? 'asignacion'
  : a.tipo === 'creador_respondio' ? 'creador' : 'cliente'];

/** @param {Aviso} a @param {string} grupo */
const itemHTML = (a, grupo) => {
  const texto = frase(a), sin = !a.leido_en;
  return `<li class="bd-it${sin ? ' sin-leer' : ''}${NUEVOS.has(Number(a.id)) ? ' nuevo' : ''}" data-aviso="${esc(String(a.id))}">
    <button type="button" class="bd-ir" data-accion="bandeja-ir" data-aviso="${esc(String(a.id))}">
      <svg class="bd-ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icono(a)}</svg>
      <span class="bd-txt">${sin ? '<span class="bd-sr">Sin leer: </span>' : ''}${esc(texto)}</span>
      <time class="bd-cuando" datetime="${esc(a.creado)}">${esc(cuando(a.creado, grupo))}</time>
    </button>
    <button type="button" class="bd-arch" data-accion="bandeja-archivar" data-aviso="${esc(String(a.id))}"
      aria-label="${esc(`Archivar: ${texto}`)}" title="Archivar"><svg width="15" height="15" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path
      d="M3 5h18v4H3zM5 9v10h14V9M10 13h4"/></svg></button>
  </li>`;
};
/** @param {string} id @param {string} titulo @param {Aviso[]} lista */
const seccionHTML = (id, titulo, lista) => {
  const grupos = porDia(lista, hoyLocal());
  return `<section class="bd-sec" aria-labelledby="${id}">
    <h3 class="bd-sec-tit" id="${id}">${esc(titulo)}${lista.length ? ` <span class="bd-n">${lista.length.toLocaleString('es-CL')}</span>` : ''}</h3>
    ${grupos.map((g, i) => `<h4 class="bd-dia" id="${id}-${i}">${esc(g.titulo)}</h4>
      <ul class="bd-lista" aria-labelledby="${id}-${i}">${g.avisos.map(a => itemHTML(a, g.titulo)).join('')}</ul>`).join('')}
  </section>`;
};

const pintarPanel = () => {
  const dlg = dialogo();
  if (!dlg) return;
  const cuerpo = dlg.querySelector('#bandejaCuerpo');
  const { sinLeer: sl, leidos: ld } = separarBandeja(todos());
  const todo = /** @type {HTMLButtonElement | null} */ (dlg.querySelector('[data-accion="bandeja-todo"]'));
  if (todo) { todo.disabled = !sl.length; todo.hidden = !sl.length && !ld.length; }
  if (!cuerpo) return;
  // conserva el foco en el mismo aviso (o el botón equivalente) al repintar
  const a = /** @type {HTMLElement | null} */ (document.activeElement);
  const foco = a && cuerpo.contains(a) ? { accion: a.dataset.accion, aviso: a.dataset.aviso } : null;
  const leyendo = estadoLeidos === 'leyendo' && !ld.length;
  if (!sl.length && !ld.length) {
    cuerpo.innerHTML = leyendo ? '<p class="bd-estado" role="status">Leyendo tus avisos…</p>'
      : estadoLeidos === 'error' ? '<p class="bd-estado">No se pudieron leer tus avisos leídos. <button type="button" class="pbtn sec chico" data-accion="bandeja-reintentar">Reintentar</button></p>'
        : `<p class="bd-vacio">${esc(VACIO)}</p>`;
  } else {
    cuerpo.innerHTML = `${sl.length ? seccionHTML('bdSinLeer', 'Sin leer', sl) : '<p class="bd-al-dia">Estás al día: nada sin leer.</p>'}
      ${ld.length ? seccionHTML('bdLeidos', 'Leídos', ld) : leyendo ? '<p class="bd-estado" role="status">Leyendo los leídos…</p>' : ''}
      ${estadoLeidos === 'error' ? '<p class="bd-estado">No se pudieron leer los leídos. <button type="button" class="pbtn sec chico" data-accion="bandeja-reintentar">Reintentar</button></p>' : ''}
      ${hayMas ? '<button type="button" class="pbtn sec chico bd-mas" data-accion="bandeja-mas">Ver más antiguos</button>' : ''}`;
  }
  if (foco) {
    const el = /** @type {HTMLElement | null} */ (cuerpo.querySelector(foco.aviso
      ? `[data-accion="${foco.accion}"][data-aviso="${foco.aviso}"]` : `[data-accion="${foco.accion}"]`));
    (el || /** @type {HTMLElement | null} */ (dlg.querySelector('#bandejaTit')))?.focus();
  }
};

/** Pide los leídos (y los sin leer más nuevos, por si la carga es vieja). Con `mas`, los de antes del último. */
const leerPanel = async (mas = false) => {
  estadoLeidos = 'leyendo';
  pintarPanel();
  try {
    const antes = mas ? [...leidos].sort((x, y) => String(x.creado).localeCompare(String(y.creado)))[0]?.creado : null;
    const filas = await leerAvisos({ antes: antes || null, limite: LIMITE_AVISOS });
    hayMas = filas.length >= LIMITE_AVISOS;
    filas.forEach(f => ubicar(f, Number(f.id)));
    estadoLeidos = 'ok';
  } catch {
    estadoLeidos = 'error';
  }
  pintarCampana();
  if (abierto()) pintarPanel();
};

/** @type {Element | null} */ let volver = null;
/** Si al cerrar el foco vuelve (no, cuando se va a un destino). */ let devolverFoco = true;
/** Ubica el panel junto a la campana (en el celular, de lado a lado). */
const ubicarPanel = () => {
  const dlg = dialogo(), b = campana();
  if (!dlg || !b) return;
  if (window.innerWidth < 700) { dlg.style.left = ''; dlg.style.top = ''; return; }
  const r = b.getBoundingClientRect();
  const ancho = Math.min(440, window.innerWidth - 32);
  const left = Math.max(16, Math.min(r.left, window.innerWidth - ancho - 16));
  dlg.style.left = `${Math.round(left)}px`;
  dlg.style.top = `${Math.round(Math.min(r.bottom + 8, window.innerHeight - 240))}px`;
};
/** Abre la bandeja. */
export const abrirBandeja = () => {
  const dlg = dialogo();
  if (!dlg || dlg.open) return;
  volver = document.activeElement;
  devolverFoco = true;
  NUEVOS.clear();
  ubicarPanel();
  pintarPanel();
  dlg.showModal();
  campana()?.setAttribute('aria-expanded', 'true');
  /** @type {HTMLElement | null} */ (dlg.querySelector('#bandejaTit'))?.focus();
  void leerPanel();
};
/** @param {boolean} [devolver] si el foco vuelve adonde estaba (no, cuando se va a un destino) */
const cerrar = (devolver = true) => {
  const dlg = dialogo();
  if (!dlg?.open) return;
  devolverFoco = devolver;
  dlg.close();
};

/* ---------- marcar ---------- */
/** Marca leídos, al tiro; si la base no lo acepta, vuelve atrás. Abrir un aviso lo deja leído sin aviso breve (es
 * navegar, como en el correo): sí avisan "Marcar todo como leído" y "Archivar". @param {Aviso[]} lista */
const leer = async lista => {
  if (!lista.length) return true;
  const ahora = new Date().toISOString();
  lista.forEach(a => ubicar({ ...a, leido_en: ahora }, Number(a.id)));
  pintarCampana(); if (abierto()) pintarPanel();
  const r = await guardando(marcarLeidos(lista.map(a => a.id)), 'los avisos', { id: 'avisos' });
  if (!r.ok) { lista.forEach(a => ubicar(a, Number(a.id))); pintarCampana(); if (abierto()) pintarPanel(); return false; }
  /** @type {Aviso[]} */ (r.valor).forEach(f => ubicar(f, Number(f.id)));
  pintarCampana(); if (abierto()) pintarPanel();
  return true;
};

const marcarTodo = async () => {
  const antes = [...sinLeer()];
  if (!antes.length) return;
  const ahora = new Date().toISOString();
  antes.forEach(a => ubicar({ ...a, leido_en: ahora }, Number(a.id)));
  pintarCampana(); pintarPanel();
  const r = await guardando(marcarTodoLeido(), 'los avisos', { id: 'avisos', reintentar: () => { void marcarTodo(); } });
  if (!r.ok) { antes.forEach(a => ubicar(a, Number(a.id))); pintarCampana(); if (abierto()) pintarPanel(); sfx('nada'); return; }
  const cambiaron = /** @type {Aviso[]} */ (r.valor);
  cambiaron.forEach(f => ubicar(f, Number(f.id)));
  pintarCampana(); if (abierto()) pintarPanel();
  sfx('tick');
  const k = cambiaron.length || antes.length;
  avisar(fraseAccion('leer-avisos'), { que: queMarcar('leer', k), deshacer: async () => {
    const ids = (cambiaron.length ? cambiaron : antes).map(a => a.id);
    const y = await guardando(marcarSinLeer(ids), 'los avisos', { id: 'avisos' });
    if (!y.ok) return false;
    /** @type {Aviso[]} */ (y.valor).forEach(f => ubicar(f, Number(f.id)));
    pintarCampana(); if (abierto()) pintarPanel();
    return true;
  } });
};

/** @param {number | string} id */
const archivar = async id => {
  const a = buscarAviso(id);
  if (!a) return;
  const n = Number(a.id);
  // el foco pasa al aviso siguiente (o al anterior, o al título) antes de que este salga
  const dlg = dialogo();
  const items = [...(dlg?.querySelectorAll('.bd-it') || [])];
  const i = items.findIndex(li => /** @type {HTMLElement} */ (li).dataset.aviso === String(n));
  const vecino = /** @type {HTMLElement | undefined} */ (items[i + 1] || items[i - 1]);
  ubicar({ ...a, archivado_en: new Date().toISOString(), leido_en: a.leido_en || new Date().toISOString() }, n);
  pintarCampana(); pintarPanel();
  const destino = vecino ? dlg?.querySelector(`.bd-it[data-aviso="${vecino.dataset.aviso}"] .bd-ir`) : dlg?.querySelector('#bandejaTit');
  /** @type {HTMLElement | null | undefined} */ (destino)?.focus();
  const r = await guardando(archivarAviso(n), 'el aviso', { id: `aviso:${n}`, reintentar: () => { void archivar(n); } });
  if (!r.ok) { ubicar(a, n); pintarCampana(); if (abierto()) pintarPanel(); sfx('nada'); return; }
  sfx('tick');
  const que = frase(a);
  avisar(fraseAccion('archivar-aviso'), { que: `aviso archivado: ${que}`, deshacer: async () => {
    const y = await guardando(desarchivarAviso(n), 'el aviso', { id: `aviso:${n}` });
    if (!y.ok) return false;
    let f = /** @type {Aviso} */ (y.valor);
    if (!a.leido_en) {
      const z = await guardando(marcarSinLeer([n]), 'el aviso', { id: `aviso:${n}` });
      if (z.ok) f = /** @type {Aviso[]} */ (z.valor)[0] || f;
    }
    ubicar(f, n);
    pintarCampana(); if (abierto()) pintarPanel();
    return true;
  } });
};

/* ---------- ir al destino ---------- */
/** Dónde está, dentro de la vista, lo que nombra el ancla. @param {Destino} d */
const anclaEn = d => {
  if (!d.ancla) return null;
  const [k, v] = d.ancla.split(':');
  const val = CSS.escape(v || '');
  if (k === 'nota') return document.querySelector(`[data-nota="${val}"]`);
  if (k === 'creador') return document.querySelector(`#vCampana tr[data-pid="${val}"]`);
  if (k === 'paso') return document.querySelector(`[data-paso-cv="${val}"]`)?.closest('label, li') || null;
  if (k === 'plan') return document.querySelector('#cvPlan');   // S97: lo que revisó el cliente
  return null;
};
/** Busca el ancla un momento (la ficha y su Historial cargan aparte), la muestra y la resalta. @param {Destino} d */
const resaltar = d => {
  if (d.tipo === 'persona' && d.ancla?.startsWith('nota:')) {
    const sec = /** @type {HTMLDetailsElement | null} */ (document.getElementById('fhistsec'));
    if (sec) sec.open = true;
  }
  let vueltas = 0;
  const buscarla = () => {
    const el = /** @type {HTMLElement | null} */ (anclaEn(d));
    if (!el) { if (++vueltas < 20) setTimeout(buscarla, 150); return; }
    el.scrollIntoView({ block: 'center' });
    el.classList.remove('bd-destacado'); void el.offsetWidth; el.classList.add('bd-destacado');
    setTimeout(() => el.classList.remove('bd-destacado'), 2400);
  };
  buscarla();
};
/** Abre el destino de un aviso y lo deja leído. @param {number | string} id */
export const irAviso = async id => {
  const a = buscarAviso(id);
  if (!a) return;
  cerrar(false);
  sfx('nav');
  if (!a.leido_en) void leer([a]);
  const d = destinoDe(a);
  await ir({ tipo: d.tipo, id: d.id });
  if (d.ancla) resaltar(d);
};

/* ---------- en vivo ---------- */
/** @param {any} payload */
const alAviso = payload => {
  const c = normalizarAviso(payload);
  if (!c) return;
  if (c.fila && YO.id && c.fila.para && c.fila.para !== YO.id) return;
  const nuevo = c.tipo === 'INSERT' && !!c.fila && !buscarAviso(c.id);
  if (c.tipo === 'DELETE' && !buscarAviso(c.id)) return;   // de otra persona (un DELETE no pasa por la RLS)
  ubicar(c.fila, c.id);
  if (nuevo && abierto()) NUEVOS.add(c.id);
  // alguien que no estaba en la lista del equipo (recién llegado): se vuelve a pedir para su nombre
  pintarCampana();
  if (abierto()) pintarPanel();
  if (nuevo && c.fila && !c.fila.leido_en && conAvisoBreve(c.fila) && !abierto()) {
    const texto = frase(c.fila);
    HISTORIAL.push(texto);
    if (HISTORIAL.length > 50) HISTORIAL.shift();
    avisar(texto, { clave: `aviso:${c.id}`, duracion: AVISO_MS, accion: { texto: 'Ver', hacer: () => { void irAviso(c.id); } } });
  }
};
// Al quedar suscrito (la primera vez y tras un corte): lo que llegó mientras tanto se relee entero.
const alVolver = async () => {
  try {
    const r = await leerTablas(['avisos']);
    const frescos = /** @type {Aviso[]} */ (r.avisos || []);
    const fuera = sinLeer().filter(a => !frescos.some(f => Number(f.id) === Number(a.id)));
    fuera.forEach(a => quitarFilas('avisos', [a.id]));
    ponerSinLeer([]);
    frescos.forEach(f => ubicar(f, Number(f.id)));
    pintarCampana(); if (abierto()) pintarPanel();
  } catch { /* sin red todavía: lo trae la próxima vuelta o la próxima carga */ }
};

/** Los últimos avisos breves de la bandeja (lo usan los E2E). */
export const avisosDeBandeja = () => [...HISTORIAL];

/**
 * Se llama una vez desde main.js.
 * @param {{ir: (f: {tipo: string, id: string}) => unknown}} o cómo abrir una ficha
 */
export const montarBandeja = o => {
  ir = o.ir;
  const dlg = dialogo(), b = campana();
  acciones({
    'bandeja-abrir': () => { if (abierto()) cerrar(); else abrirBandeja(); },
    'bandeja-cerrar': () => cerrar(),
    'bandeja-ir': el => { void irAviso(el.dataset.aviso || ''); },
    'bandeja-archivar': el => { void archivar(el.dataset.aviso || ''); },
    'bandeja-todo': () => { void marcarTodo(); },
    'bandeja-mas': () => { void leerPanel(true); },
    'bandeja-reintentar': () => { void leerPanel(); },
  });
  conAtajo(b, 'ir-bandeja', 'Avisos');
  registrarAtajos({ 'ir-bandeja': () => { abrirBandeja(); } });
  dlg?.addEventListener('close', () => {
    campana()?.setAttribute('aria-expanded', 'false');
    // a quien la abrió; abierta con G luego B desde la página (el foco en el body), a la campana (S92: Esc devuelve
    // el foco a la campana)
    if (devolverFoco) /** @type {HTMLElement | null | undefined} */ (focoAlCerrar(volver, campana()))?.focus();
    volver = null;
  });
  // el contenido va en una caja interna: un clic con el dialog de destino es el velo
  dlg?.addEventListener('click', e => { if (e.target === dlg) cerrar(); });
  escucharAvisos({ alAviso, alVolver: () => { void alVolver(); } });
  // los nombres del equipo (quién te asignó o mencionó): una vez por sesión
  const pedirNombres = () => { if (YO.id) leerEquipo().then(() => { pintarCampana(); if (abierto()) pintarPanel(); }, () => {}); };
  document.addEventListener('radar:datos', () => {
    pintarCampana();
    if (abierto()) pintarPanel();
  });
  window.addEventListener('resize', () => { if (abierto()) ubicarPanel(); });
  pedirNombres();
  pintarCampana();
};
