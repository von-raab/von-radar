// Las alertas y el calendario de campañas (S32). Dos cosas que se pintan en vistas de otros:
//   * el banner de alertas arriba del Home (#hAlertas): una línea con la alerta más urgente y "N alertas";
//     se despliega en la lista, con el enlace a cada campaña, "Marcar como hecho" para los pasos manuales y, desde el
//     2026-11-18, "Cerrar campaña" en la de "sigue sin cerrar" de una armada en el Radar;
//   * la pestaña Calendario de Campañas (#cpsPestanas, #cpsCalendario): el mes con una barra por campaña,
//     hoy marcado y las campañas con alerta en rojo.
// Lo puro está en calculo/alertas.js y calculo/calendario.js; acá el estado (los pasos leídos de la base, el
// desplegable, la pestaña y el mes a la vista) y el DOM. pintarHome y pintarCamps llaman a lo de acá. Los pasos manuales (campana_pasos) se leen aparte de
// la carga inicial: si la lectura falla (la migración no está aplicada, sin red) el Home sigue, sin alertas
// de pasos. S38 los crea con crearPasos (datos/trabajo.js) al poner en marcha una campaña y los suma con sumarPasos.
import { esc, fechaTxt } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { irA } from '../ui/navegacion.js';
import { acciones } from '../ui/acciones.js';
import { hoyISO } from '../ui/fechas.js';
import { guardando } from '../ui/guardado.js';
import { barra, esqueleto, marcarBien, ultimaBien } from '../ui/esqueleto.js';
import { alertasDe, resumenAlertas, TIPO_ALERTA_LBL, avisoPasos, sinAlertasTxt, queTareaHecha, MOTIVO_TAREA_CAMBIADA,
  ofreceCerrar } from '../calculo/alertas.js';
import { diasDelMes, filasCalendario, mesDe, mesMas, nombreMes, DIAS_SEMANA } from '../calculo/calendario.js';
import { ESTADO_PROPIO_LBL } from '../calculo/campanas.js';
import { todasCampanas, T } from '../app/estado.js';
import { piezasPlanDelMes } from '../calculo/plan.js';
import { leerPasos, marcarPaso, desmarcarPaso } from '../datos/trabajo.js';
import { avisar } from '../ui/avisos.js';
import { textoAviso } from '../calculo/avisos.js';
import { abrirSiTieneVista, cerrarCampanaConAviso } from './campana.js';
import { lineaMiDia } from './midia-resumen.js';

/** Los pasos manuales leídos de la base (vacío hasta que llegan, o si la lectura falló). */
let PASOS = [];
/** @type {'sin-leer' | 'leyendo' | 'ok' | 'error'} */
let pasosEstado = 'sin-leer';
let pasosPendiente = false;          // llegó un aviso mientras se leía: esa lectura pudo salir antes del cambio
let pasosGuardados = 0;              // cambios de pasos hechos desde acá: una lectura que empezó antes de uno no vale
let abierto = false;                 // el desplegable del banner
/** @type {'lista' | 'calendario'} */
let cpsModo = 'lista';               // la pestaña de Campañas
/** @type {{anio: number, mes: number} | null} */
let mesVisto = null;                 // el mes del calendario; null = el de hoy

/** Las alertas de hoy, con lo que hay en memoria. */
export const alertasActuales = () => alertasDe({ campanas: todasCampanas(), pasos: PASOS, hoy: hoyISO() });
/** Los pasos leídos (los E2E los miran por el puente). */
export const pasosLeidos = () => PASOS;
/** Cómo va la lectura de los pasos (S44: la vista de campaña pinta su esqueleto o su error). */
export const estadoPasos = () => pasosEstado;
/** Anota un cambio de pasos hecho desde acá (también lo llama vistas/campana.js): la lectura en curso salió antes de él. */
export const pasoGuardado = () => { pasosGuardados++; };

