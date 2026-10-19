// Creadores: el buscador, las etiquetas y los filtros, la grilla de plantillas (o la lista) y el
// paginador. La plantilla (carta) y sus insignias (badges) viven acá y las usan también el Home y
// la ficha.
import { esc, urlSegura, sinAc, nf, kf, pf, p0, clp, clpk } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { imgFoto } from '../ui/fotos.js';
import { RED, logo } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { tend } from '../ui/tendencias.js';
import { cargar } from '../ui/cargar.js';
import { acciones } from '../ui/acciones.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { P, F, erRank } from '../estado.js';
import { registrar } from '../datos/actividad.js';
import { abrir } from './ficha.js';
import { cmpChip } from './duelo.js';
import { persDe } from './alta-editor.js';

/* ================= LA PLANTILLA ================= */
// Las etiquetas de la plantilla van como siglas (A las muestra así); data-b trae la palabra que muestra B.
const ETQ_B = {'ENG':'Eng.', 'ENG·D':'Eng. decl.', 'LIKES':'Likes', 'COM':'Coment.', 'MUJ':'Mujeres', 'CHILE':'Chile', 'EMV':'EMV'};
export const carta = p => {
  const s = (b,l) => `<li><b>${b}</b><span data-b="${ETQ_B[l] || l}">${l}</span></li>`;
  const ci = p.ciudades?.[0];
  return `<div class="carta t-${p.tier}" data-accion="ficha" data-id="${esc(p.id)}" role="button" tabindex="0"
    aria-label="Plantilla de ${esc(p.u)}">
    <div class="cbg"></div>
    <div class="cin">
      <div class="ctop">
        <div class="cizq">
          <div class="credes">${p.cuentas.map(c => c.link
            ? `<a href="${esc(urlSegura(c.link))}" target="_blank" rel="noopener" title="${esc(RED[c.red]||c.red)}"
                 data-accion="red" aria-label="Abrir ${esc(RED[c.red]||c.red)}">
                 <svg viewBox="0 0 24 24"><use href="#l-${c.red}"/></svg></a>`
            : `<span title="${esc(RED[c.red]||c.red)}"><svg viewBox="0 0 24 24"><use href="#l-${c.red}"/></svg></span>`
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
        <ul>${s(pf(p.er) + (p.er != null && !p.erOk ? '*' : ''), p.er_decl ? 'ENG·D' : 'ENG')}${s(kf(p.likes || null), 'LIKES')}${s(kf(p.coms || null), 'COM')}</ul>
        <span class="vsep"></span>
        <ul>${s(p0(p.muj), 'MUJ')}${s(p0(p.chl), 'CHILE')}${s(clpk(p.emv_hist), 'EMV')}</ul>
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
]
// Deja los botones de etiqueta como están los filtros (los pone Kal con "Llévame ahí").
export const sincronizarTags = () => document.querySelectorAll('.tag').forEach(b =>
  b.setAttribute('aria-pressed', String(!!(F[b.dataset.t] && F[b.dataset.t].has(b.dataset.v)))));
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
    return true;
  });
};
const ORD = {seg:p=>-(p.seg??-1), er:p=>-erRank(p), emv:p=>-(p.emv_hist??-1), muj:p=>-(p.muj??-1)};
const grid = document.getElementById('grid'), lbody = document.getElementById('lbody');
let ULT = [], ULT_N = 1;
// Con miles de plantillas, dibujarlas todas de una vez congela el navegador: se pagina de a 40.
const POR_PAGINA = 40;
let PAG = 1;
export const render = () => {
  let r = filtrar();
  const hay = F.q || F.red.size || F.tramo.size || F.flag.size || F.comunaSel || F.nichoSel;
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
  pintarPaginas(paginas, r.length, desde, mostrar.length);
  if (!r.length && ULT_N) sfx('nada');
  ULT_N = r.length;
  document.getElementById('nores').classList.toggle('oculto', r.length > 0);
  const lista = document.getElementById('bLista').getAttribute('aria-pressed') === 'true';
  grid.classList.toggle('oculto', lista);
  document.getElementById('listaw').classList.toggle('oculto', !lista || !r.length);
  if (lista) {
    lbody.innerHTML = mostrar.map(p => {
      const ci = p.ciudades?.[0];
      return `<tr data-accion="ficha" data-id="${esc(p.id)}">
        <td><b>${esc(p.u)}</b>${p.nom ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(p.nom)}</span>`:''}</td>
        <td>${p.cuentas.map(c => logo(c.red)).join(' ')}</td>
        <td class="r">${nf(p.seg)}</td>
        <td><span class="trchip ${p.tier}">${esc(p.tramo)}</span></td>
        <td class="r">${pf(p.er)}</td>
        <td style="font-size:12px;color:var(--ink2)">${p0(p.muj)} muj · ${esc(p.edad_top||'—')}</td>
        <td style="font-size:12px;color:var(--ink2)">${ci && ci[0] ? esc(ci[0]) : '—'}</td>
        <td class="r">${clp(p.emv_hist)}</td>
        <td>${p.activado ? '<span class="e g">activada</span>':''}
            ${p.ficha_envio ? '<span class="e k">ficha</span>':''}</td></tr>`;
    }).join('');
  } else {
    grid.innerHTML = mostrar.map((p,i) =>
      `<div class="item" style="--i:${i}">${carta(p)}${badges(p)}</div>`).join('');
  }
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
  });
  document.getElementById('tags').innerHTML = ETQ.map(e => e.sep ? '<span class="tsep"></span>' :
    `<button class="tag" aria-pressed="false" data-t="${e.t}" data-v="${esc(e.v)}">
    ${e.ico ? logo(e.v) : ''}${esc(e.l)}</button>`).join('');
  document.querySelectorAll('#tags .tag').forEach(b => b.onclick = () => {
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
  q.addEventListener('input', () => { F.q = q.value.trim(); PAG = 1; renderPronto(); qEscrita = true;
    // con la caja vacía se terminó esa consulta: volver a buscar lo mismo es otra
    if (!F.q) qContada = '';
    clearTimeout(qEspera); qEspera = setTimeout(contarBusqueda, 1000); });
  q.addEventListener('blur', () => { clearTimeout(qEspera); contarBusqueda(); });
  q.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    renderYa();
    if (ULT.length) abrir(ULT[0].id);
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
