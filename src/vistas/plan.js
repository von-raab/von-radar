// "Piezas comprometidas" de una campaña (S87): la sección de la vista de la campaña (vistas/campana.js)
// donde cada pieza que un creador se comprometió a publicar tiene su fecha.
//   * Sin piezas todavía: "Armar las piezas comprometidas" muestra lo que se va a crear desde la invitación (S37:
//     piezas_por_formato, con las fechas repartidas en el período; calculo/plan.js) y "Crear N piezas" las crea en un
//     solo guardado, con un solo Deshacer.
//   * Por creador, cada pieza con su formato, su red, su fecha (un campo de fecha en la misma fila), su estado en
//     palabras (Pendiente, Vence hoy, Vencida hace 3 días, Publicada con su link) y "Quitar". "Agregar pieza" por
//     creador.
//   * La pieza queda Publicada sola cuando se registra su publicación (la base la vincula: migración piezas_plan);
//     publicaciones.js avisa al registrar o borrar una y esta sección relee las de la campaña (releerPlan).
// Cada cambio se ve al tiro, se guarda con el indicador (ui/guardado.js) y trae Deshacer; si la base no lo acepta,
// vuelve a como estaba. Las filas viven en T.plan (estado.js); datos/plan.js las deja también en las filas crudas.
import { esc, fechaTxt, urlSegura } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { RED, logo } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { hoyISO } from '../ui/fechas.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { textoAviso } from '../calculo/avisos.js';
import { FORMATOS, PLATAFORMAS } from '../calculo/brief.js';
import { estadoDe } from '../calculo/seguimiento.js';
import { planDesdeInvitacion, planDeCampana, planDeCreador, estadoPlan, textoEstadoPlan, cuentasDelPlan, redDeFormato,
  queArmarPlan, queFechaPlan, queQuitarPieza, queAgregarPieza, moverFechasPlan, queMoverFechas, deshacerCreadas,
} from '../calculo/plan.js';
import { crearSeleccion } from '../calculo/seleccion.js';
import { T } from '../app/estado.js';
import { filasActuales } from '../datos/memoria.js';
import { leerPlan, crearPlan, editarPlan, borrarPlan, restaurarPlan, quitarCreadas } from '../datos/plan.js';
import { piezasDeCampana } from './publicaciones.js';
import { textoPublicadaPlan, esDeHistoriaCapturada } from '../calculo/historias-capturadas.js';
import { requiereAprobacion, sinAprobar, textoEstado } from '../calculo/aprobacion.js';
import { montarPieza } from './pieza.js';
import { montarEnlacePublico } from '../ui/enlace-publico.js';

/**
 * Lo que la vista de la campaña le pasa a esta sección.
 * @type {{campana: () => any, creadores: () => {p: any, h: any}[], repintarCifras: () => void}}
 */
let PLAN_CTX;
let ARMAR = null;      // el id de la campaña con la vista previa de "Armar" abierta
let AGREGAR = null;    // el id del creador con "Agregar pieza" abierto
let CREANDO = false;   // "Crear N piezas" se está guardando
// Las piezas elegidas para "Mover fechas…" (la selección de S83: clic, Shift + clic para el rango, Esc para quitarla).
// Casillas propias (`data-plan-sel`) para no cruzarse con otra selección de la vista de la campaña.
const SELP = crearSeleccion({
  // en el orden en que se ven (por creador y, dentro, por fecha): el rango de Shift + clic es el que se ve
  ids: () => { const c = PLAN_CTX?.campana(); return c ? idsEnOrden(c) : []; },
  alCambiar: () => pintarSeleccion(),
});
let MOVIENDO = false;
// S97: "Compartir revisión con el cliente" (el id de la campaña con el panel abierto) y el panel ya montado, que se
// guarda entre repintadas para no perder el link recién creado ni volver a pedir la lista de enlaces.
let REVISION = null;
/** @type {{cid: string, el: HTMLElement} | null} */
let PANEL_REV = null;

/* ---------- las filas en memoria (T.plan) ---------- */
/** @param {any[]} filas */
const ponerEnPlan = filas => filas.forEach(f => {
  const x = T.plan.find(y => y.id === f.id);
  if (x) Object.assign(x, f); else T.plan.push({ ...f });
});
/** @param {number[]} ids */
const sacarDelPlan = ids => {
  const fuera = new Set(ids);
  const quedan = T.plan.filter(f => !fuera.has(f.id));
  T.plan.splice(0, T.plan.length, ...quedan);
};