// Vuelve a pintar lo que esté a la vista (el banner del Home y el calendario de Campañas). S38: avisa con
// `radar:pasos` para que la vista de campaña (vistas/campana.js) repinte sus tareas a mano.
export const repintarAlertas = () => {
  if ($('hAlertas')) pintarAlertas();
  if ($('cpsCalendario')) pintarCalendarioCamps();
  document.dispatchEvent(new CustomEvent('radar:pasos'));
};
const repintar = repintarAlertas;

/** Suma los pasos recién creados (S38, al poner en marcha una campaña) sin volver a leer la base. @param {any[]} filas */
export const sumarPasos = filas => {
  PASOS.push(...filas.filter(f => !PASOS.some(x => x.id === f.id)));
  pasoGuardado();
  repintar();
};

/**
 * Lee los pasos de la base. Tolera la falla: sin la tabla (migración sin aplicar) o sin red, se queda sin
 * pasos y el Home sigue igual, con las alertas de fechas. Se vuelve a intentar al llamar de nuevo. Si se llama mientras
 * se lee (un cambio en vivo de otra persona, o el eco del propio), no se pierde: al terminar se lee otra vez, porque la
 * lectura en curso pudo salir antes de ese cambio y dejaría los pasos como estaban (revisión del 2026-12-03). Y si lo que
 * cambió fue un paso guardado desde acá mientras se leía, esa lectura se descarta y se lee otra vez: traía lo de antes y
 * habría pisado el cambio (la tarea recién marcada volvía a pendiente hasta el próximo aviso en vivo).
 */
export const cargarPasos = async () => {
  if (pasosEstado === 'leyendo') { pasosPendiente = true; return; }
  pasosEstado = 'leyendo';
  pasosPendiente = false;
  const guardados = pasosGuardados;
  try {
    const leidos = await leerPasos();
    if (guardados === pasosGuardados) PASOS = leidos; else pasosPendiente = true;
    pasosEstado = 'ok';
    marcarBien('pasos');
  } catch (e) {
    PASOS = [];
    pasosEstado = 'error';
    console.warn('No se pudieron leer los pasos de las campañas:', e?.message || e);
  }
  repintar();
  if (pasosPendiente) void cargarPasos();
};

