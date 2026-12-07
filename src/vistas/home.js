// El Home: las cifras de la cartera, los tops, dónde rinde cada seguidor, las noticias de
// influencers y las plantillas destacadas. También el inventario por categoría, que se ve en
// Estadística y lleva a Creadores.
// Es el Home personal (S31): se llama "Home" y dice la versión, trae "Tus campañas" y el "+" de la cabecera, solo
// muestra flechas medidas (UX-12: el pie ya no habla de una demostración), y "Dónde rinde mejor cada seguidor" vive en la pestaña Rendimiento de Estadística
// (rendimientoHTML).
import { esc, nf, kf, pf, clp, clpk, fechaTxt } from '../ui/formato.js';
import { cabeceraModal } from '../ui/modal.js';
import { $, ponerHTML } from '../ui/dom.js';
import { RED, logo } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { tend, flecha } from '../ui/tendencias.js';
import { irA } from '../ui/navegacion.js';
import { acciones } from '../ui/acciones.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { idsACargo } from '../calculo/responsables.js';
import { erFueraDeRango, porQueErImposible } from '../calculo/engagement.js';
import { estadoPropio, campanasDe, ultimaCampanaDe, ESTADO_PROPIO_LBL, kpisCampanas, KPIS_LBL } from '../calculo/campanas.js';
import { fechaComoISO } from '../calculo/fechas.js';
import { VERSION } from '../ui/version.js';
import { hoyISO } from '../ui/fechas.js';
import { P, M, T, CFG, F, YO, CONF, configGuardar, todasCampanas, estadoCamp, cpsLeer } from '../app/estado.js';
import { carta, badges, render, primeraPagina } from './creadores.js';
import { abrirModal, cerrarDuelo } from './duelo.js';
import { scAbrirPropuesta, scUltimaMia } from './scouting.js';
import { abrirAlta } from './alta-editor.js';
import { pintarAlertas, montarAlertas } from './alertas.js';
import { abrirSiTieneVista } from './campana.js';

/* ================= SEGUIR DONDE QUEDÉ (S19) =================
   Al entrar, lo último que esta persona guardó en la base: una propuesta de scouting o una campaña
   armada en el Radar (la más reciente de las dos por updated_at, firmada con su id). Una campaña
   archivada no cuenta (U4): archivar también la firma, y "deja de salir en el Home". */
const ultimoMio = () => {
  const prop = scUltimaMia();
  const camp = ultimaCampanaDe(cpsLeer(), YO.id);
  const cuando = x => String(x?.updated_at || '');
  if (!prop && !camp) return null;
  return cuando(prop) >= cuando(camp)
    ? { tipo: 'propuesta', x: prop, nombre: prop.nombre || 'Sin cliente', que: 'la propuesta de scouting' }
    : { tipo: 'campana', x: camp, nombre: camp.nombre, que: 'la campaña' };
};
const pintarSeguir = () => {
  const u = ultimoMio(), el = $('hSeguir');
  el.classList.toggle('oculto', !u);
  if (!u) { el.innerHTML = ''; return; }
  const dia = fechaComoISO(u.x.updated_at);   // UX-14: "guardada el 30 de noviembre", como el resto de las fechas
  const fecha = dia ? fechaTxt(dia) : '';
  el.innerHTML = `<span>Seguir donde quedaste: ${u.que} <b>${esc(u.nombre)}</b>${fecha ? `, guardada el ${esc(fecha)}` : ''}.</span>
    <button class="pbtn sec" data-accion="seguir">Abrir</button>`;
};

/* ================= HOME ================= */
export const homeTot = () => {
  const seg = P.reduce((a,p) => a+(p.seg||0), 0);
  const emv = P.reduce((a,p) => a+(p.emv_hist||0), 0);
  const act = P.filter(p => p.activado).length;
  const conFicha = P.filter(p => p.ficha_envio).length;
  const camps = M.campanas.filter(c => c.tipo === 'campana').length;
  return {seg, emv, act, conFicha, camps};
};
const fila = (p, i, valor, sub) => `<div class="hfila" data-accion="ficha" data-id="${esc(p.id)}" style="--i:${i}"
  role="button" tabindex="0" aria-label="Abrir la plantilla de ${esc(p.u)}">
  <span class="pos">${i+1}</span>
  <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
  <span class="nm"><b>${esc(p.u)}</b><span>${p.cuentas.map(c=>RED[c.red]).join(' + ')} ·
    ${esc(TRAMO_LBL[p.tramo]||'')}</span></span>
  <span class="val"><b>${valor}</b>${sub || ''}</span></div>`;

