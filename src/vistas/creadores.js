// Creadores: el buscador, las etiquetas y los filtros, la grilla de plantillas (o la lista) y el
// paginador. La plantilla (carta) y sus insignias (badges) viven acá y las usan también el Home y
// la ficha.
import { esc, urlSegura, sinAc, nf, kf, pf, p0, clp, clpk, erHtml } from '../ui/formato.js';
import { $, ponerHTML, olvidarHTML } from '../ui/dom.js';
import { imgFoto } from '../ui/fotos.js';
import { RED, logo, usoRed } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { tend } from '../ui/tendencias.js';
import { cargar } from '../ui/cargar.js';
import { acciones } from '../ui/acciones.js';
import { esB } from '../ui/version.js';
import { leerCampoNum } from '../ui/campos-num.js';
import { irA } from '../ui/navegacion.js';
import { TRAMO_ORDEN, TRAMO_LBL, rangoTramo, rangoDeTramos } from '../calculo/personas.js';
import { engPor100, engPor1000, promedioUltimas } from '../calculo/plantilla.js';
import { erImposible, porQueErImposible, ER_A_REVISAR } from '../calculo/engagement.js';
import { serializarFiltros, aplicarFiltros, hayFiltros, mismosFiltros, validarNombre, resumenFiltros, categoriaComoRango,
  ordenarGuardados, NOMBRE_MAX } from '../calculo/filtros.js';
import { P, PID, F, erRank, todasCampanas } from '../estado.js';
import { frescuraPerfil, fechaExport } from '../calculo/frescura.js';
import { hoyISO } from '../ui/fechas.js';
import { registrar } from '../datos/actividad.js';
import { leerFiltrosGuardados, guardarFiltro, renombrarFiltro, borrarFiltro } from '../datos/filtros.js';
import { guardando } from '../ui/guardado.js';
import { barra, esqueleto, errorBloque, marcarBien } from '../ui/esqueleto.js';
import { avisar } from '../ui/avisos.js';
import { textoAviso } from '../calculo/avisos.js';
import { abrir } from './ficha.js';
import { cmpChip } from './duelo.js';
import { persDe } from './alta-editor.js';
import { SEL } from './campanas.js';
import { sumarSeleccion, restarSeleccion, estadoPagina, idsEnDestino, sinLosQueYaEstan, textoLote } from '../calculo/lote.js';
import { guardarPropuesta, leerPropuesta } from '../datos/trabajo.js';
import { montarSeleccion, casillaSel } from '../ui/seleccion.js';
import { montarBarraLote, loteACampana } from './lote.js';
import { scPropuestas, scGuardarYa, scSiAbiertaRecargar } from './scouting.js';
import { abrirCampanaVista } from './campana.js';

/* ================= LA PLANTILLA ================= */
// Las etiquetas de la plantilla van como siglas (A las muestra así); data-b trae la palabra que muestra B.
const ETQ_B = {'ENG':'Eng.', 'ENG·D':'Eng. decl.', 'LIKES':'Likes', 'COM':'Coment.', 'MUJ':'Mujeres', 'CHILE':'Chile', 'EMV':'EMV'};
// Un número con un decimal, como lo escribe el país: 3,2. Sin dato, la raya.
const d1 = n => n == null ? '—' : n.toLocaleString('es-CL', {minimumFractionDigits:1, maximumFractionDigits:1});
// Las seis medidas de A: engagement, likes y comentarios promedio por publicación; mujeres, Chile y EMV.
const statsA = (p, s) =>
  `<ul>${s(pf(p.er) + (p.er != null && !p.erOk ? '*' : ''), p.er_decl ? 'ENG·D' : 'ENG')}${s(kf(p.likes || null), 'LIKES')}${s(kf(p.coms || null), 'COM')}</ul>
        <span class="vsep"></span>
        <ul>${s(p0(p.muj), 'MUJ')}${s(p0(p.chl), 'CHILE')}${s(clpk(p.emv_hist), 'EMV')}</ul>`;
// Las de B (S34, PRD v2 §5): el engagement por cada 100 y por cada 1.000 seguidores, y los likes y
// comentarios promedio de sus últimas 5 piezas con nosotros (las de la tabla `piezas`; sin piezas, la raya).
const statsB = (p, s) => {
  const u = promedioUltimas(p.top_posts, 5);
  const con = u.n ? `sus últimas ${u.n === 1 ? 'pieza' : u.n + ' piezas'} con nosotros` : 'sin piezas con nosotros todavía';
  const decl = p.er_decl ? ' (declarado)' : '';
  // el mismo asterisco de A: un engagement sobre el tope de confiabilidad se mira con lupa
  const lupa = p.er != null && !p.erOk ? '*' : '';
  // mejoras (er-imposible-a-revisar): uno de 100 % o más no es una cifra: "a revisar", y el porqué al pasar el mouse
  const raro = erImposible(p.er);
  const revisar = `<span class="er-revisar">${ER_A_REVISAR}</span>`, porque = raro ? porQueErImposible(pf(p.er)) : '';
  return `<ul>${s(raro ? revisar : d1(engPor100(p)) + lupa, 'Eng/100',
    raro ? porque : `interacciones por cada 100 seguidores${decl}${lupa ? ' · sobre el tope: mirar con lupa' : ''}`)}${
    s(raro ? revisar : d1(engPor1000(p)) + lupa, 'Eng/1000', raro ? porque : `interacciones por cada 1.000 seguidores${decl}`)}${
    s(kf(u.likes), 'Likes collab', `likes promedio de ${con}`)}${s(kf(u.coms), 'Coment. collab', `comentarios promedio de ${con}`)}</ul>
        <span class="vsep"></span>
        <ul>${s(p0(p.muj), 'MUJ')}${s(p0(p.chl), 'CHILE')}${s(clpk(p.emv_hist), 'EMV')}</ul>`;
};
/**
 * La plantilla de una persona. `accion` es lo que hace el clic (por defecto abre la ficha; el modo
 * "armar campaña" de B la marca).
 * @param {object} p
 * @param {{accion?: string}} [op]
 */
