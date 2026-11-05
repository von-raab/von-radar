// Reportes: el de campaña, el de cartera y el de costos y eficiencia. Se arman con lo que hay en
// la base y se imprimen a PDF. En B (S39) además se descargan como .pptx y .xlsx para Google Slides y
// Google Sheets (ui/exportar-google.js).
import { esc, nf, pf, p0, clp } from '../ui/formato.js';
import { cargar } from '../ui/cargar.js';
import { $ } from '../ui/dom.js';
import { RED, logo } from '../ui/redes.js';
import { esB } from '../ui/version.js';
import { acciones } from '../ui/acciones.js';
import { botonesGoogle, exportarSheets, exportarSlides, leerDoc } from '../ui/exportar-google.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { mediana } from '../calculo/estadistica.js';
import { segFactor } from '../calculo/proyeccion.js';
import { B, M, P, CFG } from '../estado.js';
import { homeTot } from './home.js';

export const REPS = [
  ['cli','Reporte de campaña','Totales, activación, top creadores y mejores piezas de una campaña cargada. Es la versión rápida para mandar al cliente.'],
  ['car','Reporte de cartera','Estado de la base: cuántos creadores, qué categorías, quién rinde, qué fichas faltan. Para uso interno.'],
  ['cos','Costos y eficiencia','Dónde rinde mejor cada peso: EMV por seguidor por categoría, activación y lo que se pierde con quien no publica.'],
];
export const docHead = (t, sub) => `<h2>${esc(t)}</h2><div class="sub">${esc(sub)}</div>`;
// En B van además los dos botones de Google (S39): esB() se decide acá, al pintar, no en montarReportes().
export const docBtns = () => `<div class="docbtns" style="display:flex;gap:8px;margin-top:26px;flex-wrap:wrap">
  <button class="pbtn sec" data-accion="imprimir">Imprimir / PDF</button>${esB() ? botonesGoogle() : ''}</div>`;