export const pintarHome = () => {
  pintarAlertas();   // S32: el banner de alertas arriba de todo
  pintarMias();
  pintarSeguir();
  const T = homeTot();
  // Sin flechas de demostración: solo variaciones reales (con dos capturas o más).
  const dg = () => { // variación agregada, si hay datos reales
    const reales = P.map(p => p.d_seg).filter(x => x != null);
    return reales.length ? {v: reales.reduce((a,b)=>a+b,0)/reales.length, demo:false} : null;
  };
  $('hTit').textContent = 'Home';
  $('hSub').textContent = `${nf(M.n_personas)} creadores · ${nf(M.n_cuentas)} cuentas · ` +
    (M.n_scouting ? `${nf(M.n_medidos)} con métricas medidas y ${nf(M.n_scouting)} con ficha de ` +
      `scouting · ` : '') + `última carga ${M.generado}` + ` · Versión ${VERSION}`;

  // sin las archivadas (S75), como Tus campañas, las alertas y el calendario
  const { activas: cAct, finalizadas: cFin } = kpisCampanas(todasCampanas(), estadoCamp);
  $('hKpis').innerHTML = [
    ['Creadores en la base', nf(M.n_personas), dg(), M.n_personas],
    ['Cuentas perfiladas',   nf(M.n_cuentas),  dg(), M.n_cuentas],
    [KPIS_LBL.activas,       nf(cAct),         null,    cAct],   // UX-13: "Campañas sin terminar"
    [KPIS_LBL.finalizadas,   nf(cFin),         null,    cFin],
    ['Ya trabajaron con nosotros', nf(T.act),  dg(), T.act],
  ].map(([l,v,t,raw],i) => `<div class="hk" style="--i:${i}"><b>${v}</b><div class="lb">${esc(l)}</div>
    ${t && raw ? flecha(t) : `<span class="tr fl">${raw ? '' : 'sin dato aún'}</span>`}</div>`).join('');

  const porSeg = [...P].sort((a,b) => (b.seg||0)-(a.seg||0)).slice(0,6);
  const porEr  = [...P].filter(p => p.erOk && !p.er_decl).sort((a,b) => (b.er||0)-(a.er||0)).slice(0,6);
  const porEmv = [...P].filter(p => p.emv_hist).sort((a,b) => b.emv_hist-a.emv_hist).slice(0,6);

  // 2026-11-17: con lo mismo no se reemplazan los nodos (ui/dom.js)
  ponerHTML($('hTops'), `
    <div class="hcard"><h4>Mayor alcance</h4><div class="de">Suma de seguidores de todas sus redes</div>
      ${porSeg.map((p,i) => fila(p, i, kf(p.seg), flecha(tend(p,'seg')))).join('')}</div>
    <div class="hcard"><h4>Mejor engagement</h4><div class="de">Solo cuentas con engagement confiable</div>
      ${porEr.map((p,i) => fila(p, i, pf(p.er), flecha(tend(p,'er')))).join('')}</div>
    <div class="hcard"><h4>Más EMV con nosotros</h4><div class="de">Generado en campañas reales</div>
      ${porEmv.length ? porEmv.map((p,i) => fila(p, i, clpk(p.emv_hist))).join('')
        : '<div class="vacia">Todavía ninguna campaña cargada con resultados.</div>'}</div>`);

  // ---- las noticias. Dónde está la plata vive en Estadística → Rendimiento (S31) ----
  $('hDist').innerHTML = `
    <div class="hcard noti"><div class="chead"><h4>Noticias de influencers</h4>
      <span class="nfo" data-nfo="noticias" role="button" tabindex="0" title="Para qué sirve"
        aria-label="Para qué sirven las noticias de influencers">?</span></div>
      <div class="de">Lo que hay que saber antes de proponerle alguien a un cliente</div>
      <div id="hNoti"></div>
      <button class="pbtn sec chico" id="hNotiAdd" data-accion="nueva-noticia" data-solo-admin>＋ Publicar una noticia</button>
      </div>`;
  pintarNoti();

  // ---- abajo: las plantillas, no una tabla ----
  pintarHCards();
};