/* ---------- pintar ---------- */
const arrobaPlan = p => '@' + String(p?.u ?? '').replace(/^@+/, '');
const aLaVista = cid => PLAN_CTX?.campana()?.id === cid && !!$('cvPlan');
// Quien no aceptó no compromete nada; si igual tiene piezas (las tenía antes de decir que no), se ve para quitarlas.
const creadoresDelPlan = c => PLAN_CTX.creadores().filter(({ p, h }) => estadoDe(h) !== 'rechazo' || planDeCreador(T.plan, p, c.id).length);
const idsEnOrden = c => creadoresDelPlan(c).flatMap(({ p }) => planDeCreador(T.plan, p, c.id)).map(f => String(f.id));
const piezaPorId = id => piezasDeCampana(PLAN_CTX.campana()?.id).find(x => x.id === id)
  || (filasActuales()?.piezas || []).find(x => x.id === id) || null;
const linkDe = id => piezaPorId(id)?.link || null;
const redTxt = red => (red && RED[red] ? `<span class="cv-red">${logo(red)}${esc(RED[red])}</span>` : '<span class="pl-sinred">Sin red</span>');

const piezaHTML = (f, p, hoy) => {
  const e = estadoPlan(f, hoy);
  const quien = arrobaPlan(p);
  const link = e === 'publicada' ? linkDe(f.pieza_id) : null;
  // S100: la cumplió una historia que guardó la captura automática → "Publicada · capturada automáticamente"
  const pz = e === 'publicada' ? piezaPorId(f.pieza_id) : null;
  const pub = textoPublicadaPlan(pz);
  const cls = `pl-estado publicada${esDeHistoriaCapturada(pz) ? ' auto' : ''}`;
  const estado = e === 'publicada'
    ? link ? `<a class="${cls}" href="${esc(urlSegura(link))}" target="_blank" rel="noopener noreferrer"
        aria-label="${esc(pub)}: abrir la publicación del ${esc(f.formato)} de ${esc(quien)}">${esc(pub)}</a>`
      : `<span class="${cls}">${esc(pub)}</span>`
    : `<span class="pl-estado ${e}">${esc(textoEstadoPlan(f, hoy))}</span>`;
  // S96: en una campaña que pide aprobación, el estado de aprobación abre el panel de la pieza (vistas/pieza.js); una
  // publicada sin aprobación lo dice siempre (texto y color)
  const aprob = sinAprobar(f) || (requiereAprobacion(PLAN_CTX?.campana()) && e !== 'publicada')
    ? (requiereAprobacion(PLAN_CTX?.campana())
      ? `<button type="button" class="pl-aprob ${sinAprobar(f) ? 'sin_aprobar' : esc(f.estado || 'pendiente')}" data-accion="pieza-abrir" data-id="${f.id}"
        aria-haspopup="dialog" aria-label="Aprobación del ${esc(f.formato)} de ${esc(quien)}: ${esc(textoEstado(f))}. Abrir el panel">${
        esc(textoEstado(f))}</button>`
      : `<span class="pl-aprob sin_aprobar">${esc(textoEstado(f))}</span>`)
    : '';
  const on = SELP.tiene(String(f.id));
  return `<li class="pl-pieza ${e}${on ? ' elegida' : ''}" data-plan="${f.id}">
    <label class="pl-selbox"><input type="checkbox" class="pl-sel" data-plan-sel="${f.id}" aria-label="Elegir el ${esc(f.formato)} de ${esc(quien)}"${on ? ' checked' : ''}></label>
    <span class="pl-formato">${esc(f.formato)}</span>
    ${redTxt(f.red)}
    <input type="date" class="pl-fecha" data-plan-fecha="${f.id}" value="${esc(f.fecha || '')}"
      aria-label="Fecha del ${esc(f.formato)} de ${esc(quien)}">
    <span class="pl-estados">${estado}${aprob}</span>
    <button type="button" class="pl-quitar" data-accion="pl-quitar" data-id="${f.id}"
      aria-label="Quitar el ${esc(f.formato)} de ${esc(quien)}">Quitar</button>
  </li>`;
};

const opciones = (lista, elegido, texto = x => x) =>
  lista.map(x => `<option value="${esc(x)}"${x === elegido ? ' selected' : ''}>${esc(texto(x))}</option>`).join('');