export const tabla = (cols, filas) => `<div style="overflow-x:auto"><table class="htab">
  <thead><tr>${cols.map(c => `<th${c[1]?' class="r"':''}>${esc(c[0])}</th>`).join('')}</tr></thead>
  <tbody>${filas.map(f => `<tr>${f.map((v,i) => `<td${cols[i][1]?' class="r"':''}>${v}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>`;

export const repCampana = id => {
  const c = M.campanas.find(x => x.id === id) || M.campanas.find(x => x.tipo==='campana' && x.piezas);
  if (!c) { $('repSalida').innerHTML = '<div class="doc"><p>No hay campañas con resultados cargados.</p></div>'; return; }
  const gente = P.filter(p => (p.hist||[]).some(h => h.c === c.nombre));
  const conH = gente.map(p => ({p, h: p.hist.find(h => h.c === c.nombre)}));
  const pub = conH.filter(x => x.h.act);
  const topEmv = [...pub].sort((a,b) => (b.h.emv||0)-(a.h.emv||0)).slice(0,5);
  // Las piezas son de ESTA campaña: solo de quienes participaron y, si la campaña declara
  // periodo, publicadas dentro de él (inclusive). Las piezas no traen el nombre de la campaña.
  const enPeriodo = t => { const f = (t.fecha||'').slice(0,10);
    return (!c.desde || f >= c.desde) && (!c.hasta || f <= c.hasta); };
  const posts = gente.flatMap(p => (p.top_posts||[]).map(t => ({...t, u:p.u})))
    .filter(enPeriodo)
    .sort((a,b) => (b.emv_clp||0)-(a.emv_clp||0)).slice(0,5);
  const cpm = c.impresiones ? c.emv/c.impresiones*1000 : null;
  $('repSalida').innerHTML = `<div class="doc">
    ${docHead(c.nombre, `${c.cliente || 'Sin cliente'} · tracking ${c.desde||'—'} al ${c.hasta||'—'} · ${c.redes||''}`)}
    <div class="cifras3">
      <div class="cf"><b>${nf(c.influencers)}</b><span>creadores invitados</span></div>
      <div class="cf"><b>${nf(c.activos)}</b><span>publicaron</span></div>
      <div class="cf"><b>${p0((c.activos||0)/(c.perfiles||1))}</b>
        <span>activación · ${nf(c.activos)} de ${nf(c.perfiles)} perfiles</span></div>
      <div class="cf"><b>${nf(c.piezas)}</b><span>piezas</span></div>
      <div class="cf"><b>${nf(c.impresiones)}</b><span>impresiones</span></div>
      <div class="cf"><b>${clp(c.emv)}</b><span>EMV</span></div>
    </div>
    <h3>Qué pasó</h3>
    <p>De <b>${nf(c.perfiles)}</b> perfiles invitados (<b>${nf(c.influencers)}</b> creadores)
      publicaron <b>${nf(c.activos)}</b>
      (${p0((c.activos||0)/(c.perfiles||1))}), con <b>${nf(c.piezas)}</b> piezas que sumaron
      <b>${nf(c.impresiones)}</b> impresiones y <b>${clp(c.emv)}</b> de EMV.
      ${cpm ? `Eso deja el EMV en <b>${clp(cpm)}</b> por mil impresiones.` : ''}</p>
    <p>Los <b>${nf((c.perfiles||0)-(c.activos||0))}</b> perfiles que no publicaron son el costo
      invisible de la campaña: recibieron la invitación y, si hubo envío, el producto.</p>
    <h3>Top 5 por EMV</h3>
    ${tabla([['Creador'],['Red'],['Seguidores',1],['Piezas',1],['Impresiones',1],['EMV',1]],
      topEmv.map(x => [`<b>${esc(x.p.u)}</b>`, x.p.cuentas.map(cc=>logo(cc.red)).join(' '),
        nf(x.p.seg), nf(x.h.pub), nf(x.h.imp), clp(x.h.emv)]))}
    <h3>Mejores piezas</h3>
    ${tabla([['Creador'],['Tipo'],['Fecha'],['Impresiones',1],['ER',1],['EMV',1]],
      posts.map(t => [esc(t.u), esc(t.tipo||''), esc((t.fecha||'').slice(0,10)),
        nf(t.impresiones), pf(t.er), clp(t.emv_clp)]))}
    <h3>Cómo se leen estas cifras</h3>
    <p>Las impresiones son idénticas a las views en el 100% de las piezas medidas: no son dos
      métricas distintas. El alcance es acumulado, no personas únicas — quien vio dos piezas cuenta
      dos veces. El EMV se calcula a <b>${clp(CFG.emv_imp)}</b> por impresión.</p>
    ${docBtns()}</div>`;
};

export const repCartera = () => {
  const T = homeTot();
  const porTramo = [...TRAMO_ORDEN].reverse().map(k => [k, P.filter(p => p.tramo === k)]);
  const sinFicha = P.filter(p => !p.ficha_envio).length;
  const sinEmail = P.filter(p => !p.tiene_email).length;
  $('repSalida').innerHTML = `<div class="doc">
    ${docHead('Estado de la cartera', `${nf(M.n_personas)} creadores · ${nf(M.n_cuentas)} cuentas · última carga ${M.generado}`)}
    <div class="cifras3">
      <div class="cf"><b>${nf(M.n_personas)}</b><span>creadores</span></div>
      <div class="cf"><b>${nf(M.n_cuentas)}</b><span>cuentas</span></div>
      <div class="cf"><b>${nf(T.act)}</b><span>ya trabajaron con nosotros</span></div>
      <div class="cf"><b>${nf(T.conFicha)}</b><span>fichas de envío listas</span></div>
    </div>
    <h3>Por categoría</h3>
    ${tabla([['Categoría'],['Creadores',1],['Seguidores sumados',1],['ER mediano',1],['Ya activados',1]],
      porTramo.filter(x => x[1].length).map(([k,g]) => {
        const ers = g.filter(p => p.erOk).map(p => p.er);
        return [esc(TRAMO_LBL[k]), nf(g.length), nf(g.reduce((a,p)=>a+(p.seg||0),0)),
          ers.length ? pf(mediana(ers)) : '—',
          nf(g.filter(p => p.activado).length)];
      }))}
    <h3>Por red</h3>
    ${tabla([['Red'],['Cuentas',1],['Seguidores',1]],
      Object.keys(RED).map(r => [r, P.filter(p => p.redes.includes(r)).length,
        P.reduce((a,p) => a + p.cuentas.filter(c => c.red === r)
          .reduce((b,c) => b + (c.seg||0)*segFactor(p), 0), 0)])
        .filter(x => x[1]).map(x => [logo(x[0])+' '+esc(RED[x[0]]), nf(x[1]), nf(x[2])]))}
    <h3>Huecos de la base</h3>
    <p><b>${nf(sinFicha)}</b> creadores sin ficha de envío completa (falta RUT o dirección) y
      <b>${nf(sinEmail)}</b> sin email. Cada uno de esos es una conversación de WhatsApp que el
      agente tiene que tener antes de poder despachar.</p>
    <p>Fuentes cargadas: ${M.fuentes.map(f => esc(f.archivo)).join(' · ')}.</p>
    ${docBtns()}</div>`;
};

export const repCostos = () => {
  const E = (M.eficiencia||[]).slice().sort((a,b) =>
    (b.emv/(b.seguidores||1)) - (a.emv/(a.seguidores||1)));
  const ER = M.eficiencia_red || [];
  const noPub = M.sin_publicar || 0;
  const perdida = noPub * (CFG.costo_producto || 0);
  const totEmv = E.reduce((a,x)=>a+(x.emv||0),0);
  const totCosto = E.reduce((a,x)=>a+(x.invitados||0),0) * (CFG.costo_creador||0);
  // Si la categoría de abajo no generó EMV, la razón entre las dos se va al infinito y no hay
  // comparación que mostrar: mismo criterio que el Home.
  const razon = E.length >= 2
    ? (E[0].emv/(E[0].seguidores||1)) / (E[E.length-1].emv/(E[E.length-1].seguidores||1))
    : null;
  $('repSalida').innerHTML = `<div class="doc">
    ${docHead('Costos y eficiencia', `Medido sobre las campañas cargadas · costos según la configuración actual`)}
    ${!CFG.costo_creador && !CFG.costo_producto ? `<p style="background:var(--warn-bg);
      color:var(--warn);padding:11px 13px;border-radius:9px;font-size:12.5px">
      <b>Los costos están en cero.</b> Ponlos en Configuración de valores (costo por creador y costo
      del producto enviado) y este reporte pasa de hablar de EMV a hablar de plata. Lo de abajo ya es
      real: sale de las campañas cargadas.</p>` : ''}
    <h3>Dónde rinde mejor cada seguidor</h3>
    ${tabla([['Categoría'],['Invitados',1],['Publicaron',1],['Activación',1],['Impresiones',1],['EMV',1],['EMV por seguidor',1]],
      E.map(x => [esc(TRAMO_LBL[x.tramo]||x.tramo), nf(x.invitados), nf(x.publicaron),
        p0(x.publicaron/x.invitados), nf(x.impresiones), clp(x.emv),
        '<b>$'+(x.emv/(x.seguidores||1)).toLocaleString('es-CL',{maximumFractionDigits:2})+'</b>']))}
    ${Number.isFinite(razon) && razon > 0 ? `<p><b>El hallazgo.</b> ${esc(TRAMO_LBL[E[0].tramo]||E[0].tramo)} genera
      <b>$${(E[0].emv/(E[0].seguidores||1)).toLocaleString('es-CL',{maximumFractionDigits:2})}</b>
      de EMV por seguidor, contra
      <b>$${(E[E.length-1].emv/(E[E.length-1].seguidores||1)).toLocaleString('es-CL',{maximumFractionDigits:2})}</b>
      de ${esc(TRAMO_LBL[E[E.length-1].tramo]||E[E.length-1].tramo)}:
      <b>${razon.toLocaleString('es-CL',{maximumFractionDigits:1})}×</b> más.
      Por cada peso de audiencia pagada, conviene la categoría de arriba.</p>` : ''}
    <h3>Por red</h3>
    ${tabla([['Red'],['Piezas',1],['Impresiones',1],['EMV',1],['EMV por pieza',1],['Alcance por seguidor',1]],
      ER.map(x => [logo(x.red)+' '+esc(RED[x.red]||x.red), nf(x.piezas), nf(x.impresiones),
        clp(x.emv), clp(x.emv/(x.piezas||1)),
        pf(x.impresiones/(x.seguidores||1),0)]))}
    <h3>El costo invisible</h3>
    <p><b>${nf(noPub)}</b> perfiles invitados no publicaron nunca. Si a cada uno se le mandó
      producto, eso es
      ${CFG.costo_producto ? `<b>${clp(perdida)}</b> que salieron y no volvieron`
        : 'plata que salió y no volvió — pon el costo del producto en Configuración para verlo en pesos'}.
      Subir la activación del ${p0(CFG.activacion)} al ${p0(Math.min(0.95,CFG.activacion+0.15))}
      ${CFG.costo_producto ? `recuperaría alrededor de <b>${clp(perdida*0.29)}</b>` : 'es la palanca más barata que hay'}:
      no requiere pagar más, requiere elegir mejor y hacer mejor seguimiento.</p>
    ${totCosto ? `<h3>Retorno</h3>
      <p>Con ${clp(CFG.costo_creador)} por creador, la inversión fue <b>${clp(totCosto)}</b> y el EMV
      generado <b>${clp(totEmv)}</b>: <b>${(totEmv/totCosto).toLocaleString('es-CL',{maximumFractionDigits:2})}x</b>.
      El EMV no es facturación — es el equivalente publicitario de lo que se publicó.</p>` : ''}
    <h3>Advertencia de método</h3>
    <p>Todo esto sale de <b>${B.n_posts} piezas</b> de una campaña. Sirve para ordenar decisiones,
      no para prometer resultados. La vista de Estadística interna muestra qué tan ancha es la
      incertidumbre de cada número.</p>
    ${docBtns()}</div>`;
};

// El último reporte generado, para volver a pintarlo al cambiar A ↔ B (S30: main.js llama a
// repintarReporte desde irA('rep')); así los botones de Google aparecen o desaparecen sin regenerar.
let ultimo = null;
export const repintarReporte = () => { if (ultimo) ultimo(); pintarPieRep(); };

const pintarPieRep = () => {
  $('pieRep').innerHTML = `<b>De dónde sale cada reporte.</b> El de campaña lee la campaña cargada en
    la base. El de cartera lee el estado actual de los ${nf(M.n_personas)} creadores. El de costos usa
    las constantes de Configuración de valores.
    <br><b>Se imprimen a PDF</b> con el botón de abajo de cada reporte: el navegador guarda solo el
    documento, sin el menú ni los formularios.${esB() ? `
    <br><b>Google Slides y Google Sheets</b> descargan el reporte como presentación (.pptx) y como planilla
    (.xlsx): en Google, Archivo → Abrir, o arrastrarlos a Drive.` : ''}`;
};

// S39: Google Slides / Google Sheets. Lee el reporte pintado (el .doc del botón) y descarga el archivo.
// Mientras se arma, el botón queda apagado; si algo falla, lo dice en el mismo botón.
const exportar = async (btn, trabajo, msgs) => {
  const doc = btn.closest('.doc');
  if (!doc || btn.disabled) return;
  const texto = btn.textContent;
  btn.disabled = true;
  try {
    await cargar(msgs, () => trabajo(leerDoc(doc)));
    btn.textContent = texto;
  } catch (err) {
    console.error('No se pudo armar el archivo', err);
    btn.textContent = 'No se pudo. Prueba de nuevo';
  } finally { btn.disabled = false; }
};

// Las tarjetas de reportes y su botón. S46: se llama al cargar este módulo, la primera vez que se abre Reportes.
export const montarReportes = () => {
  acciones({
    'google-slides': btn => exportar(btn, exportarSlides, [['Armando la presentación', 'para abrirla en Google Slides']]),
    'google-sheets': btn => exportar(btn, exportarSheets, [['Armando la planilla', 'para abrirla en Google Sheets']]),
  });
  $('repCards').innerHTML = REPS.map(([k,t,d]) => `<div class="repcard">
    <h4>${esc(t)}</h4><p>${esc(d)}</p>
    ${k === 'cli' ? `<select id="repSel" style="margin-bottom:8px">${
        M.campanas.filter(c => c.tipo === 'campana' && c.piezas)
          .map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')
        || '<option value="">sin campañas con resultados</option>'}</select>` : ''}
    <button class="pbtn" data-rep="${k}">Generar</button></div>`).join('');
  $('repCards').querySelectorAll('[data-rep]').forEach(b => b.onclick = async () => {
    await cargar([['Armando el reporte','con lo que hay en la base'],
                  ['Cruzando campañas y creadores','']], () => {
      const id = ($('repSel')||{}).value;
      if (b.dataset.rep === 'cli') ultimo = () => repCampana(id);
      if (b.dataset.rep === 'car') ultimo = repCartera;
      if (b.dataset.rep === 'cos') ultimo = repCostos;
      ultimo();
    });
    $('repSalida').scrollIntoView({behavior:'smooth', block:'start'});
  });
  pintarPieRep();
};