/* ================= DÓNDE RINDE MEJOR CADA SEGUIDOR =================
   EMV por seguidor por categoría y EMV por pieza por red, medidos en las campañas cargadas: la pestaña
   Rendimiento de Estadística (S31). Devuelve lo de adentro de la tarjeta: quien lo pinta pone su marco (.campana). */
const emvSeg = x => x.emv/(x.seguidores||1);
/** Las categorías de M.eficiencia, de la que más EMV saca por seguidor a la que menos (también en Reportes). */
export const eficienciaOrdenada = () => (M.eficiencia||[]).slice().sort((a,b) => emvSeg(b) - emvSeg(a));
/** Cuántas veces rinde más la primera categoría que la última, o null si no hay dos. */
export const vecesRinde = E => (E.length >= 2 ? emvSeg(E[0]) / emvSeg(E[E.length-1]) : null);
export const rendimientoHTML = () => {
  const EF = eficienciaOrdenada();
  const maxEfi = Math.max(...EF.map(x => x.emv/(x.seguidores||1)), 0.0001);
  const ER2 = M.eficiencia_red || [];
  const maxRed = Math.max(...ER2.map(x => x.emv/(x.piezas||1)), 1);
  // Cuántas veces rinde más la primera categoría que la última. Si la última no generó EMV, el
  // cociente da Infinity, y si su EMV es negativo da negativo: en esos casos no hay comparación
  // que mostrar.
  const efVeces = vecesRinde(EF);
  return `<div class="chead"><h4>Dónde rinde mejor cada seguidor</h4>
      <span class="nfo" data-nfo="emvseg" role="button" tabindex="0" title="Cómo se calcula"
        aria-label="Cómo se calcula el EMV por seguidor">?</span></div>
      <div class="de">EMV generado por seguidor, medido en las campañas cargadas</div>
      <div class="hbars">
        ${EF.length ? EF.map(x => { const v = x.emv/(x.seguidores||1); return `<div class="hbar">
          <span class="lb">${esc(TRAMO_LBL[x.tramo]||x.tramo)}</span>
          <span class="via"><i class="${v===maxEfi?'oscuro':''}" style="width:${v/maxEfi*100}%"></i></span>
          <span class="n">$${v.toLocaleString('es-CL',{maximumFractionDigits:2})}</span></div>`;
        }).join('') : '<p class="nota">Sin campañas cargadas todavía.</p>'}
        ${Number.isFinite(efVeces) && efVeces > 0 ? `<p class="nota arriba12">
          <b>${esc(TRAMO_LBL[EF[0].tramo]||EF[0].tramo)}</b> rinde
          <b>${efVeces.toLocaleString('es-CL',{maximumFractionDigits:1})}×</b> más EMV por seguidor que
          ${esc(TRAMO_LBL[EF[EF.length-1].tramo]||EF[EF.length-1].tramo)}. Por cada peso de
          audiencia, ahí conviene.</p>` : ''}
        <div class="aire14"></div>
        <div class="de sub">EMV por pieza, por red</div>
        ${ER2.map(x => { const v = x.emv/(x.piezas||1); return `<div class="hbar">
          <span class="lb">${logo(x.red)} ${esc(RED[x.red]||x.red)}</span>
          <span class="via"><i style="width:${v/maxRed*100}%"></i></span>
          <span class="n">${clpk(v)}</span></div>`; }).join('')}
      </div>`;
};

/* ================= TUS CAMPAÑAS (S31) =================
   Las campañas que creó quien entró (campanas.created_by = YO.id), con su estado por fechas, el
   periodo y el enlace a cada una. Sin ninguna, la frase y el botón para crear la primera. */
/**
 * Una campaña de "Tus campañas": su estado con la palabra de calculo/campanas.js (la misma de la lista, UX-13) y su
 * periodo con fechaTxt, como la lista y su vista (UX-14).
 * @param {any} c @param {number} i @param {string} hoy AAAA-MM-DD @param {boolean} asignada
 */
export const filaMia = (c, i, hoy, asignada) => { const e = estadoPropio(c, hoy);
  return `<div class="hmia" data-accion="mias-abrir" data-id="${esc(c.id)}" role="link" tabindex="0"
        style="--i:${i}" aria-label="Abrir la campaña ${esc(c.nombre)}">
        <span class="est ${e}">${esc(ESTADO_PROPIO_LBL[e])}</span>
        <span class="nm"><b>${esc(c.nombre)}</b>${c.cliente ? `<span>${esc(c.cliente)}</span>` : ''}${
          asignada ? '<span class="asig">Te asignaron</span>' : ''}</span>
        <span class="fe">${c.desde ? `${esc(fechaTxt(c.desde))} al ${c.hasta ? esc(fechaTxt(c.hasta)) : '—'}` : 'Sin fechas todavía'}</span>
        <span class="ir">Abrir</span>
      </div>`; };
