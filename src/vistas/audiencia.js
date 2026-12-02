// Análisis de audiencia: el informe de una cuenta (medido y lo que se completa a mano), el
// selector de creador y el histograma de engagement contra la base. Lo medido sale de P; lo que se
// completa a mano se guarda por cuenta en la base del equipo (cuentas.audiencia_manual, S19).
import { esc, sinAc, nf, kf, pf, p0, clp, numCL, erHtml, erCopia } from '../ui/formato.js';
import { guardando } from '../ui/guardado.js';
import { guardarAudiencia } from '../datos/trabajo.js';
import { copiarBtn } from '../ui/copiar.js';
import { $, ponerHTML } from '../ui/dom.js';
import { RED, logo } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { tend, flecha } from '../ui/tendencias.js';
import { EDADES, TRAMO_LBL, personaDeCuenta } from '../calculo/personas.js';
import { ER_BINS, erBin, percentilEmp, erConfiable as erConfiableCon } from '../calculo/engagement.js';
import { P, PID, CFG, T, invalidarFitER, versionP } from '../estado.js';
import { armarIndice, buscarEnIndice } from '../calculo/buscador.js';
import { invalidarUniversos } from './estadistica.js';

const bandera = iso => !iso || iso.length !== 2 ? '' :
  String.fromCodePoint(...[...iso.toUpperCase()].map(ch => 127397 + ch.charCodeAt(0)));

// Campos que todavía no llegan medidos. Se completan a mano y quedan guardados.
const A_NUM = [
  ['cobertura',  'Cobertura promedio',      '26,7 %'],
  ['saturacion', 'Tasa de saturación',      '0,74 %'],
  ['frecuencia', 'Publicaciones por semana','2,2'],
  ['autentico',  'Usuarios auténticos',     '68,85 %'],
  ['views_prom', 'Views promedio',          '143000'],
  ['views_min',  'Views mínimo',            '51800'],
  ['views_max',  'Views máximo',            '525000'],
  ['likes_min',  'Likes mínimo',            '1370'],
  ['likes_max',  'Likes máximo',            '21900'],
  ['com_min',    'Comentarios mínimo',      '18'],
  ['com_max',    'Comentarios máximo',      '370'],
];
const A_LIS = [
  ['intereses','Top intereses','Friends, Family & Relationships, 35\nTravel, Tourism & Aviation, 30\nFitness & Yoga, 28'],
  ['idiomas',  'Top idiomas',  'Español, 95\nInglés, 4'],
  ['tags',     'Top hashtags', 'salud, 72\nnutrición, 23\nsueño, 22'],
  ['marcasX',  'Marcas que menciona', 'ninaricci, 12\nuncast.live, 2'],
  ['paisesX',  'Países (lista completa)','Argentina, 45\nEspaña, 11\nChile, 9'],
  ['ciudadesX','Ciudades (lista completa)','Buenos Aires, 14\nSantiago, 4\nRosario, 2'],
];
// La clave es `<persona>|<red>`: el análisis es de una cuenta, no de la persona. En un creador fundido, la persona es la
// fila de esa cuenta (personaDeCuenta), no la de la base: ahí está guardado y ahí se guarda (revisión 2026-11-16, #3).
const aLeer = k => T.aud[k] || {};
// Se ve al tiro y se guarda en la base; si no se puede, vuelve lo de antes y el indicador dice por qué.
const aGuardar = (k, d) => {
  const antes = T.aud[k];
  T.aud[k] = d;
  const corte = k.lastIndexOf('|');
  return guardando(guardarAudiencia(k.slice(0, corte), k.slice(corte + 1), d), 'el análisis de audiencia', { id: k }).then(r => {
    if (!r.ok && T.aud[k] === d) { if (antes) T.aud[k] = antes; else delete T.aud[k]; if (A_ACT?.clave === k) aInforme(); }
    return r;
  });
};
const aParse = txt => (txt||'').split('\n').map(l => {
    const m = l.match(/^\s*(.+?)\s*[,;:\t]\s*([\d.,]+)\s*%?\s*$/);
    if (m) return [m[1], parseFloat(m[2].replace(',','.'))/100];
    const t = l.trim(); return t ? [t, null] : null;
  }).filter(Boolean).sort((a,b) => (b[1]??-1)-(a[1]??-1));