/* ================= EL BANNER DEL HOME ================= */
const CHEVRON = `<svg class="hal-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;

/** Pinta #hAlertas: la línea con la alerta más urgente y la lista desplegable. */
export const pintarAlertas = () => {
  const el = $('hAlertas');
  const alertas = alertasActuales();
  const { n, principal, cuantas } = resumenAlertas(alertas);
  el.dataset.n = String(n);
  // si las tareas manuales no se leyeron (falló la lectura o todavía se leen), se dice, con Reintentar si falló
  const txtPasos = avisoPasos(pasosEstado);
  // S44: mientras se leen, una línea gris del alto del aviso; si falló, cuándo fue la última lectura buena
  const ultima = pasosEstado === 'error' && ultimaBien('pasos');
  const aviso = !txtPasos ? '' : pasosEstado !== 'error'
    ? `<div class="hal-aviso hal-esq">${esqueleto(txtPasos, barra(240, 12))}</div>`
    : `<p class="hal-aviso" role="alert">${esc(txtPasos)}${ultima ? ` Última vez bien: ${esc(ultima)}.` : ''}
      <button type="button" class="lnk" data-accion="alertas-reintentar">Reintentar</button></p>`;
  // S88: "Mi día: 3 vencidos · 2 para hoy →" (vistas/midia-resumen.js), si hay algo vencido o para hoy. Va al final,
  // debajo de la cabecera y de la lista (2026-12-01; antes, arriba): se arma con los pasos, que llegan después de
  // pintar el Home, y arriba bajaba la cabecera al aparecer (S44: al llegar el dato no se corre nada).
  const md = lineaMiDia();
  if (!n) {
    abierto = false;
    el.innerHTML = `<div class="hal-cab cero" tabindex="-1"><span class="hal-txt">${esc(sinAlertasTxt(pasosEstado))}</span></div>${aviso}${md}`;
    return;
  }
  const porId = new Map(todasCampanas().map(c => [c.id, c]));
  el.innerHTML = `
    <button type="button" class="hal-cab" data-accion="alertas-abrir" aria-expanded="${abierto}" aria-controls="hAlLista">
      <span class="hal-pt" aria-hidden="true"></span>
      <span class="hal-txt">${esc(principal.texto)}</span>
      <span class="hal-n">${esc(cuantas)}</span>
      ${CHEVRON}
    </button>
    ${aviso}
    <div class="hal-lista" id="hAlLista" ${abierto ? '' : 'hidden'}>
      ${alertas.map(a => `<div class="hal-it al-${a.tipo}" data-camp="${esc(a.campanaId)}"${a.pasoId ? ` data-paso="${a.pasoId}"` : ''}>
        <span class="hal-tipo">${esc(TIPO_ALERTA_LBL[a.tipo])}</span>
        <span class="hal-det">${esc(a.texto)}</span>
        <span class="hal-acc">
          <button type="button" class="lnk" data-accion="alerta-abrir" data-id="${esc(a.campanaId)}">Abrir campaña</button>
          ${a.pasoId ? `<button type="button" class="pbtn sec chico" data-accion="paso-hecho" data-paso="${a.pasoId}">Marcar como hecho</button>` : ''}
          ${ofreceCerrar(a, porId.get(a.campanaId)) ? `<button type="button" class="pbtn sec chico" data-accion="alerta-cerrar"
            data-id="${esc(a.campanaId)}">Cerrar campaña</button>` : ''}
        </span>
      </div>`).join('')}
    </div>${md}`;
};

/* ================= LA PESTAÑA CALENDARIO DE CAMPAÑAS ================= */

/**
 * El calendario del mes a la vista: la cabecera (mes anterior, siguiente, Hoy), los días como columnas, una
 * fila por campaña con su barra de inicio a término, hoy marcado y las campañas con alerta en rojo.
 * Grilla CSS propia, sin librerías (pantallas/campanas-lista.css).
 */
const calendarioHTML = () => {
  const hoy = hoyISO();
  const mes = mesVisto || mesDe(hoy);
  const dias = diasDelMes(mes);
  const filas = filasCalendario({ campanas: todasCampanas(), alertas: alertasActuales(), mes, hoy });
  // S87: las piezas comprometidas del mes, un punto por día con su número (en rojo si alguna venció sin publicar)
  const piezas = piezasPlanDelMes(T.plan, mes, hoy);
  const hayPiezas = filas.some(f => piezas.has(f.id));
  const hoyDia = dias.find(d => d.iso === hoy)?.dia || 0;
  const esteMes = mesDe(hoy);
  const enHoy = mes.anio === esteMes.anio && mes.mes === esteMes.mes;
  const conAlerta = filas.filter(f => f.alerta).length;
  return `
    <div class="cal-cab">
      <button type="button" class="tbtn cal-nav" data-accion="cal-mes" data-n="-1" aria-label="Mes anterior">‹</button>
      <h3 class="cal-mes" aria-live="polite">${esc(nombreMes(mes))}</h3>
      <button type="button" class="tbtn cal-nav" data-accion="cal-mes" data-n="1" aria-label="Mes siguiente">›</button>
      <button type="button" class="tbtn cal-hoy" data-accion="cal-hoy" ${enHoy ? 'disabled' : ''}>Hoy</button>
      <span class="cal-res">${filas.length ? `${filas.length} ${filas.length === 1 ? 'campaña' : 'campañas'} en el mes` : 'Ninguna campaña pasa por este mes'}${
        conAlerta ? ` · <b>${conAlerta} con alerta</b>` : ''}</span>
      <span class="cal-ley"><i class="en_curso"></i>en curso <i class="borrador"></i>por empezar <i class="terminada"></i>terminada <i class="cerrada"></i>cerrada <i class="alerta"></i>con alerta${
        hayPiezas ? ' <i class="pz" aria-hidden="true"></i>piezas comprometidas del día' : ''}</span>
    </div>
    <div class="cal-grilla" style="--dias:${dias.length}" role="table" aria-label="Calendario de campañas de ${esc(nombreMes(mes))}">
      <div class="cal-fila cal-enc" role="row">
        <div class="cal-esq" role="columnheader">Campaña</div>
        ${dias.map(d => `<div class="cal-dia${d.finde ? ' finde' : ''}${d.dia === hoyDia ? ' hoy' : ''}" role="columnheader" style="--d:${d.dia}"
          ${d.dia === hoyDia ? 'aria-current="date"' : ''}><b>${d.dia}</b><span>${DIAS_SEMANA[d.dow]}</span></div>`).join('')}
      </div>
      ${filas.length ? filas.map((f, i) => `<div class="cal-fila${f.alerta ? ' alerta' : ''}" role="row" style="--f:${i + 2}">
        <div class="cal-nom" role="rowheader"><b>${esc(f.nombre)}</b>${f.cliente ? `<span>${esc(f.cliente)}</span>` : ''}</div>
        ${dias.map(d => `<i class="cal-c${d.finde ? ' finde' : ''}${d.dia === hoyDia ? ' hoy' : ''}" style="--d:${d.dia}"></i>`).join('')}
        <button type="button" class="cal-barra ${f.estado}${f.alerta ? ' alerta' : ''}${f.sigueAntes ? ' antes' : ''}${f.sigueDespues ? ' despues' : ''}"
          style="--ini:${f.ini};--fin:${f.fin}" data-accion="cal-abrir" data-id="${esc(f.id)}"
          title="${esc(f.nombre)} · ${esc(ESTADO_PROPIO_LBL[f.estado])}${f.alerta ? ' · con alerta' : ''}"
          aria-label="Abrir la campaña ${esc(f.nombre)}"><span>${esc(f.nombre)}</span></button>
        ${f.marcas.map(m => `<i class="cal-marca al-${m.tipo}" style="--d:${m.dia}" title="${esc(m.texto)}"></i>`).join('')}
        ${(piezas.get(f.id) || []).map(x => {
          const t = `${x.n} ${x.n === 1 ? 'pieza comprometida' : 'piezas comprometidas'} el ${x.dia}${x.vencidas ? ` (${x.vencidas} ${x.vencidas === 1 ? 'vencida' : 'vencidas'})` : ''}`;
          return `<span class="cal-pz${x.vencidas ? ' vencida' : ''}" style="--d:${x.dia}" role="img" aria-label="${esc(t)}" title="${esc(t)}">${x.n}</span>`;
        }).join('')}
      </div>`).join('')
      : `<div class="cal-vacia" role="row"><span role="cell">Ninguna campaña pasa por ${esc(nombreMes(mes))}. Las fechas se ponen en el brief al crear la campaña.</span></div>`}
    </div>
    <p class="nota cal-nota">Cada barra va del inicio al término de la campaña; hoy es la línea amarilla
      (${esc(fechaTxt(hoy))}). En rojo, las campañas con alguna alerta: terminan o empiezan en los próximos 3 días,
      vencieron sin cerrarse o tienen un paso manual atrasado (el punto rojo marca el día). Una campaña cerrada no
      alerta: se cierra desde su vista o desde la alerta del Home.</p>`;
};

const MODOS = /** @type {const} */ ([['lista', 'Lista'], ['calendario', 'Calendario']]);

// S107 (P9): rehacer las pestañas y el calendario con innerHTML botaba el foco al body. Antes de repintar se anota a qué
// botón equivalía el que tenía el foco (la pestaña por su modo, el mes por su data-n, "Hoy"); después se le devuelve.
// "Hoy" queda apagado al volver al mes de hoy: entonces el foco va a "Mes siguiente".
/** @param {any} el @param {any[]} conts @returns {string | null} */
const equivalente = (el, conts) => {
  if (!el || !conts.some(c => c?.contains(el))) return null;
  const { accion, n } = el.dataset || {};
  if (accion === 'cps-modo') return `[data-accion="cps-modo"][data-modo="${cpsModo}"]`;
  if (accion === 'cal-mes') return `[data-accion="cal-mes"][data-n="${n}"]`;
  if (accion === 'cal-hoy') return '[data-accion="cal-hoy"]';
  return null;
};
/** @param {string} sel @param {any[]} conts */
const devolverFoco = (sel, conts) => {
  const buscar = q => conts.map(c => c?.querySelector(q)).find(b => b && !b.disabled);
  (buscar(sel) || buscar('[data-accion="cal-mes"][data-n="1"]'))?.focus({ preventScroll: true });
};

/**
 * Las pestañas Lista | Calendario de Campañas y el calendario. pintarCamps() lo llama al final. Las pestañas son un
 * tablist: solo la elegida entra con Tab (tabindex móvil) y las flechas cambian de pestaña (montarAlertas).
 */
export const pintarCalendarioCamps = () => {
  const vista = $('vCamps'), pest = $('cpsPestanas'), cal = $('cpsCalendario');
  const foco = equivalente(document.activeElement, [pest, cal]);
  vista.dataset.modo = cpsModo;
  pest.innerHTML = MODOS.map(([k, l]) =>
    `<button type="button" role="tab" class="cpstab" aria-selected="${cpsModo === k}" tabindex="${cpsModo === k ? 0 : -1}"
      data-accion="cps-modo" data-modo="${k}">${l}</button>`).join('');
  cal.innerHTML = cpsModo === 'calendario' ? calendarioHTML() : '';
  if (foco) devolverFoco(foco, [pest, cal]);
};

/** Las flechas, Inicio y Fin en las pestañas de Campañas: cambian de pestaña y el foco va con ella. @param {KeyboardEvent} e */
const teclaPestanas = e => {
  const t = /** @type {any} */ (e.target);
  if (t?.getAttribute?.('role') !== 'tab' || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const i = MODOS.findIndex(([k]) => k === cpsModo);
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? MODOS.length - 1
    : (i + (e.key === 'ArrowRight' ? 1 : -1) + MODOS.length) % MODOS.length;
  if (j !== i) { cpsModo = MODOS[j][0]; sfx('tick'); }
  pintarCalendarioCamps();
};

// Abre la vista de la campaña (S40, como la lista de Campañas y "Tus campañas"); si no tiene vista (un pool),
// lleva a la lista de Campañas con esa campaña a la vista.
const abrirCampana = async id => {
  sfx('nav');
  if (await abrirSiTieneVista(id)) return;
  cpsModo = 'lista';
  await irA('camps');
  const tarjeta = document.querySelector(`#cpsLista [data-camp="${CSS.escape(id || '')}"]`);
  if (tarjeta) { tarjeta.scrollIntoView({ block: 'center', behavior: 'instant' }); tarjeta.focus(); }
};