const pintarMias = () => {
  const el = $('hMias');
  // S81: las que creó y las que tiene a cargo (también una importada, si un admin lo asignó)
  const aCargo = idsACargo(T.responsables, YO.id).campanas;
  const mias = campanasDe([...cpsLeer(), ...M.campanas.filter(c => aCargo.has(String(c.id)))], YO.id, aCargo);
  const asignada = c => c.created_by !== YO.id;
  const nAsig = mias.filter(asignada).length;
  const n = mias.length, hoy = hoyISO();   // la fecha de ahora, no la de cuando se abrió la pestaña
  el.classList.remove('oculto');
  el.innerHTML = `
    <div class="hmias-cab">
      <h2 id="hMiasTit">Tus campañas</h2>
      <span class="c">${n ? (nAsig ? `${nf(n)} entre las que creaste y las que te asignaron`
        : `${nf(n)} ${n === 1 ? 'creada' : 'creadas'} por ti en el Radar`) : 'Las que creas en el Radar o te asignan quedan acá'}</span>
      ${n ? '<button type="button" class="pbtn sec chico" data-accion="mas-campana">+ Nueva campaña</button>' : ''}
    </div>
    ${n ? `<div class="hmias-lista">${mias.map((c, i) => filaMia(c, i, hoy, asignada(c))).join('')}</div>`
    : `<div class="hmias-vacia"><span>Todavía no tienes campañas: ni creadas por ti ni asignadas.</span>
        <button type="button" class="pbtn sec" data-accion="mas-campana">Crear la primera</button></div>`}`;
};

/* ================= EL "+" DE LA CABECERA (S31) ================= */
const masAbierto = () => $('hMasBtn').getAttribute('aria-expanded') === 'true';
const masMostrar = abrir => {
  $('hMasBtn').setAttribute('aria-expanded', String(abrir));
  $('hMasMenu').hidden = !abrir;
  if (abrir) $('hMasMenu').querySelector('[role="menuitem"]')?.focus();
};
// Cada acción cierra el menú y lleva a su vista; irA de ui/navegacion.js es el de main.js.
const masIr = async (vista, despues) => {
  masMostrar(false); sfx('nav');
  await irA(vista);
  if (despues) despues();
};
const H_ORD = [
  ['emv',  'Los que ya rindieron', 'por EMV generado con nosotros',
   (a,b) => (b.emv_hist||0)-(a.emv_hist||0) || (b.seg||0)-(a.seg||0)],
  ['seg',  'Los más grandes',      'por seguidores sumados entre sus redes',
   (a,b) => (b.seg||0)-(a.seg||0)],
  ['er',   'Los más efectivos',    'por engagement, solo cuentas confiables',
   (a,b) => (b.erOk?b.er:-1)-(a.erOk?a.er:-1)],
  ['ficha','Listos para despachar','con RUT y dirección cargados, por alcance',
   (a,b) => (b.ficha_envio||0)-(a.ficha_envio||0) || (b.seg||0)-(a.seg||0)],
];
let hOrd = 'emv';
const pintarHCards = () => {
  const O = H_ORD.find(x => x[0] === hOrd) || H_ORD[0];
  $('hCardsDe').textContent = O[2];
  $('hCardsOrd').innerHTML = H_ORD.map(([k,l]) =>
    `<button class="tag" aria-pressed="${k===hOrd}" data-ho="${k}">${esc(l)}</button>`).join('');
  $('hCardsOrd').querySelectorAll('[data-ho]').forEach(b => b.onclick = () => {
    hOrd = b.dataset.ho; pintarHCards(); });
  const dest = [...P].sort(O[3]).slice(0,6);
  ponerHTML($('hCards'), dest.map((p,i) =>
    `<div class="item" style="--i:${i}">${carta(p)}${badges(p)}</div>`).join(''));
};

