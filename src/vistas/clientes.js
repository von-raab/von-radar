// El panel por cliente o marca (S58; carga aparte, ver vistas/cargadores.js). Dos pantallas en #vClientes:
//   * la lista: los clientes del período (campanas.cliente normalizado), cada uno con sus cifras y cuánto cambió su
//     EMV frente al período anterior; clic abre el cliente;
//   * el cliente: seis cifras con su cambio frente al período anterior, el EMV mes a mes, los mejores creadores
//     (abren la ficha), la tabla de campañas (abre la campaña) y Exportar a Excel.
// Lo puro (agrupar, períodos, sumar) está en calculo/clientes.js; las cifras de cada campaña son las de
// cifrasDeCampana, las mismas que la lista de Campañas.
import { esc, nf, kf, pf, clp, clpk, erEnLinea } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { hoyISO } from '../ui/fechas.js';
import { descargar } from '../ui/descargar.js';
import { importarOAvisar, esVersionNueva, textoRecargar } from '../ui/version-nueva.js';
import { P, todasCampanas } from '../app/estado.js';
import { abrirCampanaVista } from './campana.js';
import { PERIODOS_CLIENTE, rangoCliente, panelClientes, variacion, filasExcelCliente, nombreExcelCliente,
  COLUMNAS_EXCEL_CLIENTE, SIN_CLIENTE } from '../calculo/clientes.js';

let CLAVE = null;        // el cliente abierto (su clave normalizada) o null: la lista
let PERIODO = '12m';     // el período elegido (PERIODOS_CLIENTE)
let EXPORTANDO = false;

const PER_LBL = Object.fromEntries(PERIODOS_CLIENTE);
const raya = '<span class="cl-nada" aria-label="sin medir">—</span>';
const fechaCortaCli = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const mesLbl = (mes, conAnio) => {
  const d = new Date(mes + '-15T12:00:00');
  const m = d.toLocaleDateString('es-CL', { month: 'short' }).replace('.', '');
  return conAnio ? `${m} ${String(d.getFullYear()).slice(2)}` : m;
};
const mesLargo = mes => new Date(mes + '-15T12:00:00').toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });

const datos = () => panelClientes({ campanas: todasCampanas(), personas: P, periodo: PERIODO, hoy: hoyISO() });

/** El texto del período, con sus fechas. */
const periodoTxt = () => {
  const r = rangoCliente(PERIODO, hoyISO());
  return r.desde ? `${PER_LBL[PERIODO].toLowerCase()} (${fechaCortaCli(r.desde)} al ${fechaCortaCli(r.hasta)})` : 'todas las campañas';
};

/** El cambio frente al período anterior: flecha, signo y texto (nunca solo el color). */
const deltaHTML = (actual, anterior, { corto = false } = {}) => {
  if (anterior === undefined) return '';
  const v = variacion(actual, anterior);
  if (v == null) return `<span class="cl-delta cero">${corto ? 'sin base' : 'sin período anterior para comparar'}</span>`;
  const pct = Math.round(v * 100);
  const dir = pct > 0 ? 'sube' : pct < 0 ? 'baja' : 'cero';
  const flecha = pct > 0 ? '↑' : pct < 0 ? '↓' : '→';
  return `<span class="cl-delta ${dir}"><span aria-hidden="true">${flecha}</span> ${pct > 0 ? '+' : ''}${pct}%${
    corto ? '' : ' vs período anterior'}</span>`;
};

const periodosHTML = () => `<div class="cl-per" role="group" aria-label="Período">${PERIODOS_CLIENTE.map(([k, l]) =>
  `<button type="button" data-accion="cl-periodo" data-per="${k}" aria-pressed="${k === PERIODO}">${esc(l)}</button>`).join('')}</div>`;