/**
 * Deshacer "Marcar como hecho": la vuelve a pendiente si sigue como quedó. Desde el 2026-11-17 también lo usa la vista
 * de la campaña (vistas/campana.js), con el mismo nombre en el historial (queTareaHecha).
 * @param {number} id @param {string} hechoEn
 */
export const desmarcarTarea = async (id, hechoEn) => {
  const r = await guardando(desmarcarPaso(id, hechoEn), 'la tarea', { id });
  if (!r.ok) return false;
  if (!r.valor) return { ok: false, motivo: MOTIVO_TAREA_CAMBIADA };
  pasoGuardado();
  const p = PASOS.find(x => x.id === id); if (p) Object.assign(p, r.valor);
  repintar();
  return true;
};

/**
 * "Marcar como hecho" (el banner del Home y, desde S88, Mi día): se ve al tiro y se guarda; si la base no lo acepta,
 * vuelve a pendiente. Con "Deshacer", que la vuelve a pendiente solo si sigue con esta marca (2026-11-17). Devuelve el
 * paso como quedó, o null si no se guardó.
 * @param {number} id
 */
export const marcarTareaHecha = async id => {
  const p = PASOS.find(x => x.id === id); if (!p) return null;
  const antes = p.hecho_at;
  p.hecho_at = new Date().toISOString();
  sfx('listo'); repintar();
  const r = await guardando(marcarPaso(id, true), 'el paso', { id });
  if (!r.ok) { p.hecho_at = antes; repintar(); return null; }
  pasoGuardado();
  const actual = PASOS.find(x => x.id === id) ?? p;   // una lectura pudo cambiar la lista mientras se guardaba
  Object.assign(actual, r.valor);
  const hechoEn = r.valor?.hecho_at;
  if (hechoEn) avisar(textoAviso('tarea-hecha', actual.paso || ''),
    { que: queTareaHecha(actual.paso), deshacer: () => desmarcarTarea(id, hechoEn) });
  repintar();
  return actual;
};