/* ================= NOTICIAS DE INFLUENCERS ================= */
// Lo que pasa afuera y no sale en ningún export: una funa, un hito, un cambio de agencia.
// Las ve todo el equipo (config_equipo, S20) y las publica o borra un admin.
const NOTI_TIPOS = {
  funa:  {l:'Funa', c:'bad',  d:'Está en problemas: hay que pensarlo dos veces'},
  hito:  {l:'La está rompiendo', c:'good', d:'Creció, se viralizó o firmó algo grande'},
  ojo:   {l:'Ojo con esto', c:'warn', d:'Algo que conviene revisar antes de proponerlo'},
  dato:  {l:'Dato', c:'', d:'Contexto útil: cambió de agencia, se mudó, cambió de rubro'},
};
const notiLeer = () => [...CONF.noticias];
// Se ve al tiro y se guarda para todos. Si la base no la acepta, vuelve la lista de antes.
const notiGuardar = l => {
  const antes = CONF.noticias;
  CONF.noticias = l;
  configGuardar({ noticias: l }, 'la noticia').then(r => {
    if (!r.ok && CONF.noticias === l) { CONF.noticias = antes; pintarNoti(); }
  });
};
// Semilla: tres observaciones que salen de la propia base, para que el espacio no nazca vacío.
const notiAuto = () => {
  const out = [];
  // el engagement más alto de los no confiables; si es imposible (100 % o más), la causa es otra: no es una pieza viral
  const fuera = erFueraDeRango(P), dudoso = fuera?.p;
  if (fuera && dudoso) out.push({auto:1, tipo:'ojo', quien: dudoso.id, u: dudoso.u,
    tit: fuera.imposible ? `Engagement de ${dudoso.u} a revisar` : `Engagement de ${dudoso.u} fuera de rango`,
    txt: fuera.imposible
      ? `${porQueErImposible(pf(dudoso.er))}${fuera.cuantos > 1 ? ` Hay ${nf(fuera.cuantos)} creadores así.` : ''}`
      : `Marca ${pf(dudoso.er)}, sobre el tope confiable de ${pf(CFG.er_tope,0)}. Suele pasar
      cuando una pieza se viraliza y el alcance supera por mucho a los seguidores. Antes de
      proponerlo a un cliente, mirar sus piezas una por una.`});
  const top = P.filter(p => p.emv_hist).sort((a,b) => b.emv_hist - a.emv_hist)[0];
  if (top) out.push({auto:1, tipo:'hito', quien: top.id, u: top.u,
    tit: `${top.u} es quien más EMV nos ha generado`,
    txt: `${clp(top.emv_hist)} en ${top.n_camp} ${top.n_camp === 1 ? 'campaña' : 'campañas'}.
      Es el primer nombre que hay que poner sobre la mesa cuando el brief calza con su audiencia.`});
  const sinFicha = P.filter(p => p.activado && !p.ficha_envio).length;
  if (sinFicha) out.push({auto:1, tipo:'dato',
    tit: `${nf(sinFicha)} creadores que ya trabajaron con nosotros no tienen ficha de envío`,
    txt: `Gente que ya dijo que sí y a la que hoy no le podemos despachar sin escribirle otra vez.
      Es el trabajo de completado con mejor retorno que tiene el equipo.`});
  return out;
};
const pintarNoti = () => {
  const props = notiLeer();
  const todas = [...props, ...notiAuto()];
  $('hNoti').innerHTML = todas.length ? todas.map((n,i) => {
    const t = NOTI_TIPOS[n.tipo] || NOTI_TIPOS.dato;
    return `<div class="noti-it" style="--i:${i}">
      <div class="cab">
        <span class="e ${t.c}">${esc(t.l)}</span>
        ${n.u ? `<button class="lnk" data-accion="ficha" data-id="${esc(n.quien||'')}">@${esc(n.u)}</button>` : ''}
        <span class="fe">${esc(fechaNoticia(n.fecha) || (n.auto ? 'de la base' : ''))}</span>
        ${n.auto ? '' : `<button class="x" data-accion="borrar-noticia" data-notiq="${i}" title="Borrar"
          aria-label="Borrar la noticia «${esc(n.tit)}»" data-solo-admin>✕</button>`}
      </div>
      <b>${esc(n.tit)}</b>
      <p>${esc(n.txt)}</p>
    </div>`; }).join('')
    // el equipo no tiene "Publicar una noticia" (data-solo-admin): la invitación es solo para un admin
    : '<p class="nota" style="margin:0">Todavía no hay noticias.<span data-solo-admin> Publica la primera.</span></p>';
};
const abrirNoti = () => {
  $('cmpbox').innerHTML = `
    ${cabeceraModal('Publicar una noticia', `Lo que pasa afuera y no sale en ningún export: una funa, un hito, un cambio
        de agencia. Queda visible para quien abra el Home.`)}
    <div class="nfobody">
      <div class="campos alta">
        <label><span class="eyebrow">Tipo</span><select id="nt_tipo">
          ${Object.entries(NOTI_TIPOS).map(([k,v]) =>
            `<option value="${k}">${esc(v.l)} — ${esc(v.d)}</option>`).join('')}
        </select></label>
        <label><span class="eyebrow">Creador (opcional)</span>
          <input id="nt_u" list="ntLista" placeholder="@usuario">
          <datalist id="ntLista">${P.slice(0,600).map(p =>
            `<option value="${esc(p.u)}">`).join('')}</datalist></label>
      </div>
      <label style="display:block;margin-top:12px"><span class="eyebrow">Titular</span>
        <input id="nt_tit" placeholder="Qué pasó, en una línea" style="width:100%;margin-top:4px"></label>
      <label style="display:block;margin-top:12px"><span class="eyebrow">El detalle</span>
        <textarea id="nt_txt" rows="4" placeholder="Qué pasó, dónde lo viste y qué implica para nosotros"
          style="width:100%;margin-top:4px"></textarea></label>
      <p class="nota" id="ntAviso" style="margin:14px 0 0"></p>
      <div class="fbtns" style="margin-top:14px">
        <button class="pbtn" id="ntGuardar">Publicar</button>
        <button class="pbtn sec" id="ntCancelar">Cancelar</button>
      </div>
    </div>`;
  abrirModal({ foco: $('nt_tipo') });
  $('ntCancelar').onclick = cerrarDuelo;
  $('ntGuardar').onclick = () => {
    const tit = $('nt_tit').value.trim();
    if (!tit) { $('ntAviso').innerHTML = '<b style="color:var(--bad)">Falta el titular.</b>'; return; }
    const u = $('nt_u').value.trim().replace(/^@/,'');
    const p = P.find(x => x.u === u);
    const l = notiLeer();
    l.unshift({tipo: $('nt_tipo').value, tit, txt: $('nt_txt').value.trim(),
      u: p ? p.u : (u || null), quien: p ? p.id : null,
      fecha: hoyISO()});   // UX-14: AAAA-MM-DD; las de antes quedaron como "30-11-2026" (fechaNoticia lee las dos)
    notiGuardar(l); cerrarDuelo(); sfx('listo'); pintarNoti();
  };
};