const agregarHTML = (c, p) => {
  const formato = (c.formatos || []).find(f => FORMATOS.includes(f)) || 'Reel';
  const redes = Array.isArray(c.plataformas) && c.plataformas.length ? c.plataformas : PLATAFORMAS;
  const id = `plAg-${esc(p.id)}`;
  return `<form class="pl-agregar" data-agregar="${esc(p.id)}" aria-label="Agregar una pieza a ${esc(arrobaPlan(p))}">
    <label for="${id}-f">Formato</label>
    <select id="${id}-f" class="pl-campo" name="formato">${opciones(FORMATOS, formato)}</select>
    <label for="${id}-r">Red</label>
    <select id="${id}-r" class="pl-campo" name="red"><option value="">Sin red</option>${
      opciones(redes, redDeFormato(formato, redes) || '', r => RED[r] || r)}</select>
    <label for="${id}-d">Fecha</label>
    <input id="${id}-d" class="pl-campo" type="date" name="fecha"${c.desde ? ` min="${esc(c.desde)}"` : ''}${c.hasta ? ` max="${esc(c.hasta)}"` : ''}>
    <span class="pl-agregar-acc">
      <button type="submit" class="pbtn chico">Agregar la pieza</button>
      <button type="button" class="pbtn sec chico" data-accion="pl-agregar-no">Cancelar</button>
    </span>
  </form>`;
};

const creadorHTML = (c, { p }, hoy) => {
  const filas = planDeCreador(T.plan, p, c.id);
  const r = cuentasDelPlan(filas, hoy);
  const abierto = AGREGAR === p.id;
  return `<li class="pl-creador" data-pid="${esc(p.id)}">
    <div class="pl-ccab">
      <b>${esc(arrobaPlan(p))}</b>
      <span>${filas.length ? `${r.publicadas} de ${r.total} ${r.total === 1 ? 'publicada' : 'publicadas'}` : 'Sin piezas comprometidas'}</span>
      <button type="button" class="lnk pl-mas" data-accion="pl-agregar" data-id="${esc(p.id)}" aria-expanded="${abierto}"
        aria-label="Agregar una pieza a ${esc(arrobaPlan(p))}">Agregar pieza</button>
    </div>
    ${filas.length ? `<ul class="pl-piezas">${filas.map(f => piezaHTML(f, p, hoy)).join('')}</ul>` : ''}
    ${abierto ? agregarHTML(c, p) : ''}
  </li>`;
};

const fechaPrevia = iso => (iso ? fechaTxt(iso) : 'sin fecha');
const previaHTML = (c, nuevas) => {
  const por = new Map();
  nuevas.forEach(f => por.set(f.persona_id, [...(por.get(f.persona_id) || []), f]));
  const gente = PLAN_CTX.creadores();
  const quien = id => arrobaPlan(gente.find(x => x.p.id === id)?.p);
  const n = nuevas.length;
  return `<div class="pl-previa" id="plPrevia" role="group" aria-labelledby="plPreviaTxt">
    <p id="plPreviaTxt">Se van a crear ${n} ${n === 1 ? 'pieza' : 'piezas'} de ${por.size} ${por.size === 1 ? 'creador' : 'creadores'}${
      c.desde && c.hasta ? ', con las fechas repartidas en el período' : ', sin fecha (la campaña no tiene período)'}.
      Después puedes cambiar cada fecha.</p>
    <ul class="pl-previa-lista">${[...por].map(([pid, filas]) => `<li><b>${esc(quien(pid))}</b>
      <span>${filas.map(f => `${esc(f.formato)} · ${esc(fechaPrevia(f.fecha))}`).join(', ')}</span></li>`).join('')}</ul>
    <div class="cv-confirmar-acc">
      <button type="button" class="pbtn" id="plCrear" data-accion="pl-crear"${CREANDO ? ' disabled' : ''}>${
        CREANDO ? 'Creando…' : `Crear ${n} ${n === 1 ? 'pieza' : 'piezas'}`}</button>
      <button type="button" class="pbtn sec" data-accion="pl-armar-no">Cancelar</button>
    </div>
  </div>`;
};

