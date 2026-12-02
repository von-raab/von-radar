// S88 · "Mi día" (para todos los roles; carga aparte): lo que le toca a cada persona en un lugar, sin
// recorrer campañas. Vencido, Hoy, Próximos 7 días y Esperando a otros (propuestas sin respuesta del cliente y despachos
// entregados sin publicación). Cada ítem trae su acción ahí mismo: un paso se marca Hecho (con Deshacer) y ofrece
// "¿Qué sigue?" para dejar el próximo con fecha (se puede omitir); una pieza se cambia de fecha o abre su campaña; una
// propuesta copia su enlace (si se creó en esta sesión: la base guarda solo el hash) o se abre; un despacho abre su
// campaña. Lo que abre una campaña la deja con la fila marcada.
// S89: los recordatorios propios van en Vencido y Hoy (los de días anteriores y los de hoy) y en Recordatorios (los que
// vienen), con Hecho, Posponer y abrir su ficha; el chip "N pospuestos" deja ver solo los que se pospusieron.
// S96: "Para revisar" (piezas Por revisar de mis campañas con aprobación) y "Cambios pedidos" (las de los creadores que
// me tocan): "Revisar" o "Ver la pieza" abre el panel de la pieza (vistas/pieza.js) sin salir de Mi día.
// Un admin elige de quién ver el día ("Ver el día de", de equipo_asignable): la misma regla con otra persona (la RLS le
// deja ver todo).
// Lo puro es calculo/midia.js; lo que hay en memoria lo junta itemsDe (vistas/midia-resumen.js, que también pinta el
// número de la barra y la línea del Home). Lo único que se pide es esperando_cliente: al abrir la vista y cada 10
// minutos mientras está abierta. Los cambios en vivo, las tareas y las fechas repintan solos.
import { esc, fechaTxt } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { isoMas } from '../ui/fechas.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { copiarBtn } from '../ui/copiar.js';
import { enlaceReciente } from '../ui/enlace-publico.js';
import { esqLineas } from '../ui/esqueleto.js';
import { YO, T, esAdmin } from '../app/estado.js';
import { cuandoItem, queProximoPaso } from '../calculo/midia.js';
import { textoAviso } from '../calculo/avisos.js';
import { leerEsperando, crearPasos, borrarPaso } from '../datos/trabajo.js';
import { leerEquipo } from '../datos/responsables.js';
import { itemsDe, pintarCuentaMiDia } from './midia-resumen.js';
import { pasosLeidos, estadoPasos, cargarPasos, marcarTareaHecha, sumarPasos, quitarPasos } from './alertas.js';
import { abrirCampanaVista } from './campana.js';
import { moverFechaPieza } from './plan.js';
import { abrirPieza } from './pieza.js';
import { abrirPropuestaPorId } from './scouting.js';
import { abrir as abrirFicha } from './ficha.js';
import { contarPospuestos, pospuestoTxt, pospuestosTxt } from '../calculo/recordatorios.js';

const CADA_MS = 10 * 60 * 1000;   // esperando_cliente, con la vista abierta

/** @type {any[]} */ let ESP = [];
let espEstado = 'sin-leer';       // 'sin-leer' | 'leyendo' | 'ok' | 'error'
/** @type {ReturnType<typeof setInterval> | null} */ let mdReloj = null;
/** De quién es el día que se ve (un admin puede elegir a otra persona). @type {string | null} */ let QUIEN = null;
/** @type {{user_id: string, nombre: string}[] | null} */ let GENTE = null;
/** El paso recién hecho, para "¿Qué sigue?". @type {{pasoId: number, campanaId: string, paso: string, responsable: string | null} | null} */
let SIGUE = null;
let SIGUE_ERROR = '';
/** La pieza con "Mover fecha" abierto. @type {number | null} */ let MOVER = null;
/** S89: solo los recordatorios pospuestos (el chip de la cabecera). */ let SOLO_POSP = false;

const visible = () => !!$('vMiDia') && !$('vMiDia').classList.contains('oculto');
const mdQuienEs = () => QUIEN || YO.id || null;
const deOtra = () => !!QUIEN && QUIEN !== YO.id;
const mdNombre = id => GENTE?.find(m => m.user_id === id)?.nombre || 'otra persona';