/* ---------- inventario de la cartera: qué tenemos para vender ---------- */
// Responde una pregunta comercial general, no de campaña: a quién podemos ofrecer y en qué estado
// está ese inventario. Una fila por categoría, con el desglose por red.
export const inventarioHTML = () => {
  const filas = TRAMO_ORDEN.map(t => {
    const g = P.filter(p => p.tramo === t);
    const porRed = {};
    g.forEach(p => p.redes.forEach(r => porRed[r] = (porRed[r]||0) + 1));
    return {t, n: g.length, seg: g.reduce((a,p)=>a+(p.seg||0),0),
      listos: g.filter(p => p.ficha_envio).length,
      medidos: g.filter(p => !p.sc).length,
      activados: g.filter(p => p.activado).length, porRed};
  }).filter(f => f.n);
  const maxN = Math.max(...filas.map(f => f.n), 1);
  const total = filas.reduce((a,f)=>a+f.n,0) || 1;
  return `<div class="inv">
    ${filas.map((f,i) => `<button class="invfila" data-accion="ver-tramo" data-invtramo="${f.t}" style="--i:${i}"
        title="Ver los ${f.n} en Creadores">
      <span class="lb"><b>${esc(TRAMO_LBL[f.t]||f.t)}</b>
        <em>${nf(f.n)} creadores · ${kf(f.seg)} de audiencia sumada</em></span>
      <span class="via">
        <i class="tot" style="--w:${f.n/maxN*100}%"></i>
        <i class="lis" style="--w:${f.listos/maxN*100}%"></i>
      </span>
      <span class="nn"><b>${nf(f.listos)}</b><em>listos para despachar</em></span>
    </button>`).join('')}
    <div class="invleg">
      <span><i class="tot"></i> creadores en la categoría</span>
      <span><i class="lis"></i> con RUT y dirección, se les puede enviar hoy</span>
    </div>
    <p class="nota" style="margin:14px 0 0">
      <b>Lo que dice este gráfico.</b> La cartera tiene ${nf(total)} creadores y
      ${nf(filas.reduce((a,f)=>a+f.listos,0))} se pueden despachar hoy
      (${Math.round(filas.reduce((a,f)=>a+f.listos,0)/total*100)}%). El grueso está en
      <b>${esc(TRAMO_LBL[filas.slice().sort((a,b)=>b.n-a.n)[0].t])}</b>, que es también donde el
      EMV por seguidor rinde más. La audiencia no es el problema: el problema son los datos de
      envío. Haz clic en una fila para ver a esa gente en Creadores.</p>
  </div>`;
};

