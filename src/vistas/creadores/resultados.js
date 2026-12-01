// Creadores (vistas/creadores.js): lo que se ve. La plantilla de cada creador (carta) y sus insignias (badges), que
// usan también el Home y la ficha; la grilla de plantillas o la lista con los resultados (render) y el paginador.
import { esc, urlSegura, nf, kf, pf, p0, clp, clpk, erHtml } from '../../ui/formato.js';
import { $, ponerHTML } from '../../ui/dom.js';
import { imgFoto } from '../../ui/fotos.js';
import { RED, logo, usoRed } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { tend } from '../../ui/tendencias.js';
import { TRAMO_LBL } from '../../calculo/personas.js';
import { engPor100, engPor1000, promedioUltimas } from '../../calculo/plantilla.js';
import { erImposible, porQueErImposible, ER_A_REVISAR } from '../../calculo/engagement.js';
import { paginasAMostrar } from '../../calculo/paginador.js';
import { P, F, erRank, todasCampanas } from '../../app/estado.js';
import { frescuraPerfil, fechaExport } from '../../calculo/frescura.js';
import { hoyISO } from '../../ui/fechas.js';
import { cmpChip } from '../duelo.js';
import { persDe } from '../alta-editor.js';
import { casillaSel } from '../../ui/seleccion.js';
import { pagina, irAPagina, anotarResultados, fijarRender, pintarTags, tramoComoRango, filtrar } from './busqueda.js';
import { armando, ELEGIDOS, casilla, pintarArmar, loteOn, elegido, loteCasilla, sinLosDelDestino, pintarOcultar,
  pintarLote } from './seleccion.js';
import { pintarGuardados } from './guardados.js';

/* ================= LA PLANTILLA ================= */
// Un número con un decimal, como lo escribe el país: 3,2. Sin dato, la raya. También en la ficha.
export const d1 = n => n == null ? '—' : n.toLocaleString('es-CL', {minimumFractionDigits:1, maximumFractionDigits:1});
// Las medidas de la plantilla (S34, PRD v2 §5): el engagement por cada 100 y por cada 1.000 seguidores, y los likes y
// comentarios promedio de sus últimas 5 piezas con nosotros (las de la tabla `piezas`; sin piezas, la raya).
const medidasCarta = (p, s) => {
  const u = promedioUltimas(p.top_posts, 5);
  // UX-15 (S117): sin piezas, el globo lo dice tal cual (antes: "likes promedio de sin piezas con nosotros todavía")
  const globo = que => (u.n ? `${que} promedio de sus últimas ${u.n === 1 ? 'pieza' : u.n + ' piezas'} con nosotros`
    : 'Sin piezas con nosotros todavía');
  const decl = p.er_decl ? ' (declarado)' : '';
  // el asterisco: un engagement sobre el tope de confiabilidad se mira con lupa
  const lupa = p.er != null && !p.erOk ? '*' : '';
  // mejoras (er-imposible-a-revisar): uno de 100 % o más no es una cifra: "a revisar", y el porqué al pasar el mouse
  const raro = erImposible(p.er);
  const revisar = `<span class="er-revisar">${ER_A_REVISAR}</span>`, porque = raro ? porQueErImposible(pf(p.er)) : '';
  return `<ul>${s(raro ? revisar : d1(engPor100(p)) + lupa, 'Eng/100',
    raro ? porque : `interacciones por cada 100 seguidores${decl}${lupa ? ' · sobre el tope: mirar con lupa' : ''}`)}${
    s(raro ? revisar : d1(engPor1000(p)) + lupa, 'Eng/1000', raro ? porque : `interacciones por cada 1.000 seguidores${decl}`)}${
    s(kf(u.likes), 'Likes collab', globo('likes'))}${s(kf(u.coms), 'Coment. collab', globo('comentarios'))}</ul>
        <span class="vsep"></span>
        <ul>${s(p0(p.muj), 'Mujeres')}${s(p0(p.chl), 'Chile')}${s(clpk(p.emv_hist), 'EMV')}</ul>`;
};
/**
 * La plantilla de una persona. `accion` es lo que hace el clic (por defecto abre la ficha; el modo
 * "armar campaña" de B la marca; '' en la ficha, donde no hace nada).
 * UX-9 (S117): es un <article> con nombre, no un role="button" con enlaces adentro. Lo que se enfoca y se aprieta con
 * el teclado es el botón del nombre (.carta-abrir, con la misma acción); con el mouse, la tarjeta entera hace lo mismo
 * (su data-accion), y las redes, el ⇄ y la casilla siguen con su propio clic.
 * @param {object} p
 * @param {{accion?: string}} [op]
 */