/* ---------- la selección y "Mover fechas…" ---------- */
/** Las elegidas que siguen en la campaña a la vista (una quitada o de otra campaña no cuenta). */
const elegidasDeLaVista = () => {
  const visibles = new Set(planDeCampana(T.plan, PLAN_CTX?.campana()?.id || '').map(f => String(f.id)));
  return new Set([...SELP.sel()].filter(id => visibles.has(id)));
};
const barraSelHTML = () => {
  const n = elegidasDeLaVista().size;
  if (!n) return '';
  return `<div class="pl-selbar" role="group" aria-label="Piezas elegidas">
    <b>${n} ${n === 1 ? 'pieza elegida' : 'piezas elegidas'}</b>
    <label for="plDias">Mover las fechas</label>
    <input id="plDias" class="pl-campo pl-dias" type="number" step="1" value="1" inputmode="numeric">
    <span>días (con un número negativo, antes)</span>
    <button type="button" class="pbtn chico" id="plMover" data-accion="pl-mover"${MOVIENDO ? ' disabled' : ''}>${MOVIENDO ? 'Moviendo…' : 'Mover fechas'}</button>
    <button type="button" class="lnk" data-accion="pl-sel-no">Quitar la selección</button>
  </div>`;
};
/** Deja las casillas y la barra como dice la selección, sin repintar la sección (no se pierde el foco). */
const pintarSeleccion = () => {
  const el = $('cvPlan'); if (!el) return;
  el.querySelectorAll('input[data-plan-sel]').forEach(x => {
    const on = SELP.tiene(/** @type {HTMLInputElement} */ (x).dataset.planSel || '');
    /** @type {HTMLInputElement} */ (x).checked = on;
    x.closest('.pl-pieza')?.classList.toggle('elegida', on);
  });
  const barra = el.querySelector('#plSelBar');
  if (barra) {
    const dias = /** @type {HTMLInputElement | null} */ (barra.querySelector('#plDias'))?.value;
    barra.innerHTML = barraSelHTML();
    const nuevo = /** @type {HTMLInputElement | null} */ (barra.querySelector('#plDias'));
    if (nuevo && dias) nuevo.value = dias;
  }
};

// S88: Mi día (y el número de vencidos de la barra) se ponen al día con cada cambio de las piezas: fecha, quitar,
// agregar, armar, mover varias o releer (la base las marca publicadas al registrar una publicación)
const avisarPlan = () => document.dispatchEvent(new CustomEvent('radar:plan'));
/**
 * Pulido v5: quitar a un creador de la campaña se lleva sus piezas comprometidas (la base: quitar_de_campana) y su
 * Deshacer las vuelve a crear. Lo que hace eso fuera de esta sección deja T.plan al día con esto y avisa `radar:plan`.
 * @param {number[]} ids las que salieron
 */
export const planFuera = ids => { if (!ids.length) return; sacarDelPlan(ids); avisarPlan(); };
/** @param {any[]} filas las que volvieron (con su id nuevo) */
export const planDeVuelta = filas => { if (!filas.length) return; ponerEnPlan(filas); avisarPlan(); };
/** Pone fechas a varias piezas (las de `cambios`, con `clave` 'despues' o 'antes'). Devuelve si se guardaron todas. */
const ponerFechas = async (cid, cambios, clave) => {
  cambios.forEach(c => { const f = filaPorId(c.id); if (f) f.fecha = c[clave]; });
  if (aLaVista(cid)) repintarPlan();
  avisarPlan();
  const r = await guardando((async () => {
    for (const c of cambios) await editarPlan(c.id, { fecha: c[clave] });
  })(), 'las fechas', { id: cid });
  if (!r.ok) { await releerPlan(cid); return false; }   // lo que alcanzó a guardarse, como quedó en la base
  return true;
};
const moverFechas = async () => {
  const c = PLAN_CTX.campana(); if (!c || MOVIENDO) return;
  const inp = /** @type {HTMLInputElement | null} */ ($('cvPlan')?.querySelector('#plDias') || null);
  const dias = Math.trunc(Number(inp?.value));
  const cambios = moverFechasPlan(T.plan, elegidasDeLaVista(), dias);
  if (!cambios.length) {
    avisar(dias ? 'Ninguna de las piezas elegidas tiene fecha: no se movió nada' : 'Escribe cuántos días mover (por ejemplo, 2 o -2)');
    inp?.focus();
    return;
  }
  MOVIENDO = true; pintarSeleccion();
  const ok = await ponerFechas(c.id, cambios, 'despues');
  MOVIENDO = false;
  if (aLaVista(c.id)) repintarPlan('#plMover');
  if (!ok) { sfx('nada'); return; }
  sfx('tick');
  avisar(textoAviso('mover-fechas-plan', `${cambios.length} ${cambios.length === 1 ? 'pieza' : 'piezas'}`),
    { que: queMoverFechas(cambios.length, dias), deshacer: async () => {
      // solo las que siguen con la fecha que les puso esta acción: lo que otra persona cambió después, manda
      const siguen = cambios.filter(x => filaPorId(x.id)?.fecha === x.despues);
      if (!siguen.length) return { ok: false, motivo: 'Alguien les cambió la fecha después: quedan como esa persona las dejó.' };
      return ponerFechas(c.id, siguen, 'antes');
    } });
};

const cuentaTxt = r => !r.total ? '' : [`${r.total} ${r.total === 1 ? 'pieza' : 'piezas'}`,
  `${r.publicadas} ${r.publicadas === 1 ? 'publicada' : 'publicadas'}`,
  r.vencidas ? `${r.vencidas} ${r.vencidas === 1 ? 'vencida' : 'vencidas'}` : ''].filter(Boolean).join(' · ');