/* ---------- la lista ---------- */
const listaHTML = lista => {
  const tot = lista.reduce((a, x) => ({ campanas: a.campanas + x.r.campanas, imp: a.imp + (x.r.impresiones || 0),
    emv: a.emv + (x.r.emv || 0) }), { campanas: 0, imp: 0, emv: 0 });
  const conAntes = PERIODO !== 'todo';
  const filas = lista.map(x => `<tr data-accion="cl-abrir" data-clave="${esc(x.clave)}" role="link" tabindex="0">
      <td class="nombre"><b class="${x.clave === '' ? 'sin' : ''}">${esc(x.nombre)}</b></td>
      <td class="r">${nf(x.r.campanas)}</td>
      <td class="r">${nf(x.r.creadores)}</td>
      <td class="r">${x.r.piezas != null ? nf(x.r.piezas) : raya}</td>
      <td class="r">${x.r.impresiones ? kf(x.r.impresiones) : raya}</td>
      <td class="r">${x.r.er != null ? pf(x.r.er) : raya}</td>
      <td class="r fuerte">${x.r.emv ? clpk(x.r.emv) : raya}</td>
      ${conAntes ? `<td class="r">${deltaHTML(x.r.emv, x.antes?.emv ?? null, { corto: true })}</td>` : ''}
    </tr>`).join('');
  return `
    <div class="cl-cab">
      <div><h1 class="tit1" id="clTit" tabindex="-1">Clientes</h1>
        <p class="tit2">Lo que lleva cada cliente o marca: sus campañas, creadores y resultados en ${esc(periodoTxt())}.</p></div>
      ${periodosHTML()}
    </div>
    <div class="cl-kpis cl-kpis-4" role="list" aria-label="Totales del período">
      ${kpiCli('Clientes', nf(lista.length))}${kpiCli('Campañas', nf(tot.campanas))}
      ${kpiCli('Impresiones', tot.imp ? kf(tot.imp) : raya)}${kpiCli('EMV', tot.emv ? clpk(tot.emv) : raya)}
    </div>
    ${lista.length ? `<div class="cl-tabla"><table class="htab clt" id="clLista">
      <thead><tr><th>Cliente</th><th class="r">Campañas</th><th class="r">Creadores</th><th class="r">Piezas</th>
        <th class="r">Impresiones</th><th class="r">ER medio</th><th class="r">EMV</th>${conAntes ? '<th class="r">EMV vs anterior</th>' : ''}</tr></thead>
      <tbody>${filas}</tbody></table></div>`
    : `<p class="cl-vacia">Ningún cliente tiene campañas en este período.
        <button type="button" class="cl-lnk" data-accion="cl-periodo" data-per="todo">Ver todas las campañas</button></p>`}
    <p class="cl-pie">Un cliente junta las campañas con el mismo nombre de cliente, sin contar mayúsculas, acentos ni
      espacios. Las cifras de cada campaña son las mismas de la lista de Campañas; una campaña entra al período por su
      fecha de inicio. Los pools de scouting no cuentan.</p>`;
};

const kpiCli = (lbl, val, extra = '') => `<div class="cl-kpi" role="listitem"><span>${lbl}</span><b>${val}</b>${extra}</div>`;

/* ---------- el cliente ---------- */
// El EMV mes a mes: una sola serie, columnas desde una base, la mayor con su cifra encima; el resto, al pasar el
// mouse o con el foco (y en la tabla oculta para lectores de pantalla).
const graficoHTML = meses => {
  if (!meses.length) return '<p class="cl-vacia">Sin campañas con fecha en este período.</p>';
  const max = Math.max(...meses.map(m => m.emv));
  if (!max) return '<p class="cl-vacia">Todavía no hay EMV medido en este período.</p>';
  const iMax = meses.findIndex(m => m.emv === max);
  const cada = Math.ceil(meses.length / 12);
  const cols = meses.map((m, i) => {
    const alto = m.emv ? Math.max(2, Math.round(m.emv / max * 100)) : 0;
    const etiqueta = i % cada === 0 || i === meses.length - 1;
    const conAnio = i === 0 || m.mes.endsWith('-01');
    return `<div class="cl-col" tabindex="0" aria-label="${esc(mesLargo(m.mes))}: ${m.emv ? esc(clp(m.emv)) + ' de EMV' : 'sin EMV'}">
      <div class="cl-barra-zona">${i === iMax ? `<span class="cl-max">${esc(clpk(m.emv))}</span>` : ''}
        <i class="cl-barra" style="height:${alto}%"></i>
        <span class="cl-tip" role="tooltip"><b>${esc(mesLargo(m.mes))}</b>${m.emv ? esc(clp(m.emv)) : 'Sin EMV'}${
          m.impresiones ? ` · ${esc(kf(m.impresiones))} impresiones` : ''}</span></div>
      <span class="cl-mes${etiqueta ? '' : ' oculta'}${i === 0 || i === meses.length - 1 || m.mes.endsWith('-01') ? ' ancla' : ''}">${esc(mesLbl(m.mes, conAnio))}</span></div>`;
  }).join('');
  return `<div class="cl-graf" aria-hidden="false">${cols}</div>
    <table class="cl-sr"><caption>EMV por mes</caption><thead><tr><th>Mes</th><th>EMV</th><th>Impresiones</th></tr></thead>
      <tbody>${meses.map(m => `<tr><td>${esc(mesLargo(m.mes))}</td><td>${esc(clp(m.emv))}</td><td>${esc(nf(m.impresiones))}</td></tr>`).join('')}</tbody></table>`;
};

