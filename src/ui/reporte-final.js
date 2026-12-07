// S57 · El reporte final pintado: el mismo HTML en el Radar (vistas/reporte-final.js) y en la página pública
// de solo lectura (publico/reporte.js). Recibe lo de calculo/reporte-final.js (reporteFinal) y escribe los textos con
// sus formatos, así las dos dicen exactamente lo mismo. Los estilos compartidos están en estilos/reporte-final.css
// (con tokens --rf-*); cada lado pone los suyos (pantallas/reporte-final-radar.css en el Radar, publico-reporte.css
// afuera).
//
// Las cifras de arriba son tarjetas (no gráficos): el valor grande, la etiqueta y lo que se compara; piezas y
// creadores llevan una barra de avance (publicadas de comprometidas, activos de invitados). "EMV por creador" es una
// sola serie en barras horizontales con el valor escrito al final de cada una (se lee sin pasar el mouse); la tabla
// por creador tiene todos los números.
import '../estilos/reporte-final.css';
import { esc, urlSegura } from './formato.js';
import {
  kpisTexto, avance, fmtNum, fmtPesos, fmtPct, periodoTxt, redesTxt, RED_LBL, TIPO_LBL,
} from '../calculo/reporte-final.js';
import { ESTADO_LBL } from '../calculo/seguimiento.js';

/** Cuántos creadores entran en "EMV por creador". */
const MAX_BARRAS = 10;

const linkCorto = l => String(l).replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '');

/** @param {number | null} v 0..1 @param {string} etiqueta */
const meta = (v, etiqueta) => v == null ? '' : `<span class="rf-meta" role="img" aria-label="${esc(etiqueta)}">
  <i style="--v:${Math.round(v * 1000) / 1000}"></i></span>`;

/**
 * El reporte en HTML.
 * @param {import('../calculo/reporte-final.js').ReporteFinal} r
 * @param {{h: 1 | 2}} [o] el nivel del título (1 en el Radar; 2 en la página pública, que ya tiene su h1)
 */