const MD_TIPO = { paso: 'Tarea', pieza: 'Pieza', propuesta: 'Propuesta', despacho: 'Despacho', recordatorio: 'Recordatorio',
  revisar: 'Revisar', por_revisar: 'Borrador', cambios: 'Cambios' };

/* ---------- esperando_cliente ---------- */
const leerEsp = async () => {
  if (espEstado === 'leyendo') return;
  espEstado = 'leyendo';
  try { ESP = await leerEsperando(); espEstado = 'ok'; }
  catch { espEstado = 'error'; }
  if (visible()) mdPintar();
};
const mdProgramar = () => {
  if (mdReloj) return;
  mdReloj = setInterval(() => {
    if (!visible()) { if (mdReloj) clearInterval(mdReloj); mdReloj = null; return; }
    void leerEsp();
  }, CADA_MS);
};

/* ---------- el HTML ---------- */
const accionesDe = it => {
  const abrir = (sel, id) => `<button type="button" class="lnk" data-accion="md-abrir" data-camp="${esc(it.campanaId)}"
    data-marca="${sel}" data-id="${esc(id)}">Abrir campaña</button>`;
  if (it.tipo === 'paso') return `<button type="button" class="pbtn sec chico" data-accion="md-hecho" data-paso="${it.pasoId}"
    aria-label="Marcar como hecha: ${esc(it.titulo)}">Hecho</button>${abrir('paso', it.pasoId)}`;
  if (it.tipo === 'pieza') {
    const f = T.plan.find(x => x.id === it.planId);
    const abierto = MOVER === it.planId;
    return `${abierto ? `<label class="md-fecha"><span>Nueva fecha</span><input type="date" data-md-fecha="${it.planId}"
        value="${esc(f?.fecha || '')}" aria-label="Nueva fecha de ${esc(it.titulo)}"></label>`
      : `<button type="button" class="pbtn sec chico" data-accion="md-mover" data-plan="${it.planId}"
        aria-label="Mover la fecha de ${esc(it.titulo)}">Mover fecha</button>`}${abrir('plan', it.planId)}`;
  }
  if (it.tipo === 'propuesta') {
    const url = enlaceReciente({ tipo: 'lista', propuestaId: Number(it.propuestaId) });
    return `${url ? `<button type="button" class="pbtn sec chico" data-accion="md-copiar" data-prop="${esc(it.propuestaId)}">Copiar enlace</button>` : ''}
      <button type="button" class="lnk" data-accion="md-prop" data-prop="${esc(it.propuestaId)}">Abrir propuesta</button>`;
  }
  // S96: la aprobación abre el panel de la pieza ahí mismo
  if (it.tipo === 'por_revisar' || it.tipo === 'cambios') return `<button type="button" class="pbtn sec chico" data-accion="md-pieza"
    data-plan="${it.planId}" aria-haspopup="dialog" aria-label="${it.tipo === 'por_revisar' ? 'Revisar' : 'Ver'} el ${esc(it.titulo)}">${
    it.tipo === 'por_revisar' ? 'Revisar' : 'Ver la pieza'}</button>${abrir('plan', it.planId)}`;
  if (it.tipo === 'despacho' || it.tipo === 'revisar') return abrir('creador', it.personaId);   // S94: revisar, el post del cruce
  // S89: Hecho y Posponer (vistas/recordatorios.js) y abrir su ficha
  if (it.tipo === 'recordatorio') return `<button type="button" class="pbtn sec chico" data-accion="rec-hecho"
      data-rec="${esc(it.recordatorioId)}" aria-label="Marcar como hecho: ${esc(it.titulo)}">Hecho</button>
    <button type="button" class="pbtn sec chico" data-accion="rec-posponer" data-rec="${esc(it.recordatorioId)}" aria-haspopup="dialog"
      aria-label="Posponer: ${esc(it.titulo)}">Posponer <span aria-hidden="true">▾</span></button>
    <button type="button" class="lnk" data-accion="md-ficha" data-tipo="${esc(it.ficha?.tipo)}" data-id="${esc(it.ficha?.id)}">${
      it.ficha?.tipo === 'persona' ? 'Abrir ficha' : it.ficha?.tipo === 'campana' ? 'Abrir campaña' : 'Abrir propuesta'}</button>`;
  return '';
};