export const carta = (p, {accion = 'ficha'} = {}) => {
  const s = (b,l,t) => `<li${t ? ` title="${esc(t)}"` : ''}><b>${b}</b><span data-b="${esc(ETQ_B[l] || l)}">${esc(l)}</span></li>`;
  const ci = p.ciudades?.[0];
  return `<div class="carta t-${p.tier}" data-accion="${esc(accion)}" data-id="${esc(p.id)}" role="button" tabindex="0"
    aria-label="Plantilla de ${esc(p.u)}">
    <div class="cbg"></div>
    <div class="cin">
      <div class="ctop">
        <div class="cizq">
          <div class="credes">${p.cuentas.map(c => c.link
            ? `<a href="${esc(urlSegura(c.link))}" target="_blank" rel="noopener" title="${esc(RED[c.red]||c.red)}"
                 data-accion="red" aria-label="Abrir ${esc(RED[c.red]||c.red)}">
                 <svg viewBox="0 0 24 24">${usoRed(c.red)}</svg></a>`
            : `<span title="${esc(RED[c.red]||c.red)}"><svg viewBox="0 0 24 24">${usoRed(c.red)}</svg></span>`
            ).join('')}</div>
          <span class="cdiv"></span>
          <span class="cseg">${kf(p.seg)}</span>
          ${(() => { const t = tend(p,'seg'); return t ? `<span class="ctend ${t.v>=0?'up':'dn'}"
            title="${t.demo ? 'variación de demostración' : 'variación real'}">${
            t.v>=0?'▲':'▼'} ${pf(Math.abs(t.v),1)}</span>` : ''; })()}
          <span class="ctramo">${esc((TRAMO_LBL[p.tramo]||'').toUpperCase())}</span>
        </div>
        <div class="cfoto"><div class="ranura">
          ${p.foto ? imgFoto(p)
            : `<span class="ini">${esc(p.ini)}</span><span class="sf">sin foto</span>`}
        </div></div>
      </div>
      <div class="cnom">
        ${p.nom ? `<div class="real${p.nom.trim().toLowerCase() === String(p.u || '').trim().toLowerCase() ? ' repite' : ''}">${esc(p.nom)}</div>` : ''}
        <div class="h">${esc(p.u || '—')}</div>
        <div class="rule"></div>
      </div>
      <div class="cstats">
        ${esB() ? statsB(p, s) : statsA(p, s)}
      </div>
      <div class="cpie"><div class="rule"></div><div class="txt">${
        ci && ci[0] ? esc(ci[0]) + (ci[1] != null ? ' ' + p0(ci[1]) : '')
        : p.comuna ? esc(p.comuna)
        : p.edad_top ? esc(p.edad_top)
        : p.contacto?.nicho ? esc(p.contacto.nicho) : '—'
      }</div></div>
    </div>
  </div>`;
};
export const badges = p => {
  const b = [];
  if (p.activado) b.push(`<span class="bdg g">${p.n_camp > 1 ? p.n_camp+' campañas' : 'ya trabajó'}</span>`);
  else if (p.invitada) b.push('<span class="bdg">invitada</span>');
  if (p.ficha_envio) b.push('<span class="bdg" data-b="con ficha">ficha ✓</span>');
  if (p.sc) b.push('<span class="bdg w">solo ficha</span>');
  const pe = persDe(p.id).slice(0,3);
  return `<div class="cbadges">${b.join('')}${cmpChip(p)}</div>` +
    (pe.length ? `<div class="cpers">${pe.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '');
};

/* ================= BÚSQUEDA ================= */
// ciudadesTop y las etiquetas (ETQ) se calculan al importar el módulo, con la base
// recién fundida: antes de que entren los manuales, como cuando todo estaba en main.js.
export const ciudadesTop = Object.entries(P.reduce((a,p) => {
  const c = p.ciudades?.[0]?.[0]; if (c) a[c] = (a[c]||0)+1; return a; }, {}))
  .sort((a,b) => b[1]-a[1]).map(x => x[0]);
const ETQ = [
  ...Object.keys(RED).filter(r => P.some(p => p.redes.includes(r)))
      .map(r => ({t:'red', v:r, l:RED[r], ico:1})),
  {sep:1},
  ...TRAMO_ORDEN.filter(k => P.some(p => p.tramo === k)).map(k => ({t:'tramo', v:k, l:TRAMO_LBL[k]})),
  {sep:1},
  {t:'flag', v:'act', l:'Ya trabajó con nosotros'},
  {t:'flag', v:'nuevo', l:'Nunca activado'},
  {t:'flag', v:'ficha', l:'Listos para despachar'},
];
// En B (S34) no están las tres etiquetas de flag: el equipo no las usa acá (los mismos filtros siguen en
// Campañas y Despacho). Desde el 2026-11-17 tampoco las de tramo: la categoría en B es una sola fila, los atajos
// del rango de seguidores (Nano, Micro, Macro, Celebrity), con los mismos cortes de tramoDe; antes las dos filas
// filtraban a la vez y se contradecían. Las etiquetas se pintan en cada render, pero solo se reescriben si la versión
// (A o B) cambió desde la última vez: así el cambio A ↔ B las actualiza y una tecla no las toca.
const etiquetas = () => {
  const b = esB();
  const lista = b ? ETQ.filter(e => e.t !== 'flag' && e.t !== 'tramo') : ETQ;
  // sin separador colgando al final
  return lista.filter((e, i) => !(e.sep && (i === lista.length - 1 || lista[i + 1]?.sep)));
};
const pintarTags = () => {
  const cont = $('tags'), modo = esB() ? 'b' : 'a';
  if (cont.dataset.modo === modo) return;
  cont.dataset.modo = modo;
  if (modo === 'b' && F.flag.size) F.flag.clear();   // un flag activo no puede quedar filtrando sin su botón
  cont.innerHTML = etiquetas().map(e => e.sep ? '<span class="tsep"></span>' :
    `<button class="tag" aria-pressed="false" data-t="${e.t}" data-v="${esc(e.v)}">
    ${e.ico ? logo(e.v) : ''}${esc(e.l)}</button>`).join('');
  cont.querySelectorAll('.tag').forEach(b => b.onclick = () => {
    const set = F[b.dataset.t], v = b.dataset.v, on = b.getAttribute('aria-pressed') === 'true';
    b.setAttribute('aria-pressed', String(!on)); on ? set.delete(v) : set.add(v);
    PAG = 1;
    if (!on && b.dataset.t === 'flag') {
      const otro = v === 'act' ? 'nuevo' : v === 'nuevo' ? 'act' : null;
      if (otro && set.has(otro)) { set.delete(otro);
        document.querySelector(`.tag[data-v="${otro}"]`).setAttribute('aria-pressed','false'); }
    }
    render();
  });
  sincronizarTags();
};
// Deja los botones de etiqueta como están los filtros (los pone Kal con "Llévame ahí").
export const sincronizarTags = () => document.querySelectorAll('#tags .tag').forEach(b =>
  b.setAttribute('aria-pressed', String(!!(F[b.dataset.t] && F[b.dataset.t].has(b.dataset.v)))));
// El atajo del rango de seguidores queda apretado cuando el rango es justo el de su tramo.
const pintarAtajos = () => document.querySelectorAll('#fSeg [data-tramo]').forEach(b => {
  const r = rangoTramo(/** @type {any} */ (b.dataset.tramo));
  b.setAttribute('aria-pressed', String(F.segDesde === r.desde && F.segHasta === r.hasta));
});
// En B la categoría es el rango (2026-11-17): un tramo que llegó a F por otro lado (el inventario de Estadística, una
// etiqueta apretada en A antes de pasar a B) se vuelve su rango, con los campos y el atajo a la vista. Si ya había un
// rango, manda ese. Nunca queda un tramo filtrando sin su botón.
const tramoComoRango = () => {
  if (!esB() || !F.tramo.size) return;
  const r = F.segDesde == null && F.segHasta == null ? rangoDeTramos(F.tramo) : null;
  F.tramo.clear();
  if (r) { F.segDesde = r.desde; F.segHasta = r.hasta; }
  $('fSegDesde').value = F.segDesde ?? ''; $('fSegHasta').value = F.segHasta ?? '';
  pintarAtajos();
};
// El texto donde busca el buscador se arma UNA vez por persona y queda guardado en p._txt:
// normalizar las 6.504 en cada tecla costaba más que pintar los resultados. Se borra cuando la
// plantilla cambia (el editor) y se vuelve a armar en la búsqueda siguiente.
const txtBusca = p => p._txt != null ? p._txt : (p._txt = sinAc([p.u, p.nom,
  p.cuentas.map(c=>c.u).join(' '),
  (p.ciudades||[]).map(c=>c&&c[0]).join(' '), (p.paises||[]).map(c=>c&&c[0]).join(' '),
  p.labels, p.id, TRAMO_LBL[p.tramo], p.redes.map(r=>RED[r]).join(' '),
  p.comuna, p.contacto?.nicho].join(' ')));
export const filtrar = () => {
  // la consulta se normaliza una vez por búsqueda, no una vez por persona
  const pal = F.q ? sinAc(F.q).split(/\s+/) : null;
  return P.filter(p => {
    if (pal) {
      const t = txtBusca(p);
      if (!pal.every(w => t.includes(w))) return false;
    }
    if (F.red.size    && !p.redes.some(r => F.red.has(r))) return false;
    if (F.tramo.size  && !F.tramo.has(p.tramo)) return false;
    if (F.comunaSel && p.comuna !== F.comunaSel) return false;
    if (F.nichoSel && (p.contacto?.nicho || '') !== F.nichoSel) return false;
    if (F.flag.has('act')   && !p.activado) return false;
    if (F.flag.has('nuevo') && p.activado) return false;
    if (F.flag.has('ficha') && !p.ficha_envio) return false;
    // el rango de seguidores (S34, B): los dos topes van incluidos
    if (F.segDesde != null && (p.seg || 0) < F.segDesde) return false;
    if (F.segHasta != null && (p.seg || 0) > F.segHasta) return false;
    return true;
  });
};
const ORD = {seg:p=>-(p.seg??-1), er:p=>-erRank(p), emv:p=>-(p.emv_hist??-1), muj:p=>-(p.muj??-1)};
const grid = document.getElementById('grid'), lbody = document.getElementById('lbody');
let ULT = [], ULT_N = 1;
// Con miles de plantillas, dibujarlas todas de una vez congela el navegador: se pagina de a 40.
const POR_PAGINA = 40;
let PAG = 1;

/* ---------- armar una campaña desde la búsqueda (S34, solo en B) ----------
   "Crear campaña" en la barra de resultados pasa la grilla a modo selección: cada plantilla lleva una
   casilla y el clic la marca en vez de abrir la ficha. Una barra fija dice cuántos van y lleva a Crear
   campaña con ellos ya invitados, por el mismo SEL que usa esa vista. */
let ARMANDO = false;
const ELEGIDOS = new Set();
// S68: "Agregar creadores" desde la vista de una campaña abre este mismo modo con la campaña ya elegida (DESTINO):
// la barra dice a cuál van y el botón los agrega ahí (como "Agregar a campaña…" del lote de S43) y vuelve a la campaña.
let DESTINO = null;
let armarMsg = '';
// S84: al agregar a una campaña, "Ocultar los que ya están en esta campaña" viene marcado (F.ocultarEn de S83); al
// salir vuelve el filtro que había antes.
/** @type {typeof F.ocultarEn | undefined} */ let OCULTAR_ANTES;
const destinoCamp = () => DESTINO ? todasCampanas().find(c => String(c.id) === DESTINO) || null : null;
const armando = () => ARMANDO && esB();
const casilla = p => `<button class="celegir" type="button" role="checkbox" data-accion="elegir" data-id="${esc(p.id)}"
    aria-checked="${ELEGIDOS.has(p.id)}" aria-label="Elegir a ${esc(p.u)} para la campaña"></button>`;
const pintarArmar = () => {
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
const armarToggle = () => {
  ARMANDO = !ARMANDO;
  if (!ARMANDO) {
    ELEGIDOS.clear(); DESTINO = null; armarMsg = '';
    if (OCULTAR_ANTES !== undefined) { F.ocultarEn = OCULTAR_ANTES; OCULTAR_ANTES = undefined; }
  }
  sfx(ARMANDO ? 'mas' : 'menos');
  render();
};
const elegir = id => {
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
const armarCrear = async () => {
  if (!ELEGIDOS.size) return;
  if (DESTINO) { await armarAgregar(); return; }
  ELEGIDOS.forEach(id => { if (!SEL.has(id)) SEL.set(id, 1); });
  ELEGIDOS.clear(); ARMANDO = false;
  render();
  irA('camp');
};

/**
 * S68: Creadores en modo "armar campaña" para agregar gente a una campaña que ya existe (en grilla, con las casillas).
 * @param {string} id la campaña
 */
export const armarEnCampana = async id => {
  if (!esB()) return;
  ARMANDO = true; DESTINO = String(id); armarMsg = ''; ELEGIDOS.clear();
  if (OCULTAR_ANTES === undefined) OCULTAR_ANTES = F.ocultarEn;
  const dest = destinoCamp();
  F.ocultarEn = dest ? { tipo: 'campana', id: String(dest.id), nombre: dest.nombre || '' } : F.ocultarEn;
  PAG = 1;
  const bl = $('bLista');
  if (bl.getAttribute('aria-pressed') === 'true') { bl.setAttribute('aria-pressed', 'false'); bl.textContent = 'Vista lista'; }
  await irA('busca');
  render();
  /** @type {HTMLElement | null} */ ($('armarBarra').querySelector('[data-accion="armarCancelar"]'))?.focus({ preventScroll: true });
};
const armarSalir = () => {
  const id = DESTINO; ARMANDO = false; DESTINO = null; armarMsg = ''; ELEGIDOS.clear();
  if (OCULTAR_ANTES !== undefined) { F.ocultarEn = OCULTAR_ANTES; OCULTAR_ANTES = undefined; }
  render(); return id;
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

/* ---------- la selección y las acciones en lote (S43 → S83, solo en B) ----------
   En la lista y en la grilla de plantillas cada creador lleva su casilla (en la grilla aparece al pasar el mouse o
   con el foco, y siempre si ya hay alguien elegido); la cabecera de la lista, una para toda la página. Shift + clic
   marca el rango, X la fila o tarjeta con foco, Ctrl/⌘ A todo lo filtrado y Esc quita la selección (ui/seleccion.js).
   La selección sobrevive a la página y a los filtros: la barra dice cuántos no se ven con el filtro de ahora. La
   barra (vistas/lote.js) trae Agregar a propuesta…, Agregar a campaña…, Etiquetar…, Exportar a Excel y Quitar
   selección, cada una con su aviso y "Deshacer". Mientras se arma una campaña (S34/S68) manda ese modo. */
const loteOn = () => esB() && !armando();
const enLista = () => $('bLista').getAttribute('aria-pressed') === 'true';
/** La selección (ui/seleccion.js) y su barra (vistas/lote.js): se arman en montarLote. */
let SELC = null, BARRA = null;
const elegido = id => !!SELC?.tiene(id);
const idsPagina = () => (enLista() ? [...lbody.querySelectorAll('input[data-sel]')] : [...grid.querySelectorAll('input[data-sel]')])
  .map(el => /** @type {HTMLElement} */ (el).dataset.sel || '');
const loteCasilla = p => `<td class="lsel">${casillaSel(p.id, p.u, elegido(p.id))}</td>`;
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
  if (F.ocultarEn) render();
  return true;
};
/* "Ocultar los que ya están en «X»" (S83): un filtro de la sesión, con su chip en la barra de filtros. No entra a
   los filtros guardados de S42 (serializarFiltros no lo conoce). Una persona fundida está si cualquiera de sus ids
   está (calculo/lote.js, idsEnDestino y sinLosQueYaEstan). */
const filasCampanaEnMemoria = () => P.flatMap(p => (p.hist || []).filter(h => h.cid != null)
  .map(h => ({ campana_id: h.cid, persona_id: p.id })));
const sinLosDelDestino = r => {
  if (!F.ocultarEn || !esB()) return r;
  return sinLosQueYaEstan(r, idsEnDestino(F.ocultarEn, { propuestas: scPropuestas(), filasCampana: filasCampanaEnMemoria() }));
};
const pintarOcultar = () => {
  const el = $('fOcultar');
  const d = esB() ? F.ocultarEn : null;
  el.hidden = !d;
  if (!d) return;
  const t = `Sin los de «${d.nombre || 'ese destino'}»`;
  /** @type {HTMLElement} */ (el.querySelector('.n')).textContent = t;
  el.querySelector('button')?.setAttribute('aria-label', `${t}: quitar este filtro`);
};
const ponerOcultar = d => { F.ocultarEn = d; PAG = 1; render(); };
const pintarLote = () => {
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
const montarLote = () => {
  SELC = montarSeleccion([grid, $('listaw')], { ids: () => ULT.map(p => p.id), activo: loteOn,
    alCambiar: () => { olvidarHTML(grid); olvidarHTML(lbody); pintarLote(); } });
  BARRA = montarBarraLote($('loteBarra'), {
    pre: 'lote', sel: SELC, visible: () => loteOn() && !$('vBusca').classList.contains('oculto'),
    visibles: () => ULT.map(p => p.id), pagina: idsPagina,
    acciones: ['propuesta', 'campana', 'etiqueta', 'excel'],
    propuesta: { opciones: () => scPropuestas().filter(x => x.id).map(x => ({ v: String(x.id), l: x.nombre || 'Sin cliente' })),
      agregar: loteAPropuesta },
    alOcultar: ponerOcultar, ocultoEn: () => F.ocultarEn,
    alTerminar: () => render(),
    foco: () => (enLista() ? $('loteTodos') : grid.querySelector('.carta')),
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

/* ---------- los filtros guardados (S42, solo en B) ----------
   "Filtros guardados" en la barra de filtros abre un panel con los de quien entró (la RLS deja ver solo los
   propios): aplicar uno pinta la búsqueda al tiro, y cada uno se renombra o se borra ahí mismo. Al pie,
   "Guardar estos filtros…" pide un nombre. Se leen de la base la primera vez que se abre el panel. Lo puro
   (qué se guarda de F, cómo se vuelve a poner, el nombre) está en calculo/filtros.js. */
const FG = {
  /** @type {import('../datos/filtros.js').FiltroGuardado[] | null} */ lista: null,
  cargando: false, errorLeer: false,
  /** @type {null | {que: 'guardar'} | {que: 'renombrar', id: number} | {que: 'borrar', id: number}} */ modo: null,
  error: '', ocupado: false,
  /** @type {string | null} */ borrador: null,   // lo escrito en el nombre, para no perderlo si la base dice que no
};
const fgAbierto = () => $('fGuardBtn').getAttribute('aria-expanded') === 'true';
// lo que existe hoy en la barra: lo guardado que ya no está (una comuna sin creadores) no se aplica
const fgOpciones = () => {
  const vals = id => [...$(id).options].map(o => o.value).filter(Boolean);
  return { redes: ETQ.filter(e => e.t === 'red').map(e => e.v), tramos: ETQ.filter(e => e.t === 'tramo').map(e => e.v),
    comunas: vals('fComuna'), nichos: vals('fNicho') };
};
const fgEtiquetas = { red: RED, tramo: TRAMO_LBL };
// lo guardado con la categoría como rango: un filtro de antes con tramos se aplica y se reconoce con su rango (2026-11-17)
const fgFiltros = f => categoriaComoRango(f.filtros);
const fgActivo = () => (FG.lista || []).find(f => mismosFiltros(F, fgFiltros(f)));
const fgCampo = (valor, etiqueta) => `<form class="fgform" data-fg-form novalidate>
    <input class="fginput" type="text" maxlength="${NOMBRE_MAX}" value="${esc(valor)}" aria-label="${esc(etiqueta)}"
      placeholder="Por ejemplo: Micro de Providencia" autocomplete="off" ${FG.error ? 'aria-invalid="true"' : ''}>
    <button class="pbtn" type="submit" ${FG.ocupado ? 'disabled' : ''}>${FG.ocupado ? 'Guardando…' : 'Guardar'}</button>
    <button class="pbtn sec" type="button" data-accion="fg-cancelar">Cancelar</button>
    ${FG.error ? `<p class="fgerror" role="alert">${esc(FG.error)}</p>` : ''}
  </form>`;
const fgFila = f => {
  const m = FG.modo;
  if (m && m.que === 'renombrar' && m.id === f.id)
    return `<li class="fgfila editando" data-id="${f.id}">${fgCampo(FG.borrador ?? f.nombre, `Nuevo nombre para ${f.nombre}`)}</li>`;
  if (m && m.que === 'borrar' && m.id === f.id)
    return `<li class="fgfila borrando" data-id="${f.id}"><span class="fgpregunta">¿Borrar <b>${esc(f.nombre)}</b>? Solo se borra el
      filtro, no los creadores.</span>
      <button class="pbtn peligro" type="button" data-accion="fg-borrar-si" data-id="${f.id}">Borrar</button>
      <button class="pbtn sec" type="button" data-accion="fg-cancelar">Cancelar</button></li>`;
  const activo = mismosFiltros(F, fgFiltros(f));
  return `<li class="fgfila" data-id="${f.id}">
    <button class="fgaplicar" type="button" data-accion="fg-aplicar" data-id="${f.id}" aria-current="${activo}">
      <b>${esc(f.nombre)}</b><span>${esc(resumenFiltros(f.filtros, fgEtiquetas))}</span></button>
    <button class="fgmini" type="button" data-accion="fg-renombrar" data-id="${f.id}" aria-label="Renombrar ${esc(f.nombre)}">Renombrar</button>
    <button class="fgmini" type="button" data-accion="fg-borrar" data-id="${f.id}" aria-label="Borrar ${esc(f.nombre)}">Borrar</button>
  </li>`;
};
const pintarGuardados = () => {
  const caja = $('fGuard');
  if (!esB()) { if (fgAbierto()) fgMostrar(false); return; }
  const act = fgActivo();
  $('fGuardActivo').textContent = act ? `Aplicado: ${act.nombre}` : '';
  $('fGuardN').textContent = FG.lista && FG.lista.length ? String(FG.lista.length) : '';
  caja.classList.toggle('con-activo', !!act);
  if (!fgAbierto()) return;
  const menu = $('fGuardMenu');
  let cuerpo;
  // S44: mientras se leen, tres filas grises del alto de las de verdad; si falla, la frase con "Reintentar"
  if (FG.cargando) cuerpo = esqueleto('Cargando tus filtros…', `<ul class="fglista">${[['46%', '70%'], ['38%', '58%'], ['52%', '64%']]
    .map(([a, b]) => `<li class="fgfila"><span class="fgaplicar"><b>${barra(a, 13)}</b><span>${barra(b, 11)}</span></span></li>`).join('')}</ul>`, 'fgvacio fgesq');
  else if (FG.errorLeer) cuerpo = errorBloque({ que: 'tus filtros', clave: 'filtros', accion: 'fg-reintentar', clase: 'fgvacio' });
  else if (!FG.lista?.length) cuerpo = `<p class="fgvacio">Todavía no guardas filtros. Elige redes, categoría, comuna o
    rango de seguidores y guárdalos acá para volver a ellos con un clic.</p>`;
  else cuerpo = `<ul class="fglista">${FG.lista.map(fgFila).join('')}</ul>`;
  const hay = hayFiltros(F);
  const pie = FG.modo?.que === 'guardar'
    ? `<div class="fgpie guardando"><span class="fgtit">Guardar estos filtros</span>
        <span class="fgres">${esc(resumenFiltros(serializarFiltros(F), fgEtiquetas))}</span>${fgCampo(FG.borrador ?? '', 'Nombre del filtro')}</div>`
    : `<div class="fgpie"><button class="pbtn sec" type="button" data-accion="fg-nuevo" ${hay && !FG.cargando && !FG.errorLeer ? '' : 'disabled'}>Guardar estos filtros…</button>
        ${hay ? '' : '<span class="fgayuda">Elige algún filtro primero.</span>'}</div>`;
  menu.innerHTML = `<div class="fgcab"><b id="fGuardTit">Tus filtros guardados</b><span>Solo los ves tú.</span></div>${cuerpo}${pie}`;
  const input = /** @type {HTMLInputElement | null} */ (menu.querySelector('.fginput'));
  if (input && document.activeElement !== input) { input.focus(); input.select(); }
};
const fgCargar = async () => {
  FG.cargando = true; FG.errorLeer = false; pintarGuardados();
  try { FG.lista = ordenarGuardados(await leerFiltrosGuardados()); marcarBien('filtros'); }
  catch { FG.errorLeer = true; }
  FG.cargando = false; pintarGuardados();
};
const fgMostrar = abrir => {
  $('fGuardBtn').setAttribute('aria-expanded', String(abrir));
  $('fGuardMenu').hidden = !abrir;
  FG.modo = null; FG.error = ''; FG.borrador = null;
  if (!abrir) return;
  if (FG.lista == null && !FG.cargando) fgCargar(); else pintarGuardados();
};
const fgModo = modo => { FG.modo = modo; FG.error = ''; FG.borrador = null; sfx('click'); pintarGuardados(); };
const fgIdDe = el => Number(el.dataset.id);
// aplicar uno: F queda como lo guardado y los controles de la barra también; la búsqueda se pinta al tiro
const fgAplicar = id => {
  const f = FG.lista?.find(x => x.id === id); if (!f) return;
  aplicarFiltros(F, categoriaComoRango(f.filtros, fgOpciones()));
  q.value = F.q;
  sincronizarTags();
  $('fComuna').value = F.comunaSel; $('fNicho').value = F.nichoSel; $('orden').value = F.orden;
  $('fSegDesde').value = F.segDesde ?? ''; $('fSegHasta').value = F.segHasta ?? '';
  pintarAtajos();
  PAG = 1; sfx('tick');
  fgMostrar(false);
  renderYa();
  $('fGuardBtn').focus();
};
const fgEnviar = async nombre => {
  const m = FG.modo; if (!m || FG.ocupado) return;
  const lista = FG.lista || [];
  FG.borrador = nombre;
  const v = validarNombre(nombre, lista, m.que === 'renombrar' ? m.id : undefined);
  if (!v.ok) { FG.error = v.error; sfx('nada'); pintarGuardados(); return; }
  if (m.que === 'guardar') {
    FG.ocupado = true; pintarGuardados();
    const r = await guardando(guardarFiltro(v.nombre, serializarFiltros(F)), 'el filtro');
    FG.ocupado = false;
    if (!r.ok) { FG.error = r.error?.message || 'No se guardó.'; pintarGuardados(); return; }
    FG.lista = ordenarGuardados([...lista, r.valor]);
    FG.modo = null; FG.error = ''; FG.borrador = null; sfx('mas');
    pintarGuardados();
    $('fGuardBtn').focus();
    // 2026-11-17: "Deshacer" lo borra (los filtros guardados son de cada uno: nadie más los toca)
    const nuevo = r.valor;
    avisar(textoAviso('guardar-filtro', v.nombre), { deshacer: async () => {
      const g = await guardando(borrarFiltro(nuevo.id), 'el borrado del filtro', { id: nuevo.id });
      if (!g.ok) return false;
      FG.lista = (FG.lista || []).filter(x => x.id !== nuevo.id);
      pintarGuardados();
      return true;
    } });
  } else if (m.que === 'renombrar') {
    // se ve al tiro; si la base no lo acepta, vuelve el nombre de antes
    const f = lista.find(x => x.id === m.id); if (!f) return;
    const antes = f.nombre;
    f.nombre = v.nombre; FG.lista = ordenarGuardados(lista); FG.modo = null; FG.error = ''; FG.borrador = null; sfx('tick');
    pintarGuardados();
    const r = await guardando(renombrarFiltro(f.id, v.nombre), 'el nombre del filtro', { id: f.id });
    if (!r.ok) { f.nombre = antes; FG.lista = ordenarGuardados(FG.lista || []); pintarGuardados(); }
    else avisar(textoAviso('renombrar-filtro'), { que: `filtro «${antes}» renombrado a «${v.nombre}»`, deshacer: async () => {
      const g = await guardando(renombrarFiltro(f.id, antes), 'el nombre del filtro', { id: f.id });
      if (!g.ok) return false;
      const x = (FG.lista || []).find(y => y.id === f.id);
      if (x) { x.nombre = antes; FG.lista = ordenarGuardados(FG.lista || []); pintarGuardados(); }
      return true;
    } });
  }
};
const fgBorrar = async id => {
  const lista = FG.lista || [], f = lista.find(x => x.id === id); if (!f) return;
  FG.lista = lista.filter(x => x !== f); FG.modo = null; sfx('menos');
  pintarGuardados();
  const r = await guardando(borrarFiltro(id), 'el borrado del filtro', { id });
  if (!r.ok) { FG.lista = ordenarGuardados([...(FG.lista || []), f]); pintarGuardados(); return; }
  // S44 (B): "Deshacer" lo vuelve a guardar con su nombre y sus filtros (con otro id: la fila borrada ya no está)
  avisar(textoAviso('borrar-filtro', f.nombre), { deshacer: async () => {
    const g = await guardando(guardarFiltro(f.nombre, f.filtros), 'el filtro');
    if (!g.ok) return false;
    FG.lista = ordenarGuardados([...(FG.lista || []).filter(x => x.id !== g.valor.id), g.valor]);
    pintarGuardados();
    return true;
  } });
};
const montarGuardados = () => {
  acciones({
    'fg-abrir': () => { sfx('click'); fgMostrar(!fgAbierto()); },
    'fg-aplicar': el => fgAplicar(fgIdDe(el)),
    'fg-nuevo': () => fgModo({ que: 'guardar' }),
    'fg-renombrar': el => fgModo({ que: 'renombrar', id: fgIdDe(el) }),
    'fg-borrar': el => fgModo({ que: 'borrar', id: fgIdDe(el) }),
    'fg-borrar-si': el => fgBorrar(fgIdDe(el)),
    'fg-cancelar': () => fgModo(null),
    'fg-reintentar': () => fgCargar(),
  });
  const menu = $('fGuardMenu');
  menu.addEventListener('submit', e => {
    e.preventDefault();
    const input = /** @type {HTMLFormElement} */ (e.target).querySelector('.fginput');
    fgEnviar(/** @type {HTMLInputElement} */ (input).value);
  });
  // se cierra con un clic fuera o con Escape (Escape dentro de un nombre a medio escribir solo lo cancela).
  // composedPath: el clic que repinta el panel deja su botón fuera del DOM, pero sigue siendo de adentro.
  document.addEventListener('click', e => {
    if (fgAbierto() && !e.composedPath().includes($('fGuard'))) fgMostrar(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !fgAbierto()) return;
    if (FG.modo) { fgModo(null); return; }
    fgMostrar(false); $('fGuardBtn').focus();
  });
};

export const render = () => {
  pintarTags();
  tramoComoRango();
  let r = sinLosDelDestino(filtrar());
  const hay = F.q || F.red.size || F.tramo.size || F.flag.size || F.comunaSel || F.nichoSel
    || F.segDesde != null || F.segHasta != null || (esB() && F.ocultarEn);
  if (F.orden === 'u') r.sort((a,b) => (a.u||'').localeCompare(b.u||'','es'));
  else r.sort((a,b) => ORD[F.orden](a) - ORD[F.orden](b));
  ULT = r;
  const paginas = Math.max(1, Math.ceil(r.length / POR_PAGINA));
  if (PAG > paginas) PAG = paginas;
  const desde = (PAG-1)*POR_PAGINA;
  const mostrar = r.slice(desde, desde + POR_PAGINA);
  document.getElementById('rtit').textContent = hay ? 'Resultados' : 'Destacados';
  document.getElementById('rc').textContent = hay
    ? `${nf(r.length)} creadores · ${nf(r.reduce((s,p)=>s+p.cuentas.length,0))} cuentas · ` +
      `viendo ${nf(desde+1)}–${nf(desde+mostrar.length)}`
    : `${nf(P.length)} creadores · viendo ${nf(desde+1)}–${nf(desde+mostrar.length)}, ordenados por ` +
      `${$('orden').options[$('orden').selectedIndex].text.toLowerCase()}`;
  // S94, en B: de qué fecha son los seguidores y el ER ("Seguidores y ER al 2 nov (export)")
  const fresca = esB() ? frescuraPerfil({ export: fechaExport(todasCampanas()), hoy: hoyISO() }) : null;
  if (fresca) document.getElementById('rc').textContent += ` · ${fresca.texto}`;
  pintarPaginas(paginas, r.length, desde, mostrar.length);
  if (!r.length && ULT_N) sfx('nada');
  ULT_N = r.length;
  document.getElementById('nores').classList.toggle('oculto', r.length > 0);
  const lista = document.getElementById('bLista').getAttribute('aria-pressed') === 'true';
  grid.classList.toggle('oculto', lista);
  document.getElementById('listaw').classList.toggle('oculto', !lista || !r.length);
  // S43 → S83: en B cada fila y cada tarjeta lleva su casilla; la selección no se limpia al cambiar los filtros
  const conLote = loteOn();
  pintarOcultar();
  if (lista) {
    // 2026-11-17: con los mismos resultados (un repintado por un cambio en vivo) no se reemplazan las filas
    ponerHTML(lbody, mostrar.map(p => {
      const ci = p.ciudades?.[0];
      return `<tr data-accion="ficha" data-id="${esc(p.id)}"${conLote ? ` data-sel-id="${esc(p.id)}"` : ''}${
        conLote && elegido(p.id) ? ' class="elegida"' : ''}>${conLote ? loteCasilla(p) : ''}
        <td><b>${esc(p.u)}</b>${p.nom ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(p.nom)}</span>`:''}</td>
        <td>${p.cuentas.map(c => logo(c.red)).join(' ')}</td>
        <td class="r">${nf(p.seg)}</td>
        <td><span class="trchip ${p.tier}">${esc(p.tramo)}</span></td>
        <td class="r">${erHtml(p.er)}</td>
        <td style="font-size:12px;color:var(--ink2)">${p0(p.muj)} muj · ${esc(p.edad_top||'—')}</td>
        <td style="font-size:12px;color:var(--ink2)">${ci && ci[0] ? esc(ci[0]) : '—'}</td>
        <td class="r">${clp(p.emv_hist)}</td>
        <td>${p.activado ? '<span class="e g">activada</span>':''}
            ${p.ficha_envio ? '<span class="e k">ficha</span>':''}</td></tr>`;
    }).join(''));
  } else {
    const arm = armando();
    // con las mismas cartas no se reemplazan los nodos: las fotos cargadas y el foco se quedan (ui/dom.js)
    ponerHTML(grid, mostrar.map((p,i) =>
      `<div class="item${arm && ELEGIDOS.has(p.id) ? ' elegido' : ''}${conLote && elegido(p.id) ? ' elegida' : ''}" style="--i:${i}"
        data-id="${esc(p.id)}"${conLote ? ` data-sel-id="${esc(p.id)}"` : ''}>${
        arm ? casilla(p) : conLote ? casillaSel(p.id, p.u, elegido(p.id), 'selcas carta-sel') : ''}${
        carta(p, {accion: arm ? 'elegir' : 'ficha'})}${badges(p)}</div>`).join(''));
  }
  pintarArmar();
  pintarLote();
  pintarGuardados();
};
// La primera página de resultados, para quien cambia los filtros desde otra vista (el alta, el
// inventario, Kal.AI): PAG es de este módulo y no se puede reasignar desde afuera.
export const primeraPagina = () => { PAG = 1; };