export const reporteHTML = (r, { h = 1 } = {}) => {
  const b = r.brief, k = r.kpis;
  const H = `h${h}`, S = `h${h + 1}`;
  const kpis = kpisTexto(k).map(c => {
    const barra = c.clave === 'piezas' ? meta(avance(k.piezas, k.comprometidas), `${c.valor} ${c.nota}`)
      : c.clave === 'creadores' ? meta(avance(k.activos, k.invitados), `${c.valor} ${c.nota}`) : '';
    return `<div class="rf-kpi" role="listitem" data-kpi="${c.clave}"><span class="rf-kpi-lbl">${esc(c.etiqueta)}</span>
      <b class="rf-kpi-val">${esc(c.valor)}</b>${barra}<small class="rf-kpi-nota">${esc(c.nota)}</small></div>`;
  }).join('');

  const fila = (dt, dd) => `<div><dt>${esc(dt)}</dt><dd>${dd}</dd></div>`;
  const chips = l => l.map(x => `<span class="rf-chip">${esc(x)}</span>`).join('');
  const brief = [
    fila('Objetivo', b.objetivo ? esc(b.objetivo) : '<span class="rf-nada">Sin objetivo declarado</span>'),
    fila('Fechas', esc(periodoTxt(b))),
    ...(b.cliente ? [fila('Cliente', esc(b.cliente))] : []),
    ...(b.plataformas.length ? [fila('Plataformas', esc(redesTxt(b.plataformas)))] : []),
    ...(b.formatos.length ? [fila('Formatos', chips(b.formatos))] : []),
    ...(b.keywords.length ? [fila('Keywords', chips(b.keywords))] : []),
  ].join('');

  const mejores = r.mejores.length ? `<ol class="rf-mejores">${r.mejores.map((m, i) => `
      <li class="rf-pieza" data-link="${esc(m.link || '')}">
        <div class="rf-pieza-cab"><span class="rf-rank">${i + 1}</span>
          <span class="rf-pieza-quien"><b>@${esc(m.u)}</b><span>${esc([RED_LBL[m.red] || m.red, TIPO_LBL[m.tipo] || m.tipo]
            .filter(Boolean).join(' · ') || 'Publicación')}</span></span></div>
        <dl class="rf-pieza-cifras">
          <div><dt>EMV</dt><dd>${esc(fmtPesos(m.emv))}</dd></div>
          <div><dt>ER</dt><dd>${esc(fmtPct(m.er))}</dd></div>
          <div><dt>Impresiones</dt><dd>${esc(fmtNum(m.impresiones))}</dd></div>
        </dl>
        ${m.link ? `<a class="rf-pieza-link" href="${esc(urlSegura(m.link))}" target="_blank" rel="noopener noreferrer">
          <span>Ver publicación</span><span class="rf-url">${esc(linkCorto(m.link))}</span></a>` : '<span class="rf-nada">Sin link</span>'}
      </li>`).join('')}</ol>`
    : '<p class="rf-vacio">Todavía no hay piezas medidas en esta campaña.</p>';

  const conEmv = r.creadores.filter(c => c.emv).slice(0, MAX_BARRAS);
  const tope = Math.max(...conEmv.map(c => c.emv || 0), 1);
  const barras = conEmv.length ? `<ul class="rf-barras">${conEmv.map(c => `
      <li><span class="rf-barra-quien">@${esc(c.u)}</span>
        <span class="rf-barra-zona"><i class="rf-barra" style="--v:${Math.round((c.emv || 0) / tope * 1000) / 1000}"></i></span>
        <span class="rf-barra-val">${esc(fmtPesos(c.emv))}</span></li>`).join('')}</ul>` : '';

  const tabla = r.creadores.length ? `<div class="rf-tabla"><table>
      <thead><tr><th scope="col">Creador</th><th scope="col">Redes</th><th scope="col">Estado</th>
        <th scope="col" class="r">Piezas</th><th scope="col" class="r">Impresiones</th><th scope="col" class="r">ER</th>
        <th scope="col" class="r">EMV</th></tr></thead>
      <tbody>${r.creadores.map(c => `<tr>
        <th scope="row">@${esc(c.u)}</th><td>${esc(redesTxt(c.redes) || '—')}</td><td>${esc(ESTADO_LBL[c.estado])}</td>
        <td class="r">${esc(fmtNum(c.piezas))}${c.comprometidas ? `<small> de ${esc(fmtNum(c.comprometidas))}</small>` : ''}</td>
        <td class="r">${esc(fmtNum(c.impresiones))}</td><td class="r">${esc(fmtPct(c.er))}</td>
        <td class="r">${esc(fmtPesos(c.emv))}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td></td><td>${esc(fmtNum(k.activos))} de ${esc(fmtNum(k.invitados))} activos</td>
        <td class="r">${esc(fmtNum(k.piezas))}${k.comprometidas ? `<small> de ${esc(fmtNum(k.comprometidas))}</small>` : ''}</td>
        <td class="r">${esc(fmtNum(k.impresiones))}</td><td class="r">${esc(fmtPct(k.er))}</td>
        <td class="r">${esc(fmtPesos(k.emv))}</td></tr></tfoot></table></div>`
    : '<p class="rf-vacio">Esta campaña no tiene creadores.</p>';

  return `<article class="rf" aria-labelledby="rfTit">
    <header class="rf-cab">
      <p class="rf-marca"><span class="rf-cuadro" aria-hidden="true"></span>Von Raab · Reporte final</p>
      <${H} class="rf-tit" id="rfTit" tabindex="-1">${esc(b.nombre)}</${H}>
      <p class="rf-sub">${esc([b.cliente, periodoTxt(b)].filter(Boolean).join(' · '))}</p>
    </header>
    <section class="rf-kpis" id="rfKpis" role="list" aria-label="Cifras de la campaña">${kpis}</section>
    <section class="rf-bloque rf-brief" aria-labelledby="rfBriefTit"><${S} id="rfBriefTit">Brief</${S}><dl>${brief}</dl></section>
    <section class="rf-bloque" id="rfMejores" aria-labelledby="rfMejTit">
      <${S} id="rfMejTit">Los mejores contenidos</${S}>
      ${r.mejores.length ? `<p class="rf-bajada">${r.mejores.length === 1 ? 'La pieza medida de la campaña.'
        : `Las ${r.mejores.length} piezas con más EMV; a igual EMV, la de mejor ER.`}</p>` : ''}
      ${mejores}</section>
    ${barras ? `<section class="rf-bloque" aria-labelledby="rfEmvTit"><${S} id="rfEmvTit">EMV por creador</${S}>${barras}</section>` : ''}
    <section class="rf-bloque" id="rfCreadores" aria-labelledby="rfCreTit"><${S} id="rfCreTit">Por creador</${S}>${tabla}</section>
  </article>`;
};