const itemHTML = it => `<li class="md-it md-${it.tipo}${it.dias < 0 && (it.tipo === 'paso' || it.tipo === 'pieza' || it.tipo === 'recordatorio') ? ' vencido' : ''}"
    data-md-item="${esc(it.id)}">
    <span class="md-tipo">${MD_TIPO[it.tipo] || ''}</span>
    <div class="md-txt"><span class="md-tit">${esc(it.titulo)}</span>
      <span class="md-det">${it.donde ? `${esc(it.donde)} · ` : ''}<span class="md-cuando" title="${esc(fechaTxt(it.fecha))}">${esc(cuandoItem(it))}</span>${
        it.pospuesto ? ` · <span class="md-posp">${esc(pospuestoTxt(it.pospuesto))}</span>` : ''}</span></div>
    <div class="md-acc">${accionesDe(it)}</div>
  </li>`;

const mdGrupoHTML = (clave, titulo, items, vacio, extra = '') => `<section class="md-grupo md-g-${clave}" aria-labelledby="mdTit-${clave}">
    <div class="md-cab"><h2 id="mdTit-${clave}">${titulo}</h2>${items.length ? `<span class="md-n">${items.length}</span>` : ''}</div>
    ${extra}
    ${items.length ? `<ul class="md-lista">${items.map(itemHTML).join('')}</ul>` : (vacio ? `<p class="md-nada">${vacio}</p>` : '')}
  </section>`;

/**
 * "¿Qué sigue?" con lo que ya estaba escrito (`escrito`): la vista se repinta con cada cambio de pasos, piezas o
 * recordatorios (también de otras personas) y el campo volvía vacío; "Agregar paso" decía "Escribe qué sigue" (E2E s88
 * 88.2 con la suite en paralelo).
 * @param {{paso: string, pasoId?: any} | null} sigue @param {string} error @param {{paso?: string, vence?: string}} [escrito]
 */
export const sigueFormHTML = (sigue, error, escrito = {}) => !sigue ? '' : `<form class="md-sigue" id="mdSigue" data-sigue="${esc(String(sigue.pasoId ?? ''))}" aria-labelledby="mdSigueTit">
    <p class="md-sigue-tit" id="mdSigueTit">Listo: <b>${esc(sigue.paso)}</b>. ¿Qué sigue? <span>(opcional)</span></p>
    <div class="md-sigue-campos">
      <label class="md-sigue-paso"><span>Próximo paso</span><input name="paso" id="mdSiguePaso" maxlength="200" autocomplete="off"
        value="${esc(escrito.paso || '')}"
        placeholder="Por ejemplo, revisar el borrador"${error ? ' aria-invalid="true" aria-describedby="mdSigueErr"' : ''}></label>
      <label class="md-sigue-vence"><span>Para cuándo</span><input type="date" name="vence" value="${esc(escrito.vence || isoMas(1))}"></label>
      <button type="submit" class="pbtn chico">Agregar paso</button>
      <button type="button" class="lnk" data-accion="md-sigue-no">Omitir</button>
    </div>
    ${error ? `<p class="md-sigue-err" id="mdSigueErr" role="alert">${esc(error)}</p>` : ''}
  </form>`;
const sigueHTML = () => {
  // lo escrito en el formulario que está a la vista (si es el mismo "¿Qué sigue?") se conserva al repintar
  const f = /** @type {HTMLFormElement | null} */ (document.getElementById('mdSigue'));
  const escrito = SIGUE && f && f.dataset.sigue === String(SIGUE.pasoId ?? '') ? { paso: String(new FormData(f).get('paso') || ''), vence: String(new FormData(f).get('vence') || '') } : {};
  return sigueFormHTML(SIGUE, SIGUE_ERROR, escrito);
};

const quienHTML = () => {
  if (!esAdmin()) return '';
  const gente = (GENTE || []).filter(m => m.user_id !== YO.id);
  return `<label class="md-quien"><span>Ver el día de</span><select id="mdQuienSel" data-md-quien>
      <option value="">${esc(YO.nombre ? `${YO.nombre} (tú)` : 'Tú')}</option>
      ${gente.map(m => `<option value="${esc(m.user_id)}"${m.user_id === QUIEN ? ' selected' : ''}>${esc(m.nombre)}</option>`).join('')}
    </select></label>`;
};