export const carta = (p, {accion = 'ficha'} = {}) => {
  const s = (b,l,t) => `<li${t ? ` title="${esc(t)}"` : ''}><b>${b}</b><span>${esc(l)}</span></li>`;
  const ci = p.ciudades?.[0];
  const nombre = esc(p.u || '—');
  const que = accion === 'elegir' ? `Elegir a ${esc(p.u)}` : `Abrir la plantilla de ${esc(p.u)}`;
  return `<article class="carta t-${p.tier}"${accion ? ` data-accion="${esc(accion)}"` : ''} data-id="${esc(p.id)}"
    aria-label="Plantilla de ${esc(p.u)}">
    <div class="cin">
      <div class="ctop">
        <div class="cizq">
          <div class="credes">${p.cuentas.map(c => c.link
            ? `<a href="${esc(urlSegura(c.link))}" target="_blank" rel="noopener" title="${esc(RED[c.red]||c.red)}"
                 data-accion="red" aria-label="Abrir ${esc(RED[c.red]||c.red)}">
                 <svg viewBox="0 0 24 24">${usoRed(c.red)}</svg></a>`
            : `<span title="${esc(RED[c.red]||c.red)}"><svg viewBox="0 0 24 24">${usoRed(c.red)}</svg></span>`
            ).join('')}</div>
          <span class="cseg">${kf(p.seg)}</span>
          ${(() => { const t = tend(p,'seg'); return t ? `<span class="ctend ${t.v>=0?'up':'dn'}"
            title="variación real">${
            t.v>=0?'▲':'▼'} ${pf(Math.abs(t.v),1)}</span>` : ''; })()}
          <span class="ctramo">${esc((TRAMO_LBL[p.tramo]||'').toUpperCase())}</span>
        </div>
        <div class="cfoto"><div class="ranura">
          ${p.foto ? imgFoto(p)
            : `<span class="ini">${esc(p.ini)}</span>`}
        </div></div>
      </div>
      <div class="cnom">
        ${p.nom ? `<div class="real${p.nom.trim().toLowerCase() === String(p.u || '').trim().toLowerCase() ? ' repite' : ''}">${esc(p.nom)}</div>` : ''}
        <div class="h">${accion ? `<button type="button" class="carta-abrir" data-accion="${esc(accion)}" data-id="${esc(p.id)}"
          aria-label="${que}">${nombre}</button>` : nombre}</div>
      </div>
      <div class="cstats">
        ${medidasCarta(p, s)}
      </div>
      <div class="cpie"><div class="txt">${
        ci && ci[0] ? esc(ci[0]) + (ci[1] != null ? ' ' + p0(ci[1]) : '')
        : p.comuna ? esc(p.comuna)
        : p.edad_top ? esc(p.edad_top)
        : p.contacto?.nicho ? esc(p.contacto.nicho) : '—'
      }</div></div>
    </div>
  </article>`;
};
export const badges = p => {
  const b = [];
  if (p.activado) b.push(`<span class="bdg g">${p.n_camp > 1 ? p.n_camp+' campañas' : 'ya trabajó'}</span>`);
  else if (p.invitada) b.push('<span class="bdg">invitada</span>');
  if (p.ficha_envio) b.push('<span class="bdg">con ficha</span>');
  if (p.sc) b.push('<span class="bdg w">solo ficha</span>');
  const pe = persDe(p.id).slice(0,3);
  return `<div class="cbadges">${b.join('')}${cmpChip(p)}</div>` +
    (pe.length ? `<div class="cpers">${pe.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '');
};

/* ================= LOS RESULTADOS ================= */
const ORD = {seg:p=>-(p.seg??-1), er:p=>-erRank(p), emv:p=>-(p.emv_hist??-1), muj:p=>-(p.muj??-1)};
const grid = document.getElementById('grid'), lbody = document.getElementById('lbody');
let ULT_N = 1;
// Con miles de plantillas, dibujarlas todas de una vez congela el navegador: se pagina de a 40.
const POR_PAGINA = 40;

export const render = () => {
  pintarTags();
  tramoComoRango();
  let r = sinLosDelDestino(filtrar());
  const hay = F.q || F.red.size || F.tramo.size || F.flag.size || F.comunaSel || F.nichoSel
    || F.segDesde != null || F.segHasta != null || F.ocultarEn;
  if (F.orden === 'u') r.sort((a,b) => (a.u||'').localeCompare(b.u||'','es'));
  else r.sort((a,b) => ORD[F.orden](a) - ORD[F.orden](b));
  anotarResultados(r);
  const paginas = Math.max(1, Math.ceil(r.length / POR_PAGINA));
  if (pagina() > paginas) irAPagina(paginas);
  const desde = (pagina()-1)*POR_PAGINA;
  const mostrar = r.slice(desde, desde + POR_PAGINA);
  document.getElementById('rtit').textContent = hay ? 'Resultados' : 'Destacados';
  document.getElementById('rc').textContent = hay
    ? `${nf(r.length)} creadores · ${nf(r.reduce((s,p)=>s+p.cuentas.length,0))} cuentas · ` +
      `viendo ${nf(desde+1)}–${nf(desde+mostrar.length)}`
    : `${nf(P.length)} creadores · viendo ${nf(desde+1)}–${nf(desde+mostrar.length)}, ordenados por ` +
      `${$('orden').options[$('orden').selectedIndex].text.toLowerCase()}`;
  // S94: de qué fecha son los seguidores y el ER ("Seguidores y ER al 2 nov (export)")
  const fresca = frescuraPerfil({ export: fechaExport(todasCampanas()), hoy: hoyISO() });
  if (fresca) document.getElementById('rc').textContent += ` · ${fresca.texto}`;
  pintarPaginas(paginas, r.length, desde, mostrar.length);
  if (!r.length && ULT_N) sfx('nada');
  ULT_N = r.length;
  document.getElementById('nores').classList.toggle('oculto', r.length > 0);
  const lista = document.getElementById('bLista').getAttribute('aria-pressed') === 'true';
  grid.classList.toggle('oculto', lista);
  document.getElementById('listaw').classList.toggle('oculto', !lista || !r.length);
  // S43 → S83: cada fila y cada tarjeta lleva su casilla; la selección no se limpia al cambiar los filtros
  const conLote = loteOn();
  pintarOcultar();
  if (lista) {
    // 2026-11-17: con los mismos resultados (un repintado por un cambio en vivo) no se reemplazan las filas
    ponerHTML(lbody, mostrar.map(p => {
      const ci = p.ciudades?.[0];
      return `<tr data-accion="ficha" data-id="${esc(p.id)}"${conLote ? ` data-sel-id="${esc(p.id)}"` : ''}${
        conLote && elegido(p.id) ? ' class="elegida"' : ''}>${conLote ? loteCasilla(p) : ''}
        <td><button type="button" class="lnk" data-accion="ficha" data-id="${esc(p.id)}">${esc(p.u)}</button>${p.nom ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(p.nom)}</span>`:''}</td>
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
// Paginador: primera, algunas alrededor de la actual, última. Sin renderizar miles de cartas.
const pintarPaginas = (paginas, total, desde, cuantas) => {
  const w = $('masw');
  w.classList.toggle('oculto', paginas <= 1);
  if (paginas <= 1) { w.innerHTML = ''; return; }
  const PAG = pagina();
  const lista = paginasAMostrar(PAG, paginas);   // calculo/paginador.js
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
// las otras partes repintan con repintar() de busqueda.js, que llama a este render
fijarRender(render);
