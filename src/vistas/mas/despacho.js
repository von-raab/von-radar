// Despacho (vistas/mas.js): lo que se envió y a quién, de las planillas del courier (M.despachos; solo admin), con su
// buscador y sus filtros. `bar` es la barra con cifra y porcentaje que usa también Auditoría.
import { esc, sinAc, nf, kpi } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { M } from '../../app/estado.js';

export const bar = (lbl, v, tot, flojo) => `<div class="barfila">
  <span>${esc(lbl)}</span>
  <span class="via"><i class="${flojo ? 'flojo' : ''}" style="--w:${Math.min(100, tot ? v/tot*100 : 0)}%"></i></span>
  <span class="n">${nf(v)} · ${tot ? Math.round(v/tot*100) : 0}%</span></div>`;

/* ---------------- despacho ---------------- */
// Se lee al pintar, no al importar el módulo: M.despachos cambia de objeto con cada carga (reemplazarDatos), y un
// admin que abre con la copia local (sin despachos) los recibe con la carga de fondo. El equipo no los carga
// (cargaDespachos de calculo/permisos.js): queda en cero.
const desp = () => M.despachos || {filas: [], n: 0};
export const pintarDesp = () => {
  const D = desp();
  $('despKpis').innerHTML = [
    [nf(D.n), 'envíos cargados', ''],
    [nf(D.bultos), 'bultos', ''],
    [nf(D.cruzados), 'cruzados con la base', D.n ? Math.round(D.cruzados/D.n*100)+'% del total' : ''],
    [nf((D.por_comuna||[]).length), 'comunas distintas', (D.por_comuna||[])[0] ? 'la que más: '+D.por_comuna[0][0] : ''],
  ].map(([v,l,s2],i) => kpi(v, l, s2, i)).join('');

  const maxC = Math.max(...(D.por_comuna||[]).map(x=>x[1]), 1);
  const maxP = Math.max(...(D.por_producto||[]).map(x=>x[1]), 1);
  $('despCols').innerHTML = `
    <div class="hcard"><h4>A qué comunas despachamos</h4>
      <div class="de">Concentración logística: dónde vive la gente a la que le mandamos producto</div>
      ${(D.por_comuna||[]).map(([c,n2]) => bar(c, n2, maxC)).join('')}</div>
    <div class="hcard"><h4>Qué producto sale</h4>
      <div class="de">Tal como viene escrito en la planilla del courier</div>
      ${(D.por_producto||[]).map(([c,n2]) => bar(c.length>34 ? c.slice(0,33)+'…' : c, n2, maxP)).join('')}</div>`;

  const hojas = [...new Set(D.filas.map(f => f.hoja))];
  const comunas = [...new Set(D.filas.map(f => f.comuna).filter(Boolean))].sort();
  // Las opciones se rearman si cambiaron las planillas o las comunas (llegaron los despachos después de pintar con la
  // copia local); lo elegido se mantiene si sigue estando.
  const opciones = (id, lista) => {
    const firma = JSON.stringify(lista);
    if ($(id).dataset.firma === firma) return;
    const elegido = $(id).value;
    $(id).innerHTML = '<option value="">Todas</option>' + lista.map(x => `<option>${esc(x)}</option>`).join('');
    $(id).value = lista.includes(elegido) ? elegido : '';
    $(id).dataset.firma = firma;
  };
  opciones('despHoja', hojas);
  opciones('despComuna', comunas);
  if (!$('despHoja').dataset.listo) {
    $('despHoja').dataset.listo = '1';
    ['despQ','despHoja','despComuna'].forEach(id => $(id).addEventListener('input', despTabla));
  }
  // El encabezado sin filtro es el de esta pintada (despTabla lo guarda de nuevo para volver a él al limpiar el filtro).
  delete $('despDe').dataset.orig;
  $('despDe').innerHTML = `${nf(D.n)} filas de ${ (D.archivos||[]).length } planillas ·
    <b>${nf(D.cruzados)}</b> personas reconocidas en la base
    ${D.rut_malos ? `· <b>${D.rut_malos}</b> con RUT que no valida` : ''}`;
  despTabla();
  $('pieDesp').innerHTML = `<b>De dónde sale esto.</b> Son las planillas de despacho que la
    agencia le entrega al courier: ${(D.archivos||[]).map(esc).join(' · ')}.
    <br>El cruce con la base se hace por <b>RUT</b> y, si no hay, por nombre exacto. Por eso
    ${nf(D.n - D.cruzados)} filas todavía figuran como personas sueltas: o no tienen RUT en la
    planilla, o su nombre está escrito distinto que en la base.
    <br><b>Lo que falta para que esto sea seguimiento de verdad:</b> el estado del envío, la fecha
    de entrega y el número de seguimiento del courier. Con eso la plataforma puede cerrar el
    círculo y avisar quién recibió producto y no publicó.`;
};
export const despTabla = () => {
  const q = sinAc($('despQ').value.trim()), h = $('despHoja').value, c = $('despComuna').value;
  const r = (desp().filas || []).filter(f =>
    (!h || f.hoja === h) && (!c || f.comuna === c) &&
    (!q || sinAc([f.nombre, f.comuna, f.producto, f.lote].join(' ')).includes(q)));
  $('despBody').innerHTML = r.slice(0, 120).map((f,i) => `<tr style="--i:${Math.min(i,12)}">
    <td><b>${esc(f.nombre||'—')}</b>${f.lote ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(f.lote)}</span>`:''}</td>
    <td>${esc(f.comuna||'—')}</td>
    <td style="font-size:12px;color:var(--ink2)">${esc(f.producto||'—')}</td>
    <td class="r">${nf(f.bultos)}</td>
    <td style="font-size:12px;color:var(--ink3)">${esc(f.hoja||'')}</td>
    <td>${f.metaid || f.handle
      ? `<span class="e g">${esc(f.handle || 'sí')}</span>`
      : '<span class="e">no reconocida</span>'}</td></tr>`).join('');
  $('despDe').dataset.n = r.length;
  const cab = $('despDe');
  // El encabezado se reemplaza mientras hay filtro, así que la primera vez se guarda el texto
  // de pintarDesp para poder devolverlo cuando el filtro se limpia.
  if (cab) {
    if (cab.dataset.orig === undefined) cab.dataset.orig = cab.innerHTML;
    cab.innerHTML = (q || h || c)
      ? `${nf(r.length)} filas con este filtro
         ${r.length > 120 ? '· mostrando las primeras 120' : ''}`
      : cab.dataset.orig;
  }
};