/** La sección entera (vistas/campana.js la pinta en la vista de la campaña). */
export const planHTML = () => {
  const c = PLAN_CTX?.campana(); if (!c) return '';
  const hoy = hoyISO();
  const filas = planDeCampana(T.plan, c.id);
  const gente = creadoresDelPlan(c);
  const nuevas = planDesdeInvitacion(PLAN_CTX.creadores(), c, T.plan);
  // S97: en una campaña que pide aprobación, el enlace para que el cliente revise (sin cuenta) las piezas
  const rev = requiereAprobacion(c) && gente.length;
  const abierta = rev && REVISION === c.id;
  const cab = `<div class="cv-bcab"><h2 id="cvPlanTit">Piezas comprometidas</h2><span id="cvPlanN">${cuentaTxt(cuentasDelPlan(filas, hoy))}</span>${
    rev ? `<button type="button" class="pbtn sec chico pl-rev-btn" data-accion="pl-revision" aria-expanded="${abierta}"
      aria-controls="plRevision">Compartir revisión con el cliente</button>` : ''}</div>${
    abierta ? '<div data-plan-revision></div>' : ''}`;
  if (!gente.length) return cab + '<p class="cv-vacia">Cuando la campaña tenga creadores, acá va cada pieza que se comprometieron a publicar, con su fecha.</p>';
  if (ARMAR === c.id && nuevas.length) return cab + previaHTML(c, nuevas);
  const armar = nuevas.length ? `<div class="pl-armar">
      <p>${filas.length ? `${nuevas.length === 1 ? 'Falta 1 pieza pedida' : `Faltan ${nuevas.length} piezas pedidas`} en la invitación.`
        : `Arma las piezas desde lo que pediste al invitar: ${nuevas.length} ${nuevas.length === 1 ? 'pieza' : 'piezas'}, cada una con su fecha.`}</p>
      <button type="button" class="pbtn${filas.length ? ' sec' : ''} chico" id="plArmar" data-accion="pl-armar">Armar las piezas comprometidas</button>
    </div>` : '';
  // sin piezas y con algo que armar, solo eso: la lista de creadores vacíos sería ruido
  if (!filas.length && nuevas.length) return cab + armar;
  return cab + armar + `<div id="plSelBar">${barraSelHTML()}</div>
    <ul class="pl-lista">${gente.map(x => creadorHTML(c, x, hoy)).join('')}</ul>`;
};

/** El selector con que se vuelve a encontrar el control que tiene el foco después de repintarPlan. @param {Element | null} a */
const selectorDe = a => {
  if (!(a instanceof HTMLElement)) return null;
  if (a.dataset.planFecha) return `[data-plan-fecha="${CSS.escape(a.dataset.planFecha)}"]`;
  if (a.dataset.accion) return `[data-accion="${CSS.escape(a.dataset.accion)}"]${a.dataset.id ? `[data-id="${CSS.escape(a.dataset.id)}"]` : ''}`;
  return a.id ? `#${CSS.escape(a.id)}` : null;
};
/** Repinta la sección y deja el foco donde estaba, o en `foco` si se da (si ya no está, en el título). */
const repintarPlan = (foco = null) => {
  const el = $('cvPlan'); if (!el) return;
  const a = document.activeElement;
  const sel = foco || (a && el.contains(a) ? selectorDe(a) : null);
  el.innerHTML = planHTML();
  trasPintarPlan();
  if (sel) /** @type {HTMLElement | null} */ (el.querySelector(sel) || $('cvPlanTit'))?.focus({ preventScroll: true });
  PLAN_CTX.repintarCifras();
};

/* ---------- S97: compartir la revisión con el cliente ---------- */
// El panel con "Copiar enlace" (ui/enlace-publico.js, tipo revision): se arma una vez por campaña y se vuelve a poner
// en su lugar después de cada repintada (de esta sección o de toda la campaña).
const panelRevision = c => {
  if (!PANEL_REV || PANEL_REV.cid !== c.id) {
    const el = document.createElement('div');
    el.id = 'plRevision';
    el.className = 'pl-rev';
    el.innerHTML = `<p class="pl-rev-nota">El cliente abre el enlace sin cuenta y ve las piezas por revisar, con cambios
      pedidos o aprobadas, con los comentarios «Con el cliente». Nunca los internos, contactos ni tarifas. Lo que decida
      llega acá y a tu bandeja.</p><div class="pl-rev-enlace"></div>`;
    void montarEnlacePublico(/** @type {HTMLElement} */ (el.querySelector('.pl-rev-enlace')), { tipo: 'revision', campanaId: c.id });
    PANEL_REV = { cid: c.id, el };
  }
  return PANEL_REV.el;
};
/** Pone el panel de "Compartir revisión" en su lugar, si está abierto. vistas/campana.js lo llama al pintar la campaña. */
export const trasPintarPlan = () => {
  const c = PLAN_CTX?.campana();
  const hueco = $('cvPlan')?.querySelector('[data-plan-revision]');
  if (!c || !hueco || REVISION !== c.id) return;
  hueco.replaceWith(panelRevision(c));
};