// Qué engagement entra a la base: medido, no negativo (un negativo no cae en ninguna barra),
// bajo el tope vigente y bajo 100 % (calculo/engagement.js). Lo usan el histograma y el informe: una cuenta se
// compara contra la base solo si estaría en ella.
const erConfiable = er => erConfiableCon(er, CFG.er_tope);
// Las cuentas del histograma dependen de CFG.er_tope, así que se calculan a pedido y el
// caché se bota al guardar la configuración (invalidarCachesER).
export let ER_BASE;
export const erBase = () => {
  if (ER_BASE) return ER_BASE;
  const todos = [];
  P.filter(p => !p.sc).forEach(p => p.cuentas.forEach(c => {
    if (erConfiable(c.er)) todos.push(c.er); }));
  const histo = ER_BINS.map(() => 0);
  todos.forEach(v => { const i = erBin(v); if (i >= 0) histo[i]++; });
  ER_BASE = {todos, histo, maxBin: Math.max(...histo, 1)};
  return ER_BASE;
};
// El histograma y el ajuste del duelo se calculan con el tope vigente: si cambia, sobran.
export const invalidarCachesER = () => { invalidarFitER(); invalidarUniversos(); ER_BASE = undefined; };
// null sin valor o con la base vacía: contra nada no se puede estar "sobre el 0%"
export const erPercentil = v => percentilEmp(v, erBase().todos);

let A_ACT = null;   // {p, c, clave}
export let A_ID = null;    // metaid elegido en el selector
export const aRellenarRedes = p => {
  $('aRed').innerHTML = p.cuentas.map((c,i) =>
    `<option value="${i}">${esc(RED[c.red]||c.red)} · ${esc(c.u||'')} · ${kf(c.seg)}</option>`).join('');
};
const aBuscarPersona = () => A_ID ? PID.get(A_ID) : null;
export const pkPintarBtn = () => {
  const p = aBuscarPersona();
  $('aPkAv').textContent = p ? p.ini : '·';
  $('aPkAv').className = 'pkav' + (p ? ' trchip ' + p.tier : '');
  $('aPkLbl').innerHTML = p
    ? `${esc(p.u)}<small>${esc(TRAMO_LBL[p.tramo]||'')} · ${kf(p.seg)} seguidores</small>`
    : 'Elegir creador…';
};
// 2026-11-17: el selector buscaba normalizando, filtrando y ordenando las 6.504 personas en cada tecla. Ahora el
// texto normalizado y el orden por seguidores se arman una vez (calculo/buscador.js) y se rearman solo si cambian las
// personas (versionP: una carga, una edición, un alta; `P.length` por si acaso); cada tecla recorre el índice hasta
// juntar 60. Lo que se escribe rápido se pinta una vez, al parar (PK_ESPERA); Enter no espera.
const PK_TOPE = 60, PK_ESPERA = 90;
let pkIndice = null, pkVersion = -1, pkLargo = -1, pkReloj = 0;
const pkBuscar = t => {
  if (!pkIndice || pkVersion !== versionP() || pkLargo !== P.length) {
    pkIndice = armarIndice(P, p => sinAc([p.u, p.nom, p.cuentas.map(c=>c.u).join(' '), p.ciudades?.[0]?.[0]].join(' ')),
      (a, b) => (b.seg||0)-(a.seg||0));
    pkVersion = versionP(); pkLargo = P.length;
  }
  return buscarEnIndice(pkIndice, t, PK_TOPE);
};
const pkPintarLista = () => {
  clearTimeout(pkReloj); pkReloj = 0;
  const ver = pkBuscar(sinAc($('aPkQ').value.trim()));
  // con la misma lista (otra letra que sigue sin calzar con nadie) no se rearman las filas
  if (!ponerHTML($('aPkList'), ver.length ? ver.map(p => `<div class="pkrow" role="option"
      aria-selected="${p.id === A_ID}" data-pk="${esc(p.id)}">
      <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
      <span class="nm"><b>${esc(p.u)}</b><span>${p.cuentas.map(c=>RED[c.red]).join(' + ')}${
        p.ciudades?.[0]?.[0] ? ' · '+esc(p.ciudades[0][0]) : ''}</span></span>
      <span class="sg">${kf(p.seg)}</span></div>`).join('')
    : '<div class="vacia" style="padding:22px">Nadie calza con eso.</div>')) return;
  $('aPkList').querySelectorAll('[data-pk]').forEach(el => el.onclick = () => {
    A_ID = el.dataset.pk; sfx('click');
    const p = aBuscarPersona();
    if (p) aRellenarRedes(p);
    pkAbrir(false); pkPintarBtn(); aInforme();
  });
};
const pkAbrir = on => {
  $('aPkDrop').classList.toggle('oculto', !on);
  $('aPickBtn').setAttribute('aria-expanded', String(on));
  if (on) { $('aPkQ').value = ''; pkPintarLista(); $('aPkQ').focus(); }
};
const metroL = (l,v,top,ban='') => `<div class="metro"><span class="lab">${ban ? `<span class="bandera">${ban}</span> ` : ''}${esc(l)}</span>
  <span class="via"><i class="${top?'top':''}" style="width:${v == null ? 0 : Math.min(100,v*100)}%"></i></span>
  <span class="val">${v == null ? '—' : pf(v,0)}</span></div>`;