const mejoresHTML = mejores => mejores.length ? `<div class="cl-tabla"><table class="htab clt clm" id="clMejores">
    <thead><tr><th>Creador</th><th class="r">Campañas</th><th class="r">Piezas</th><th class="r">Impresiones</th><th class="r">EMV</th></tr></thead>
    <tbody>${mejores.map(m => `<tr>
      <td class="nombre"><b class="abrir" role="button" tabindex="0" data-accion="ficha" data-id="${esc(m.p.id)}">${esc(m.p.u)}</b>
        <span class="dato">${kf(m.p.seg)} seg${m.p.er != null ? ` · ${erEnLinea(m.p.er)}` : ''}</span></td>
      <td class="r">${nf(m.campanas)}</td><td class="r">${m.piezas ? nf(m.piezas) : raya}</td>
      <td class="r">${m.impresiones ? kf(m.impresiones) : raya}</td><td class="r fuerte">${clpk(m.emv)}</td></tr>`).join('')}</tbody>
  </table></div>` : '<p class="cl-vacia">Todavía no hay creadores con EMV medido en este período.</p>';

const campanasHTML = filas => filas.length ? `<div class="cl-tabla"><table class="htab clt clc" id="clCampanas">
    <thead><tr><th>Campaña</th><th>Fechas</th><th class="r">Creadores</th><th class="r">Publicaron</th><th class="r">Piezas</th>
      <th class="r">Impresiones</th><th class="r">EMV</th></tr></thead>
    <tbody>${filas.map(({ c, k }) => `<tr data-accion="cl-campana" data-id="${esc(c.id)}" role="link" tabindex="0">
      <td class="nombre"><b>${esc(c.nombre)}</b></td>
      <td class="fechas">${c.desde ? `${esc(fechaCortaCli(c.desde))} al ${c.hasta ? esc(fechaCortaCli(c.hasta)) : '—'}` : '<span class="cl-nada">sin fechas</span>'}</td>
      <td class="r">${nf(k.invitados)}</td><td class="r">${nf(k.publicaron)}</td>
      <td class="r">${k.piezas != null ? nf(k.piezas) : raya}</td><td class="r">${k.alcance ? kf(k.alcance) : raya}</td>
      <td class="r fuerte">${k.emv ? clpk(k.emv) : raya}</td></tr>`).join('')}</tbody>
  </table></div>` : '<p class="cl-vacia">Este cliente no tiene campañas en este período.</p>';

const clienteHTML = x => {
  const { r, antes } = x;
  const a = antes || null;
  const d = (act, ant) => a ? deltaHTML(act, ant) : '';
  return `
    <button type="button" class="cl-volver" data-accion="cl-volver">← Clientes</button>
    <div class="cl-cab">
      <div><h1 class="tit1" id="clTit" tabindex="-1">${esc(x.nombre)}</h1>
        <p class="tit2">${nf(x.todas)} ${x.todas === 1 ? 'campaña' : 'campañas'} en total · mostrando ${esc(periodoTxt())}</p></div>
      <div class="cl-acc">${periodosHTML()}
        <button type="button" class="pbtn sec" id="clExcel" data-accion="cl-excel"${r.filas.length ? '' : ' disabled'}>Exportar a Excel</button></div>
    </div>
    <p class="cl-msg" id="clMsg" role="status" aria-live="polite"></p>
    <div class="cl-kpis" id="clKpis" role="list" aria-label="Cifras del cliente">
      ${kpiCli('Campañas', nf(r.campanas), d(r.campanas, a?.campanas))}
      ${kpiCli('Creadores únicos', nf(r.creadores), d(r.creadores, a?.creadores))}
      ${kpiCli('Piezas', r.piezas != null ? nf(r.piezas) : raya, d(r.piezas, a?.piezas))}
      ${kpiCli('Impresiones', r.impresiones ? kf(r.impresiones) : raya, d(r.impresiones, a?.impresiones))}
      ${kpiCli('EMV', r.emv ? clpk(r.emv) : raya, d(r.emv, a?.emv))}
      ${kpiCli('ER medio', r.er != null ? pf(r.er) : raya, a && r.er != null && a.er != null
        ? `<span class="cl-delta ${r.er > a.er ? 'sube' : r.er < a.er ? 'baja' : 'cero'}">${pf(a.er)} antes</span>` : (a ? d(null, null) : ''))}
    </div>
    <div class="cl-dos">
      <section class="cl-bloque" aria-labelledby="clGrafTit">
        <div class="cl-bcab"><h2 id="clGrafTit">EMV por mes</h2><span>cada campaña en el mes en que empezó</span></div>
        <div class="cl-marco">${graficoHTML(r.meses)}</div>
      </section>
      <section class="cl-bloque" aria-labelledby="clMejTit">
        <div class="cl-bcab"><h2 id="clMejTit">Mejores creadores</h2><span>por EMV</span></div>
        ${mejoresHTML(r.mejores)}
      </section>
    </div>
    <section class="cl-bloque" aria-labelledby="clCampTit">
      <div class="cl-bcab"><h2 id="clCampTit">Campañas</h2><span>${nf(r.campanas)} en el período</span></div>
      ${campanasHTML(r.filas)}
    </section>`;
};