/**
 * Vuelve a leer las piezas comprometidas de una campaña (la base las vincula al registrar o borrar una publicación) y,
 * si está a la vista, repinta. Sin red no pasa nada: lo trae el próximo cambio en vivo o la próxima carga.
 * @param {string} cid
 */
export const releerPlan = async cid => {
  try {
    const filas = await leerPlan(cid);
    const vienen = new Set(filas.map(f => f.id));
    sacarDelPlan(T.plan.filter(f => f.campana_id === cid && !vienen.has(f.id)).map(f => f.id));
    ponerEnPlan(filas);
  } catch { return; }
  avisarPlan();
  if (aLaVista(cid)) repintarPlan();
};

/* ---------- armar desde la invitación ---------- */
const crearDesdeInvitacion = async () => {
  const c = PLAN_CTX.campana(); if (!c || CREANDO) return;
  const nuevas = planDesdeInvitacion(PLAN_CTX.creadores(), c, T.plan);
  if (!nuevas.length) { ARMAR = null; repintarPlan('#cvPlanTit'); return; }
  CREANDO = true; repintarPlan('#plCrear');
  const r = await guardando(crearPlan(nuevas), 'las piezas comprometidas', { id: c.id });
  CREANDO = false;
  if (!r.ok) { sfx('nada'); if (aLaVista(c.id)) repintarPlan('#plCrear'); return; }
  ARMAR = null;
  ponerEnPlan(r.valor);
  avisarPlan();
  sfx('listo');
  if (aLaVista(c.id)) repintarPlan('#cvPlanTit');
  const ids = r.valor.map(f => f.id);
  avisar(textoAviso('armar-plan', String(ids.length)), { que: queArmarPlan(ids.length), deshacer: () => quitarVarias(c.id, ids) });
};

/**
 * Deshacer "Crear N piezas" y "Agregar pieza": en un guardado. S111 (BUG-1): quita solo las que siguen como se crearon
 * (quitar_piezas_creadas); las que ya se aprobaron, comentaron o publicaron se quedan y el aviso dice cuántas y por qué.
 * Si no salió ninguna, no se deshizo. No hay Deshacer del Deshacer.
 * @param {string} cid @param {number[]} ids
 */
const quitarVarias = async (cid, ids) => {
  const r = await guardando(quitarCreadas(ids), 'las piezas comprometidas', { id: cid });
  if (!r.ok) return r.error?.tipo === 'permiso' ? { ok: false, motivo: 'Ya no están: alguien las quitó.' } : false;
  const { fuera, quitadas, nota } = deshacerCreadas(r.valor);
  sacarDelPlan(fuera);
  avisarPlan();
  if (aLaVista(cid)) repintarPlan('#cvPlanTit');
  if (!quitadas) return { ok: false, motivo: nota || 'Ya no están: alguien las quitó.' };
  return nota ? { ok: true, nota } : true;
};

/* ---------- la fecha ---------- */
const filaPorId = id => T.plan.find(f => f.id === id) || null;
const personaDeFila = f => PLAN_CTX.creadores().find(({ p }) => p.id === f.persona_id || (Array.isArray(p.ids) && p.ids.includes(f.persona_id)))?.p;
const FECHAS_GUARDANDO = new Map();   // id → cuántos cambios de fecha lleva (si falla uno viejo, no pisa al nuevo)
/**
 * Pone una fecha (o ninguna) y la guarda. Devuelve {ok, antes}.
 * @param {number} id @param {string | null} fecha
 */