const mdPintar = (foco = null) => {
  const el = $('mdCuerpo'); if (!el || !visible()) return;
  const a = document.activeElement;
  const volver = foco || (a instanceof HTMLElement && el.contains(a) ? mdSelectorDe(a) : null);
  const q = $('mdQuien'); if (q && esAdmin() && !q.querySelector('select')) q.innerHTML = quienHTML();
  const sub = $('mdSub');
  if (sub) sub.textContent = deOtra() ? `Lo que le toca a ${mdNombre(QUIEN)}: lo vencido, lo de hoy, lo de esta semana y lo que espera respuesta.`
    : 'Lo que te toca: lo vencido, lo de hoy, lo de esta semana y lo que espera respuesta.';
  // si deshicieron el "Hecho" (o alguien lo desmarcó), ya no hay qué seguir
  if (SIGUE && !pasosLeidos().find(x => x.id === SIGUE?.pasoId)?.hecho_at) { SIGUE = null; SIGUE_ERROR = ''; }
  const r = itemsDe(mdQuienEs(), ESP);
  const est = estadoPasos();
  const avisoPasos = est === 'error'
    ? `<p class="md-aviso" role="alert">No se pudieron leer las tareas a mano. <button type="button" class="lnk" data-accion="alertas-reintentar">Reintentar</button></p>`
    : est !== 'ok' ? '<p class="md-aviso">Leyendo las tareas a mano…</p>' : '';
  const avisoEsp = espEstado === 'error'
    ? `<p class="md-aviso" role="alert">No se pudo ver qué propuestas esperan al cliente. <button type="button" class="lnk" data-accion="md-esp-reintentar">Reintentar</button></p>`
    : espEstado !== 'ok' ? '<p class="md-aviso">Revisando las propuestas enviadas…</p>' : '';
  const nada = !r.vencido.length && !r.hoy.length;
  // S89: el chip "N pospuestos" (solo en mi día: los recordatorios son de cada uno) y su filtro
  const recs = [...r.vencido, ...r.hoy, ...r.recordatorios].filter(x => x.tipo === 'recordatorio');
  const nPosp = deOtra() ? 0 : contarPospuestos(T.recordatorios || []);
  if (!nPosp) SOLO_POSP = false;
  const chip = nPosp ? `<div class="md-filtros"><button type="button" class="md-chip" data-accion="md-pospuestos" id="mdPospuestos"
      aria-pressed="${SOLO_POSP}">${esc(pospuestosTxt(nPosp))}</button>${SOLO_POSP
      ? '<button type="button" class="lnk" data-accion="md-pospuestos-no">Ver todo</button>' : ''}</div>` : '';
  if (SOLO_POSP) {
    const posp = recs.filter(x => (x.pospuesto || 0) >= 1);
    el.innerHTML = `${chip}${mdGrupoHTML('pospuestos', 'Recordatorios pospuestos', posp, 'Ninguno pospuesto.')}`;
    if (volver) /** @type {HTMLElement | null} */ (el.querySelector(volver) || $('mdPospuestos') || $('mdTit'))?.focus({ preventScroll: true });
    return;
  }
  el.innerHTML = `${chip}${sigueHTML()}${avisoPasos}
    ${nada ? `<p class="md-vacio" role="status">Nada vencido ni para hoy.${r.proximos.length ? ' Esto es lo que viene:' : ''}</p>` : `
      ${mdGrupoHTML('vencido', 'Vencido', r.vencido, '')}
      ${mdGrupoHTML('hoy', 'Hoy', r.hoy, 'Nada para hoy.')}`}
    ${mdGrupoHTML('proximos', 'Próximos 7 días', r.proximos, 'Nada en los próximos 7 días.')}
    ${r.revisar.length ? mdGrupoHTML('revisar', 'Para revisar', r.revisar, '') : ''}
    ${r.cambios.length ? mdGrupoHTML('cambios', 'Cambios pedidos', r.cambios, '') : ''}
    ${mdGrupoHTML('esperando', 'Esperando a otros', r.esperando, espEstado === 'ok' ? (deOtra() ? 'Nadie le debe una respuesta.' : 'Nadie te debe una respuesta.') : '', avisoEsp)}
    ${r.recordatorios.length ? mdGrupoHTML('recordatorios', 'Recordatorios', r.recordatorios, '') : ''}`;
  if (volver) /** @type {HTMLElement | null} */ (el.querySelector(volver) || $('mdTit'))?.focus({ preventScroll: true });
};
// para devolver el foco al mismo control después de repintar
const mdSelectorDe = a => {
  if (a.id) return `#${CSS.escape(a.id)}`;
  const d = /** @type {HTMLElement} */ (a).dataset;
  if (d.accion && (d.paso || d.plan || d.prop || d.id || d.rec)) {
    const [k, v] = d.paso ? ['paso', d.paso] : d.plan ? ['plan', d.plan] : d.prop ? ['prop', d.prop] : d.rec ? ['rec', d.rec] : ['id', d.id];
    return `[data-accion="${d.accion}"][data-${k}="${CSS.escape(v || '')}"]`;
  }
  if (d.mdFecha) return `[data-md-fecha="${CSS.escape(d.mdFecha)}"]`;
  return null;
};