/** UX-12 (S117): el pie del Home. Las flechas son siempre medidas: sin dos capturas, no hay flecha. */
export const PIE_HOME = `<b>Qué es esta pantalla.</b> El estado de la cartera de creadores en un
  vistazo: tamaño, quién rinde, quién ya trabajó con nosotros y cómo está repartida.
  <br><b>Sobre las flechas.</b> Cada vez que se carga un export se guarda una captura de seguidores y
  engagement (tabla <code>snapshots_perfil</code>). La flecha es la variación medida entre la primera y la
  última: un creador con menos de dos capturas no lleva flecha.
  <br>Clic en cualquier fila abre su plantilla.`;

/**
 * UX-14 (S117): la fecha de una noticia con fechaTxt ("30 de noviembre"), como el resto. Las guardadas antes venían
 * como "30-11-2026"; lo que no es una fecha se muestra tal cual.
 * @param {string | null | undefined} f
 */
export const fechaNoticia = f => { const iso = fechaComoISO(f); return iso ? fechaTxt(iso) : String(f || ''); };

// Lo fijo del Home y los clics de las noticias y del inventario. main.js lo monta al arrancar.
export const montarHome = () => {
  $('pieHome').innerHTML = PIE_HOME;
  // El "+" se cierra con un clic fuera o con Escape (listeners fijos: lo que decide B es el CSS y pintarHome)
  document.addEventListener('click', e => {
    if (masAbierto() && !(e.target instanceof Element && e.target.closest('#hMas'))) masMostrar(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && masAbierto()) { masMostrar(false); $('hMasBtn').focus(); }
  });
  montarAlertas();   // S32: los clics del banner y del calendario, y la lectura de los pasos manuales
  acciones({
    // el "+" de la cabecera: Nueva campaña, Nueva propuesta y Agregar creador
    'mas-abrir': () => { sfx('click'); masMostrar(!masAbierto()); },
    'mas-campana': () => masIr('camp'),
    'mas-propuesta': () => masIr('scout'),
    'mas-creador': () => masIr('busca', () => abrirAlta()),
    // una de "Tus campañas": su vista (S40); si no la tiene, la lista de Campañas con esa campaña a la vista
    'mias-abrir': async el => {
      sfx('nav');
      if (await abrirSiTieneVista(el.dataset.id)) return;
      await irA('camps');
      const tarjeta = document.querySelector(`#cpsLista [data-camp="${CSS.escape(el.dataset.id || '')}"]`);
      if (tarjeta) { tarjeta.scrollIntoView({block: 'center', behavior: 'instant'}); tarjeta.focus(); }
    },
    // "Seguir donde quedé": abre la propuesta en Scouting, o la lista de Campañas
    seguir: () => {
      const u = ultimoMio(); if (!u) return;
      sfx('nav');
      if (u.tipo === 'propuesta') { irA('scout'); scAbrirPropuesta(u.x); }
      else irA('camps');
    },
    // la ✕ de una noticia y "＋ Publicar una noticia"
    'borrar-noticia': el => { const l = notiLeer(); l.splice(+el.dataset.notiq, 1); notiGuardar(l);
      sfx('menos'); pintarNoti(); },
    'nueva-noticia': () => { sfx('abrir'); abrirNoti(); },
    // una fila del inventario: esa categoría en Creadores
    'ver-tramo': el => {
      F.tramo = new Set([el.dataset.invtramo]);
      document.querySelectorAll('.tag[data-t="tramo"]').forEach(t =>
        t.setAttribute('aria-pressed', String(t.dataset.v === el.dataset.invtramo)));
      primeraPagina(); render(); sfx('nav'); irA('busca');
    },
  });
};