/** S88: saca pasos de la lista en memoria (Deshacer "¿Qué sigue?" de Mi día, que borró el que acababa de crear). @param {number[]} ids */
export const quitarPasos = ids => {
  const fuera = new Set(ids);
  PASOS = PASOS.filter(x => !fuera.has(x.id));
  pasoGuardado();
  repintar();
};

/** Los clics del banner y del calendario, y la primera lectura de los pasos. montarHome lo llama al arrancar. */
export const montarAlertas = () => {
  acciones({
    // la línea del banner: abre o cierra la lista
    'alertas-abrir': el => {
      abierto = !abierto;
      el.setAttribute('aria-expanded', String(abierto));
      const l = $('hAlLista'); if (l) l.hidden = !abierto;
      sfx('click');
    },
    'alerta-abrir': el => abrirCampana(el.dataset.id),
    // 2026-11-18: "Cerrar campaña" en la alerta "sigue sin cerrar" (con Deshacer). La alerta se va al repintar: el
    // foco vuelve a la línea del banner (o al banner vacío) para no perderse.
    'alerta-cerrar': async el => {
      if (!await cerrarCampanaConAviso(el.dataset.id || '', true)) return;
      /** @type {HTMLElement | null} */ (document.querySelector('#hAlertas .hal-cab'))?.focus({ preventScroll: true });
    },
    // las tareas manuales no se pudieron leer: se vuelve a intentar (mientras, "Leyendo las tareas manuales…")
    'alertas-reintentar': () => { sfx('click'); const r = cargarPasos(); repintar(); return r; },
    // "Marcar como hecho": se ve al tiro y se guarda; si la base no lo acepta, vuelve a pendiente
    'paso-hecho': el => marcarTareaHecha(Number(el.dataset.paso)),
    // las pestañas de Campañas y el mes del calendario
    'cps-modo': el => { cpsModo = el.dataset.modo === 'calendario' ? 'calendario' : 'lista'; sfx('tick'); pintarCalendarioCamps(); },
    'cal-mes': el => { mesVisto = mesMas(mesVisto || mesDe(hoyISO()), Number(el.dataset.n) || 0); sfx('tick'); pintarCalendarioCamps(); },
    'cal-hoy': () => { mesVisto = null; sfx('tick'); pintarCalendarioCamps(); },
    'cal-abrir': el => abrirCampana(el.dataset.id),
  });
  $('cpsPestanas')?.addEventListener('keydown', teclaPestanas);
  cargarPasos();
};