export const aInforme = () => {
  const p = aBuscarPersona();
  if (!p) { $('aInf').innerHTML = '<div class="bloque ancho"><h4>Elige un creador</h4>' +
    '<p class="nota" style="margin:0">Aprieta <b>Elegir creador</b> arriba: la lista trae los ' +
    nf(P.length) + ' de la base, buscables por nombre o ciudad.</p></div>'; return; }
  if (!$('aRed').options.length || !p.cuentas[+$('aRed').value]) aRellenarRedes(p);
  const ci = Math.min(p.cuentas.length-1, Math.max(0, +$('aRed').value || 0));
  const c = p.cuentas[ci];
  const clave = personaDeCuenta(p, c) + '|' + c.red;
  A_ACT = {p, c, clave};
  const G = aLeer(clave);
  const pctN = k => { const v = numCL(String(G[k]??'').replace('%','')); return isFinite(v) ? v/100 : null; };
  const numN = k => { const v = numCL(G[k]); return isFinite(v) ? v : null; };
  const e = c.edades || [], mxE = Math.max(...e.map(v=>v||0), 0);
  const f = c.muj != null ? Math.round(c.muj*100) : null;
  const EB = erBase();
  // el percentil y la barra "acá" usan la misma condición que la base (erConfiable): 0% también
  // es un engagement medido, y antes marcaba la barra pero decía que no había con qué comparar
  const comparable = erConfiable(c.er);
  const pc = comparable ? erPercentil(c.er) : null;
  const binYo = comparable ? erBin(c.er) : -1;
  const vd = pc == null ? null : pc >= 70 ? 'alto' : pc >= 35 ? 'medio' : 'bajo';

  const listas = A_LIS.map(([k,l,ph]) => {
    const datos = aParse(G[k]);
    return {k, l, ph, datos};
  });
  const lista = k => listas.find(x => x.k === k);
  const pintaLista = (k, vacio) => {
    const L = lista(k);
    return L.datos.length
      ? `<div class="metros ancho">${L.datos.slice(0,8).map((d,i) =>
          metroL(d[0], d[1], i===0)).join('')}</div>`
      : `<p class="nota" style="margin:0">${vacio}</p>`;
  };

  $('aInf').innerHTML = `
  <div class="tapa">
    <span class="ini">${esc(p.ini)}</span>
    <div><h3>${esc(c.u || p.u)}</h3>
      <div class="sub">${logo(c.red)} ${esc(RED[c.red]||c.red)}${p.nom ? ' · '+esc(p.nom) : ''} ·
        ${esc(TRAMO_LBL[p.tramo]||'')}${p.cuentas.length > 1 ? ' · '+p.cuentas.length+' cuentas en total' : ''}</div></div>
    <div class="cifras">
      <div><b>${kf(c.seg)}</b><span>seguidores ${flecha(tend(p,'seg'))}</span></div>
      <div><b>${erHtml(c.er)}</b><span>engagement</span></div>
      <div><b>${nf(c.posts)}</b><span>publicaciones</span></div>
    </div>
  </div>

  <div class="bloque">
    <h4>Estadísticas de la cuenta</h4>
    <div class="de">Medido</div>
    <div class="duo tres">
      <div class="st"><b>${nf(c.seg)}</b><span>seguidores</span></div>
      <div class="st"><b>${erHtml(c.er)}</b><span>engagement</span></div>
      <div class="st"><b>${nf(c.posts)}</b><span>publicaciones</span></div>
      <div class="st"><b>${nf(c.likes||null)}</b><span>likes prom.</span></div>
      <div class="st"><b>${nf(c.coms||null)}</b><span>coment. prom.</span></div>
      <div class="st"><b>${c.score != null ? pf(c.score,0) : '—'}</b><span>audience score</span></div>
    </div>
    <div class="duo tres">
      <div class="st"><b>${pctN('cobertura') != null ? pf(pctN('cobertura'),1) : '—'}</b><span>cobertura prom.</span></div>
      <div class="st"><b>${pctN('saturacion') != null ? pf(pctN('saturacion'),2) : '—'}</b><span>saturación</span></div>
      <div class="st"><b>${numN('frecuencia') ?? '—'}</b><span>posts / semana</span></div>
      <div class="st"><b>${kf(numN('views_prom'))}</b><span>views prom.</span></div>
      <div class="st"><b>${kf(numN('views_min'))}</b><span>views mínimo</span></div>
      <div class="st"><b>${kf(numN('views_max'))}</b><span>views máximo</span></div>
    </div>
    <p class="nota" style="margin:0">Las seis de arriba salen de la base. Las seis de abajo todavía
      no llegan medidas: se completan más abajo y quedan guardadas en la ficha.</p>
  </div>

  <div class="bloque">
    <h4>Engagement contra nuestra base</h4>
    <div class="de">${nf(EB.todos.length)} cuentas con engagement confiable</div>
    <div class="hist">${EB.histo.map((n,i) => `<div class="bar ${i===binYo?'yo':''}">
      ${i===binYo ? '<em>acá</em>' : ''}
      <i style="height:${Math.max(2, n/EB.maxBin*100)}%" title="${n} cuentas"></i></div>`).join('')}</div>
    <div class="histx">${ER_BINS.map((lo,i) =>
      `<span>${(lo*100).toLocaleString('es-CL',{maximumFractionDigits:0})}${
        i === ER_BINS.length-1 ? '+' : ''}</span>`).join('')}</div>
    <p class="nota" style="margin:10px 0 0">
      ${pc != null ? `<span class="vd ${vd}">${vd === 'alto' ? 'Alto' : vd === 'medio' ? 'Medio' : 'Bajo'}</span>
        Su ${pf(c.er)} está sobre el <b>${pc}%</b> de nuestras cuentas.`
      : 'Sin engagement confiable para comparar.'}
      El eje muestra el engagement en % — el mismo corte que se usa para decir
      <i>“medium, compared to similar profiles”</i>, pero medido contra <b>nuestra</b> cartera.</p>
  </div>

  <div class="bloque">
    <h4>Género y edad</h4>
    <div class="de">Medido · audiencia de seguidores</div>
    ${f != null ? `<div class="gen">
      <div class="genbar"><i style="width:${f}%;background:var(--negro)"></i>
        <i style="width:${100-f}%;background:var(--vr)"></i></div>
      <div class="genlab"><span>Mujeres ${f}%</span><span>Hombres ${100-f}%</span></div></div>`
    : '<p class="nota">Sin datos de género.</p>'}
    ${e.some(v=>v) ? `<div class="metros">${EDADES.map((n,i) =>
      metroL(n, e[i], (e[i]||0) === mxE)).join('')}</div>` : ''}
    <p class="nota" style="margin:12px 0 0">La medición entrega el género y la edad por
      separado, nunca cruzados: con esto no se puede decir qué parte de la audiencia son
      mujeres de 25 a 34. Si el cliente lo pide, hay que pedirle al creador la captura de su
      propio panel.</p>
  </div>

  <div class="bloque">
    <h4>Calidad de audiencia</h4>
    <div class="de">Parte medido, parte completado a mano</div>
    <div class="duo">
      <div class="st"><b>${c.score != null ? pf(c.score,1) : '—'}</b><span>calidad de audiencia</span></div>
      <div class="st"><b>${pctN('autentico') != null ? pf(pctN('autentico'),2) : '—'}</b><span>usuarios auténticos</span></div>
    </div>
    <h4 style="margin-top:16px">Idiomas</h4>
    <div class="de">Se completa a mano</div>
    ${pintaLista('idiomas','Pega los idiomas del informe abajo y aparecen acá.')}
  </div>

  <div class="bloque">
    <h4>Ubicación</h4>
    <div class="de">Top 3 del export · la lista larga viene del informe</div>
    ${(c.paises||[]).some(x=>x&&x[0]) ? `<div class="metros">${
      c.paises.filter(x=>x&&x[0]).map((x,i) => metroL(x[0], x[1], i===0, bandera(x[0]))).join('')}</div>` : ''}
    ${(c.ciudades||[]).some(x=>x&&x[0]) ? `<div class="metros" style="margin-top:12px">${
      c.ciudades.filter(x=>x&&x[0]).map((x,i) => metroL(x[0], x[1], i===0)).join('')}</div>` : ''}
    ${lista('paisesX').datos.length ? `<h4 style="margin-top:16px">Países (informe)</h4>
      <div class="metros ancho">${lista('paisesX').datos.slice(0,10).map((d,i) => metroL(d[0], d[1], i===0)).join('')}</div>`:''}
    ${lista('ciudadesX').datos.length ? `<h4 style="margin-top:16px">Ciudades (informe)</h4>
      <div class="metros ancho">${lista('ciudadesX').datos.slice(0,10).map((d,i) => metroL(d[0], d[1], i===0)).join('')}</div>`:''}
  </div>

  <div class="bloque">
    <h4>Intereses</h4>
    <div class="de">Se completa a mano</div>
    ${pintaLista('intereses','Pega los intereses del informe abajo.')}
  </div>

  <div class="bloque ancho">
    <h4>Con qué marcas ha trabajado</h4>
    <div class="de">De nuestras campañas y de las menciones en las piezas que medimos</div>
    ${(p.clientes||[]).length ? `<div style="margin-bottom:14px">
      <span class="eyebrow" style="display:block;margin-bottom:7px">Con nosotros</span>
      <div class="etq">${p.clientes.map(c => `<span class="e k">${esc(c)}</span>`).join('')}</div>
    </div>` : ''}
    ${(p.marcas||[]).length ? `
      <span class="eyebrow" style="display:block;margin-bottom:7px">Menciona en sus publicaciones</span>
      <table class="htab"><thead><tr><th>Marca</th><th class="r">Piezas</th>
        <th class="r">EMV generado</th><th class="r">Última</th></tr></thead><tbody>
      ${p.marcas.map(m => `<tr><td><b>@${esc(m.marca)}</b></td>
        <td class="r">${nf(m.piezas)}</td><td class="r">${clp(m.emv)}</td>
        <td class="r">${esc(m.ultima || '—')}</td></tr>`).join('')}
      </tbody></table>` : `<p class="nota" style="margin:0">No hay menciones registradas en las
        piezas que tenemos medidas. La medición solo trae menciones de las publicaciones
        dentro de una campaña nuestra, así que esto se llena a medida que trabaja con la agencia.</p>`}
    ${lista('marcasX').datos.length ? `
      <span class="eyebrow" style="display:block;margin:18px 0 7px">Completado a mano</span>
      <div class="metros ancho">${lista('marcasX').datos.slice(0,10).map((d,i) =>
        metroL(d[0], d[1], i===0)).join('')}</div>` : ''}
    <p class="nota" style="margin:14px 0 0"><b>Para qué sirve.</b> Antes de invitarla a una campaña,
      saber con qué marcas trabajó dice dos cosas: si ya está saturada de un rubro y si alguna vez
      trabajó con la competencia del cliente.</p>
  </div>

  <div class="bloque">
    <h4>Hashtags que más usa</h4>
    <div class="de">Se completa a mano</div>
    ${pintaLista('tags','Pega los hashtags del informe abajo.')}
  </div>

  <div class="bloque ancho">
    <h4>Completar la ficha de audiencia</h4>
    <div class="de">Se guarda en la base del equipo, por cuenta, y lo ve todo el equipo. Los porcentajes van como número:
      <code>Fitness &amp; Yoga, 28</code></div>
    <div class="falta">
      <span class="eyebrow">Cifras</span>
      <div class="g2">${A_NUM.map(([k,l,ph]) => `<div><label for="a_${k}">${esc(l)}</label>
        <input id="a_${k}" data-a="${k}" value="${esc(G[k]||'')}" placeholder="${esc(ph)}"></div>`).join('')}</div>
    </div>
    ${A_LIS.map(([k,l,ph]) => `<div class="falta">
      <span class="eyebrow">${esc(l)}</span>
      <textarea data-a="${k}" placeholder="${esc(ph)}">${esc(G[k]||'')}</textarea></div>`).join('')}
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      <button class="pbtn" id="aSave">Guardar y actualizar</button>
      <button class="pbtn sec" id="aClear">Borrar lo ingresado</button>
      <button class="pbtn sec" data-accion="imprimir">Imprimir / PDF</button>
    </div>
  </div>`;

  const recoger = () => {
    const d = {};
    $('aInf').querySelectorAll('[data-a]').forEach(el => { if (el.value.trim()) d[el.dataset.a] = el.value; });
    return d;
  };
  $('aInf').querySelector('#aSave').onclick = () => { aGuardar(clave, recoger()); aInforme(); };
  $('aInf').querySelector('#aClear').onclick = () => { aGuardar(clave, {}); aInforme(); };
};