const ponerFecha = async (id, fecha) => {
  const f = filaPorId(id); if (!f) return { ok: false, antes: null };
  const antes = f.fecha ?? null;
  if (antes === fecha) return { ok: true, igual: true, antes };
  const cid = f.campana_id, v = (FECHAS_GUARDANDO.get(id) || 0) + 1;
  FECHAS_GUARDANDO.set(id, v);
  f.fecha = fecha;
  if (aLaVista(cid)) repintarPlan();
  avisarPlan();
  const r = await guardando(editarPlan(id, { fecha }), 'la fecha', { id, reintentar: () => { void ponerFecha(id, fecha); } });
  if (FECHAS_GUARDANDO.get(id) !== v) return { ok: false, antes };
  FECHAS_GUARDANDO.delete(id);
  if (r.ok) Object.assign(f, r.valor); else f.fecha = antes;
  if (aLaVista(cid)) repintarPlan();
  avisarPlan();
  return { ok: r.ok, antes };
};
/**
 * Cambia la fecha de una pieza comprometida, con su aviso y Deshacer (que no pisa lo que otra persona cambió después).
 * La usan el campo de fecha de la sección y, desde S88, "Mover fecha" de Mi día. Devuelve si se guardó.
 * @param {number} id @param {string | null} fecha @param {unknown} [usuario] el del creador, para el historial de Deshacer
 */
export const moverFechaPieza = async (id, fecha, usuario) => {
  const f = filaPorId(id); if (!f) return false;
  const formato = f.formato;
  const r = await ponerFecha(id, fecha);
  if (!r.ok || r.igual) { if (!r.ok) sfx('nada'); return r.ok; }
  sfx('tick');
  avisar(textoAviso('fecha-plan', fecha ? fechaTxt(fecha) : 'sin fecha'), { que: queFechaPlan(usuario, formato), deshacer: async () => {
    const x = filaPorId(id);
    if (!x) return { ok: false, motivo: 'Esa pieza ya no está.' };
    if ((x.fecha ?? null) !== fecha) return { ok: false, motivo: 'Alguien le cambió la fecha después: queda como esa persona la dejó.' };
    return (await ponerFecha(id, r.antes)).ok;
  } });
  return true;
};
/** @param {HTMLInputElement} inp */
const cambiarFecha = async inp => {
  const id = Number(inp.dataset.planFecha);
  const f = filaPorId(id); if (!f) return;
  await moverFechaPieza(id, inp.value || null, personaDeFila(f)?.u);
};

/* ---------- quitar y agregar ---------- */
/** @param {number} id */
const quitar = async id => {
  const f = filaPorId(id); if (!f) return;
  const cid = f.campana_id, p = personaDeFila(f);
  const lista = /** @type {HTMLElement | null} */ ($('cvPlan')?.querySelector(`[data-plan="${id}"]`)?.closest('.pl-creador') || null);
  sacarDelPlan([id]);
  avisarPlan();
  sfx('menos');
  const focoDespues = lista ? `[data-accion="pl-agregar"][data-id="${CSS.escape(lista.dataset.pid || '')}"]` : '#cvPlanTit';
  if (aLaVista(cid)) repintarPlan(focoDespues);
  const r = await guardando(borrarPlan([id]), 'la pieza', { id });
  if (!r.ok) { ponerEnPlan([f]); avisarPlan(); if (aLaVista(cid)) repintarPlan(focoDespues); return; }
  const papelera = r.valor.papelera;
  avisar(textoAviso('quitar-pieza-plan', `${f.formato} de ${arrobaPlan(p)}`), { que: queQuitarPieza(p?.u, f.formato), deshacer: async () => {
    // S103 (C1): vuelve idéntica desde la papelera de la base (mismo id, estado, borrador, revisión y comentarios)
    const r2 = await guardando(restaurarPlan(papelera), 'la pieza', { id: cid });
    if (!r2.ok) return r2.error?.motivo ? { ok: false, motivo: r2.error.message } : false;
    ponerEnPlan(r2.valor);
    avisarPlan();
    if (aLaVista(cid)) repintarPlan();
    return true;
  } });
};

/** @param {HTMLFormElement} form */
const agregar = async form => {
  const c = PLAN_CTX.campana(); if (!c) return;
  const pid = form.dataset.agregar;
  const p = PLAN_CTX.creadores().find(x => x.p.id === pid)?.p; if (!p) return;
  const datos = new FormData(form);
  const formato = String(datos.get('formato') || '');
  if (!FORMATOS.includes(formato)) return;
  const orden = planDeCreador(T.plan, p, c.id).length;
  const fila = { campana_id: c.id, persona_id: String(p.id), formato, red: String(datos.get('red') || '') || null,
    fecha: String(datos.get('fecha') || '') || null, orden };
  const boton = /** @type {HTMLButtonElement | null} */ (form.querySelector('button[type="submit"]'));
  if (boton) { boton.disabled = true; boton.textContent = 'Agregando…'; }
  const r = await guardando(crearPlan([fila]), 'la pieza', { id: c.id });
  if (!r.ok) { sfx('nada'); if (boton) { boton.disabled = false; boton.textContent = 'Agregar la pieza'; } return; }
  AGREGAR = null;
  ponerEnPlan(r.valor);
  avisarPlan();
  sfx('mas');
  const nueva = r.valor[0];
  if (aLaVista(c.id)) repintarPlan(`[data-plan-fecha="${nueva.id}"]`);
  avisar(textoAviso('agregar-pieza-plan', `${formato} de ${arrobaPlan(p)}`), { que: queAgregarPieza(p.u, formato), deshacer: () => quitarVarias(c.id, [nueva.id]) });
};