/** Pinta la vista (main.js la llama al entrar). */
export const pintarMiDia = () => {
  const el = $('mdCuerpo'); if (!el) return;
  if (!YO.id) { el.innerHTML = esqLineas({ que: 'Leyendo tu día…', lineas: 4 }); return; }
  if (esAdmin() && !GENTE) leerEquipo().then(l => { GENTE = l; const q = $('mdQuien'); if (q) q.innerHTML = quienHTML(); }, () => {});
  if (estadoPasos() === 'sin-leer') void cargarPasos();
  mdPintar();
  void leerEsp();     // al abrir, siempre al día (y después cada 10 minutos)
  mdProgramar();
};

/* ---------- abrir en contexto ---------- */
const MARCAS = {
  paso: id => `#cvTareas input[data-paso-cv="${CSS.escape(id)}"]`,
  plan: id => `#cvPlan [data-plan="${CSS.escape(id)}"]`,
  creador: id => `#vCampana tr[data-pid="${CSS.escape(id)}"]`,
};
/**
 * Abre la campaña y deja a la vista, marcada, la fila de la tarea, la pieza o el creador. La vista de la campaña se
 * vuelve a pintar sola cuando llegan sus publicaciones o sus tareas: si la fila marcada se reemplazó, se vuelve a
 * marcar (unas veces, durante el primer segundo) y el foco va a ella si nadie lo movió.
 */
const abrirEnCampana = async (cid, marca, id) => {
  sfx('nav');
  await abrirCampanaVista(cid);
  const sel = MARCAS[marca]?.(id);
  if (!sel) return;
  const marcar = primera => {
    if (document.querySelector('#vCampana .md-marcada')) return;
    const nodo = /** @type {HTMLElement | null} */ (document.querySelector(sel));
    const fila = /** @type {HTMLElement | null} */ (nodo?.closest('li, tr') || nodo);
    if (!fila) return;
    fila.classList.add('md-marcada');
    const a = document.activeElement;
    if (primera) fila.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (primera || !a || a === document.body || a.id === 'cvTit') {
      const foco = /** @type {HTMLElement} */ (fila.querySelector('input, button') || fila);
      if (foco === fila && !fila.hasAttribute('tabindex')) fila.setAttribute('tabindex', '-1');
      foco.focus({ preventScroll: !primera });
    }
    setTimeout(() => fila.classList.remove('md-marcada'), 4000);
  };
  marcar(true);
  [150, 400, 900].forEach(ms => setTimeout(() => marcar(false), ms));
};

/* ---------- ¿Qué sigue? ---------- */
const agregarSiguiente = async form => {
  if (!SIGUE) return;
  const datos = new FormData(form);
  const texto = String(datos.get('paso') || '').trim();
  const vence = String(datos.get('vence') || '') || null;
  if (!texto) { SIGUE_ERROR = 'Escribe qué sigue, u omítelo.'; mdPintar('#mdSiguePaso'); return; }
  const { campanaId, responsable } = SIGUE;
  const boton = /** @type {HTMLButtonElement | null} */ (form.querySelector('button[type="submit"]'));
  if (boton) { boton.disabled = true; boton.textContent = 'Agregando…'; }
  const r = await guardando(crearPasos(campanaId, [{ paso: texto, vence, responsable }]), 'el paso', { id: campanaId });
  if (!r.ok) { sfx('nada'); if (boton) { boton.disabled = false; boton.textContent = 'Agregar paso'; } return; }
  SIGUE = null; SIGUE_ERROR = '';
  sumarPasos(r.valor);
  sfx('mas');
  const nuevo = r.valor[0];
  avisar(textoAviso('proximo-paso', texto), { que: queProximoPaso(texto), deshacer: async () => {
    const r2 = await guardando(borrarPaso(nuevo.id), 'el paso', { id: nuevo.id });
    if (!r2.ok) return false;
    quitarPasos([nuevo.id]);
    return true;
  } });
  mdPintar('#mdTit');
};