/* ---------- pintar ---------- */
/**
 * Pinta el panel (main.js lo llama al entrar a 'clientes' y con datos nuevos). `quien`:
 * 'lista' vuelve a la lista (la barra lateral); sin nada, queda donde estaba.
 * @param {string} [quien]
 */
export const pintarClientes = quien => {
  if (quien === 'lista') CLAVE = null;
  const cuerpo = $('clCuerpo');
  const lista = datos();
  if (CLAVE == null) { cuerpo.innerHTML = listaHTML(lista); return; }
  let x = lista.find(y => y.clave === CLAVE);
  if (!x) {
    // sin campañas en este período: el cliente igual se muestra, con todo en cero y su historia en "Todo"
    const todos = panelClientes({ campanas: todasCampanas(), personas: P, periodo: 'todo', hoy: hoyISO() });
    const t = todos.find(y => y.clave === CLAVE);
    if (!t) { CLAVE = null; cuerpo.innerHTML = listaHTML(lista); return; }
    const vacio = { campanas: 0, creadores: 0, piezas: null, impresiones: null, emv: null, er: null, meses: [], mejores: [], filas: [] };
    x = { ...t, r: vacio, antes: PERIODO === 'todo' ? null : vacio };
  }
  cuerpo.innerHTML = clienteHTML(x);
};

const enfocarTitulo = () => $('clTit')?.focus({ preventScroll: true });

const exportarCliente = async () => {
  if (EXPORTANDO || CLAVE == null) return;
  const x = datos().find(y => y.clave === CLAVE);
  if (!x || !x.r.filas.length) return;
  const msg = $('clMsg'), boton = $('clExcel');
  EXPORTANDO = true;
  if (boton) boton.disabled = true;
  if (msg) { msg.className = 'cl-msg'; msg.textContent = 'Armando el Excel…'; }
  try {
    const { default: writeXlsxFile } = await importarOAvisar(() => import('write-excel-file/browser'));   // S106 (R7)
    const blob = await writeXlsxFile(filasExcelCliente(x.r), { columns: COLUMNAS_EXCEL_CLIENTE,
      sheet: 'Campañas' }).toBlob();
    descargar(blob, nombreExcelCliente(x.clave === '' ? SIN_CLIENTE : x.nombre, hoyISO()));
    sfx('listo');
    if (msg) { msg.className = 'cl-msg ok'; msg.textContent = `Se descargó el Excel con ${nf(x.r.filas.length)} ${x.r.filas.length === 1 ? 'campaña' : 'campañas'}.`; }
  } catch (e) {
    sfx('nada');
    if (msg) {
      msg.className = 'cl-msg error';
      msg.textContent = esVersionNueva(e) ? textoRecargar('armar el Excel') : 'No se pudo armar el Excel. Vuelve a intentarlo.';
    }
  }
  EXPORTANDO = false;
  if (boton) boton.disabled = false;
};

/** Los clics del panel (una vez, al llegar el módulo). */
export const montarClientes = () => {
  acciones({
    'cl-abrir': el => { sfx('nav'); CLAVE = el.dataset.clave ?? null; pintarClientes(); window.scrollTo({ top: 0, behavior: 'instant' }); enfocarTitulo(); },
    'cl-volver': () => { sfx('nav'); CLAVE = null; pintarClientes(); enfocarTitulo(); },
    'cl-periodo': el => {
      if (el.dataset.per === PERIODO) return;
      sfx('click'); PERIODO = el.dataset.per || 'todo'; pintarClientes();
      document.querySelector(`#vClientes .cl-per [data-per="${PERIODO}"]`)?.focus({ preventScroll: true });
    },
    'cl-campana': el => { sfx('nav'); abrirCampanaVista(el.dataset.id); },
    'cl-excel': exportarCliente,
  });
};