/** Los clics y cambios de la sección. vistas/campana.js lo llama en su montarCampana(). */
export const montarPlan = ctx => {
  PLAN_CTX = ctx;
  // S96: el panel de la aprobación de una pieza; lo que cambia ahí repinta la sección
  montarPieza();
  document.addEventListener('radar:pieza', () => { const c = PLAN_CTX.campana(); if (c && aLaVista(c.id)) repintarPlan(); });
  acciones({
    'pl-armar': () => { const c = PLAN_CTX.campana(); if (!c) return; sfx('click'); ARMAR = c.id; repintarPlan('#plCrear'); },
    'pl-armar-no': () => { sfx('menos'); ARMAR = null; repintarPlan('#plArmar'); },
    'pl-revision': () => {
      const c = PLAN_CTX.campana(); if (!c) return;
      REVISION = REVISION === c.id ? null : c.id;
      sfx(REVISION ? 'mas' : 'menos');
      repintarPlan('[data-accion="pl-revision"]');
    },
    'pl-crear': () => { void crearDesdeInvitacion(); },
    'pl-mover': () => { void moverFechas(); },
    'pl-sel-no': () => { sfx('menos'); SELP.limpiar(); $('cvPlanTit')?.focus({ preventScroll: true }); },
    'pl-quitar': el => { void quitar(Number(el.dataset.id)); },
    'pl-agregar': el => {
      const id = el.dataset.id || null;
      sfx('click');
      AGREGAR = AGREGAR === id ? null : id;
      repintarPlan(AGREGAR ? `[data-agregar="${CSS.escape(id || '')}"] select` : `[data-accion="pl-agregar"][data-id="${CSS.escape(id || '')}"]`);
    },
    'pl-agregar-no': () => {
      const id = AGREGAR; AGREGAR = null; sfx('menos');
      repintarPlan(`[data-accion="pl-agregar"][data-id="${CSS.escape(id || '')}"]`);
    },
  });
  const vista = $('vCampana');
  vista.addEventListener('change', e => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.matches('input[data-plan-fecha]')) void cambiarFecha(t);
    // en "Agregar pieza", el formato propone su red (un Reel es de Instagram)
    else if (t instanceof HTMLSelectElement && t.name === 'formato' && t.closest('form[data-agregar]')) {
      const red = /** @type {HTMLSelectElement | null} */ (t.form?.elements.namedItem('red'));
      const c = PLAN_CTX.campana();
      const sugerida = red && redDeFormato(t.value, Array.isArray(c?.plataformas) && c.plataformas.length ? c.plataformas : null);
      if (red && sugerida && [...red.options].some(o => o.value === sugerida)) red.value = sugerida;
    }
  });
  // la casilla de una pieza: con Shift, el rango desde la última marcada (en el orden de la sección)
  vista.addEventListener('click', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.matches('input[data-plan-sel]')) return;
    SELP.clic(t.dataset.planSel || '', { on: t.checked, shift: e.shiftKey });
  });
  vista.addEventListener('submit', e => {
    const t = e.target;
    if (!(t instanceof HTMLFormElement) || !t.matches('form[data-agregar]')) return;
    e.preventDefault();
    void agregar(t);
  });
  vista.addEventListener('keydown', e => {
    if (e.key === 'Escape' && (AGREGAR || ARMAR || SELP.n()) && $('cvPlan')?.contains(/** @type {Node} */ (e.target))) {
      e.preventDefault();
      if (!AGREGAR && !ARMAR) { SELP.limpiar(); return; }
      if (AGREGAR) { const id = AGREGAR; AGREGAR = null; repintarPlan(`[data-accion="pl-agregar"][data-id="${CSS.escape(id)}"]`); }
      else { ARMAR = null; repintarPlan('#plArmar'); }
    }
  });
};

/** Al abrir otra campaña, se cierran la vista previa y "Agregar pieza". */
export const cerrarPlan = () => { ARMAR = null; AGREGAR = null; REVISION = null; PANEL_REV = null; if (SELP.n()) SELP.limpiar(); };