/* ================= CONTROLES ================= */
const q = $('q');
// Una búsqueda es una consulta, no una tecla: se cuenta cuando pasa un segundo sin escribir o
// cuando el campo pierde el foco, y solo si el texto no está vacío y cambió desde la última vez.
// Además alguien tiene que haber escrito desde la última vez que se miró la caja: el alta
// manual, por ejemplo, deja ahí el usuario nuevo, y entrar y salir después no es una búsqueda.
let qEspera, qContada = '', qEscrita = false;
const contarBusqueda = () => {
  const t = q.value.trim(), escrita = qEscrita;
  qEscrita = false;
  if (!escrita || !t || t === qContada) return;
  qContada = t;
  registrar('busqueda');          // sin el texto: lo que se busca puede ser un nombre
};
// Pintar en cada tecla es filtrar, ordenar y dibujar la cartera entera cinco veces para
// escribir "maria". Se pinta cuando la persona deja de escribir; el que aprieta Enter o el
// botón no espera esa quinta de segundo: renderYa cancela lo pendiente y pinta al tiro.
let qPintar;
const renderPronto = () => { clearTimeout(qPintar); qPintar = setTimeout(render, 200); };
const renderYa = () => { clearTimeout(qPintar); render(); };
// Paginador: primera, algunas alrededor de la actual, última. Sin renderizar miles de cartas.
const pintarPaginas = (paginas, total, desde, cuantas) => {
  const w = $('masw');
  w.classList.toggle('oculto', paginas <= 1);
  if (paginas <= 1) { w.innerHTML = ''; return; }
  const nums = new Set([1, paginas, PAG, PAG-1, PAG+1]);
  if (PAG <= 3) [2,3,4].forEach(n => nums.add(n));
  if (PAG >= paginas-2) [paginas-1, paginas-2, paginas-3].forEach(n => nums.add(n));
  const lista = [...nums].filter(n => n >= 1 && n <= paginas).sort((a,b) => a-b);
  let html = `<button class="pbtn sec pgb" data-pg="${PAG-1}" ${PAG === 1 ? 'disabled' : ''}
      aria-label="Página anterior">‹</button>`;
  let ant = 0;
  lista.forEach(n => {
    if (n - ant > 1) html += '<span class="pgsep">…</span>';
    html += `<button class="pbtn ${n === PAG ? '' : 'sec '}pgb" data-pg="${n}"
      ${n === PAG ? 'aria-current="page"' : ''}>${n}</button>`;
    ant = n;
  });
  html += `<button class="pbtn sec pgb" data-pg="${PAG+1}" ${PAG === paginas ? 'disabled' : ''}
      aria-label="Página siguiente">›</button>
    <span class="pgde">${nf(desde+1)}–${nf(desde+cuantas)} de ${nf(total)}</span>`;
  w.innerHTML = html;
};