// Se repinta al entrar a Audiencia (irA): la cantidad de cuentas depende del tope de engagement,
// que se cambia en Configuración, y pintada una sola vez al cargar quedaba atrasada.
export const pintarPieAud = () => { $('pieAud').innerHTML = `<b>Qué está medido y qué se completa a mano.</b> De la carga histórica
  vienen seguidores, engagement, likes y comentarios promedio, calidad de audiencia, género, los
  seis tramos de edad y el <b>top 3</b> de países y ciudades. Eso sale solo.
  <br>Lo que todavía se completa a mano —<b>intereses, idiomas, calidad de audiencia, cobertura,
  saturación, frecuencia de publicación, mínimos y máximos de views y likes, hashtags</b> y la
  distinción entre audiencia de likers y de followers— se pega en los campos de más abajo y queda
  guardado por cuenta.
  <br><b>El objetivo es que esta plataforma sea la única fuente</b>: cada campaña que entre a la
  base deja estos campos medidos y el trabajo manual desaparece solo.
  <br>El histograma de engagement es nuestro: compara al creador contra las
  ${nf(erBase().todos.length)} cuentas de la cartera, no contra un universo genérico.`; };

// Los listeners del selector de creador y del informe. main.js lo llama donde estaba este código.
export const montarAudiencia = () => {
  $('aPickBtn').onclick = e => { e.stopPropagation();
    pkAbrir($('aPkDrop').classList.contains('oculto')); };
  $('aPkQ').addEventListener('input', () => { clearTimeout(pkReloj); pkReloj = window.setTimeout(pkPintarLista, PK_ESPERA); });
  $('aPkQ').addEventListener('keydown', e => {
    if (e.key === 'Escape') { clearTimeout(pkReloj); pkAbrir(false); }
    // Enter elige la primera de lo escrito, aunque la lista todavía no se haya pintado
    if (e.key === 'Enter') { if (pkReloj) pkPintarLista(); const f = $('aPkList').querySelector('[data-pk]'); if (f) f.click(); }
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.picker')) pkAbrir(false);
  });
  $('aGen').onclick = aInforme;
  $('aRed').addEventListener('change', () => { if (A_ACT) aInforme(); });
  $('aCopy').onclick = async ev => {
    if (!A_ACT) return;
    const {p, c, clave} = A_ACT, G = aLeer(clave);
    const L = k => aParse(G[k]).map(d => `  ${d[0]}${d[1] != null ? ' '+Math.round(d[1]*100)+'%' : ''}`).join('\n');
    const t = [
      `INFORME DE AUDIENCIA · ${c.u || p.u} · ${RED[c.red]||c.red}`,
      `${TRAMO_LBL[p.tramo]} · ${nf(c.seg)} seguidores · engagement ${erCopia(c.er)}`,
      `Likes prom ${nf(c.likes||null)} · Comentarios prom ${nf(c.coms||null)} · Publicaciones ${nf(c.posts)}`,
      `Audience score ${c.score != null ? pf(c.score,1) : '—'}`,
      `Género: ${c.muj != null ? Math.round(c.muj*100)+'% mujeres' : '—'}`,
      'Edad: ' + EDADES.map((n,i) => `${n} ${p0((c.edades||[])[i])}`).join(' · '),
      'Países: ' + (c.paises||[]).filter(x=>x&&x[0]).map(x => `${x[0]} ${p0(x[1])}`).join(' · '),
      'Ciudades: ' + (c.ciudades||[]).filter(x=>x&&x[0]).map(x => `${x[0]} ${p0(x[1])}`).join(' · '),
      L('intereses') ? 'Intereses:\n'+L('intereses') : '',
      L('idiomas') ? 'Idiomas:\n'+L('idiomas') : '',
      L('tags') ? 'Hashtags:\n'+L('tags') : '',
      c.link || ''].filter(Boolean).join('\n');
    await copiarBtn(ev.target, t, {vuelta: 'Copiar informe'});
  };
  pintarPieAud();
};

// Entrar a Audiencia (irA): con `quien` se abre el informe de esa persona.
export const abrirAudiencia = quien => {
  if (quien) { A_ID = quien.id; aRellenarRedes(quien); }
  pkPintarBtn(); aInforme(); pintarPieAud();
};