/** Los clics y cambios de la vista. Se llama una vez, al llegar el código de la vista. */
export const montarMiDia = () => {
  acciones({
    'md-hecho': async el => {
      const id = Number(el.dataset.paso);
      const p = pasosLeidos().find(x => x.id === id); if (!p) return;
      const hecho = await marcarTareaHecha(id);
      if (!hecho) return;
      SIGUE = { pasoId: id, campanaId: p.campana_id, paso: p.paso, responsable: p.responsable ?? null }; SIGUE_ERROR = '';
      mdPintar('#mdSiguePaso');
    },
    'md-sigue-no': () => { sfx('menos'); SIGUE = null; SIGUE_ERROR = ''; mdPintar('#mdTit'); },
    'md-mover': el => { sfx('click'); MOVER = Number(el.dataset.plan); mdPintar(`[data-md-fecha="${CSS.escape(el.dataset.plan || '')}"]`); },
    'md-pieza': el => abrirPieza(Number(el.dataset.plan)),
    'md-abrir': el => abrirEnCampana(el.dataset.camp || '', el.dataset.marca || '', el.dataset.id || ''),
    'md-prop': async el => { sfx('nav'); await abrirPropuestaPorId(el.dataset.prop); },
    'md-copiar': el => {
      const url = enlaceReciente({ tipo: 'lista', propuestaId: Number(el.dataset.prop) });
      if (url) void copiarBtn(el, url);
    },
    // S89: el chip de los pospuestos y abrir la ficha de un recordatorio
    'md-pospuestos': () => { sfx('tick'); SOLO_POSP = !SOLO_POSP; mdPintar('#mdPospuestos'); },
    'md-pospuestos-no': () => { sfx('tick'); SOLO_POSP = false; mdPintar('#mdPospuestos'); },
    'md-ficha': async el => {
      const { tipo, id = '' } = el.dataset;
      sfx('nav');
      if (tipo === 'persona') { abrirFicha(id); return; }
      if (tipo === 'campana') { await abrirCampanaVista(id); return; }
      await abrirPropuestaPorId(id);
    },
    'md-esp-reintentar': () => { sfx('click'); espEstado = 'sin-leer'; void leerEsp(); mdPintar(); },
  });
  const vista = $('vMiDia');
  vista.addEventListener('change', e => {
    const t = e.target;
    if (t instanceof HTMLSelectElement && t.matches('[data-md-quien]')) {
      QUIEN = t.value || null; MOVER = null; SIGUE = null; sfx('tick'); mdPintar('#mdQuienSel');
    } else if (t instanceof HTMLInputElement && t.matches('[data-md-fecha]')) {
      const id = Number(t.dataset.mdFecha), f = T.plan.find(x => x.id === id);
      const r = itemsDe(mdQuienEs(), ESP);   // el creador, para nombrar el Deshacer
      const it = [...r.vencido, ...r.hoy, ...r.proximos].find(x => x.planId === id);
      MOVER = null;
      if (f && t.value && t.value !== f.fecha) void moverFechaPieza(id, t.value, it?.usuario);
      else mdPintar(`[data-accion="md-mover"][data-plan="${id}"]`);
    }
  });
  vista.addEventListener('submit', e => {
    const t = e.target;
    if (!(t instanceof HTMLFormElement) || t.id !== 'mdSigue') return;
    e.preventDefault();
    void agregarSiguiente(t);
  });
  vista.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (MOVER != null) { e.preventDefault(); const id = MOVER; MOVER = null; mdPintar(`[data-accion="md-mover"][data-plan="${id}"]`); }
    else if (SIGUE) { e.preventDefault(); SIGUE = null; SIGUE_ERROR = ''; mdPintar('#mdTit'); }
  });
  // lo que cambia por fuera (cambios en vivo, tareas, fechas de piezas) y al volver a la pestaña (puede ser otro día)
  ['radar:datos', 'radar:pasos', 'radar:plan', 'radar:recordatorios'].forEach(ev => document.addEventListener(ev, () => { mdPintar(); }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !visible()) return;
    mdPintar(); void leerEsp(); pintarCuentaMiDia();
  });
};