// Las etiquetas, el buscador y los controles de la vista. main.js lo monta donde estaban los
// controles: los selectores de comuna y de contenido cuentan a los manuales y las ediciones.
export const montarCreadores = () => {
  acciones({
    // Los íconos de las redes en la plantilla abren la red en otra pestaña y nada más: ni la ficha
    // ni, por ejemplo, el cierre del menú "Más". Lo hacía un onclick en línea.
    red: (el, e) => e.stopPropagation(),
    // armar una campaña desde la búsqueda (S34, B)
    elegir: (el, e) => { e.stopPropagation(); elegir(el.dataset.id); },
    armarCancelar: () => { sfx('menos'); const id = armarSalir(); if (id) abrirCampanaVista(id); },
    armarCrear,
    // los atajos del rango de seguidores: los cortes de tramoDe
    segAtajo: el => { const r = rangoTramo(/** @type {any} */ (el.dataset.tramo)); ponerRango(r.desde, r.hasta); },
    segLimpiar: () => ponerRango(null, null),
  });
  pintarTags();
  montarGuardados();
  montarLote();
  // S84: "Ocultar los que ya están en esta campaña" al agregar creadores a una campaña
  $('armarBarra').addEventListener('change', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.hasAttribute('data-armar-ocultar')) return;
    const dest = destinoCamp();
    F.ocultarEn = t.checked && dest ? { tipo: 'campana', id: String(dest.id), nombre: dest.nombre || '' } : null;
    PAG = 1; sfx(t.checked ? 'tick' : 'menos'); render();
    /** @type {HTMLElement | null} */ ($('armarBarra').querySelector('[data-armar-ocultar]'))?.focus({ preventScroll: true });
  });
  // Al cambiar A ↔ B main.js vuelve a pintar Creadores solo si está a la vista; si no, se pinta acá, para
  // que al entrar después las plantillas y las etiquetas ya sean las de la versión elegida.
  document.addEventListener('radar:diseno', () => { if ($('vBusca').classList.contains('oculto')) render(); });
  $('bArmarCamp').onclick = armarToggle;
  // El rango de seguidores (S34, B): desde / hasta, con los atajos Nano, Micro, Macro y Celebrity.
  const leerRango = () => {
    // en B "50.000" son cincuenta mil (leerCampoNum, revisión 2026-11-16 #6); en A, como siempre
    const n = el => { const v = Math.floor(leerCampoNum(el)); return Number.isFinite(v) && v >= 0 ? v : null; };
    F.segDesde = n($('fSegDesde')); F.segHasta = n($('fSegHasta'));
    PAG = 1; pintarAtajos(); render();
  };
  const ponerRango = (desde, hasta) => {
    $('fSegDesde').value = desde ?? ''; $('fSegHasta').value = hasta ?? '';
    sfx('tick'); leerRango();
  };
  ['fSegDesde', 'fSegHasta'].forEach(id => {
    $(id).addEventListener('change', leerRango);
    $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); leerRango(); } });
  });
  q.addEventListener('input', () => { F.q = q.value.trim(); PAG = 1; renderPronto(); qEscrita = true;
    // con la caja vacía se terminó esa consulta: volver a buscar lo mismo es otra
    if (!F.q) qContada = '';
    clearTimeout(qEspera); qEspera = setTimeout(contarBusqueda, 1000); });
  q.addEventListener('blur', () => { clearTimeout(qEspera); contarBusqueda(); });
  q.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    renderYa();
    // S40: en B, Enter busca; abre la ficha solo si hay un único resultado (en A, la del primero)
    if (esB() ? ULT.length === 1 : ULT.length) abrir(ULT[0].id);
  });
  $('bBuscar').onclick = async () => {
    F.q = q.value.trim(); PAG = 1;
    await cargar([['Buscando en la base', F.q ? '"'+F.q+'"' : 'toda la cartera']], renderYa);
    if (F.q && ULT.length === 1) abrir(ULT[0].id); else q.focus();
  };
  $('orden').onchange = e => { F.orden = e.target.value; PAG = 1; render(); };
  // Comuna (dónde vive) y tipo de contenido (nicho declarado): son listas largas, así que van
  // como selector y no como etiqueta.
  (() => {
    const cuenta = campo => {
      const t = {};
      P.forEach(p => { const v = campo(p); if (v) t[v] = (t[v]||0)+1; });
      return Object.entries(t).sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0],'es'));
    };
    const llenar = (id, pares, cero) => {
      $(id).innerHTML = `<option value="">${cero}</option>` +
        pares.map(([k,n2]) => `<option value="${esc(k)}">${esc(k)} (${n2})</option>`).join('');
    };
    llenar('fComuna', cuenta(p => p.comuna), 'Todas las comunas');
    llenar('fNicho', cuenta(p => p.contacto?.nicho), 'Todo el contenido');
    $('fComuna').onchange = e => { F.comunaSel = e.target.value; PAG = 1; render(); sfx('tick'); };
    $('fNicho').onchange  = e => { F.nichoSel  = e.target.value; PAG = 1; render(); sfx('tick'); };
  })();
  $('masw').addEventListener('click', e => {
    const b = e.target.closest('[data-pg]'); if (!b || b.disabled) return;
    PAG = +b.dataset.pg; sfx('click'); render();
    const r = $('rtit').getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight*0.5)
      $('rtit').scrollIntoView({block:'start', behavior:'smooth'});
  });
  $('bLista').onclick = e => {
    const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? 'Vista plantillas' : 'Vista lista';
    render();
  };
  document.querySelectorAll('table.lst th[data-s]').forEach(th => th.onclick = () => {
    F.orden = th.dataset.s; $('orden').value = F.orden; PAG = 1; render(); });
};
