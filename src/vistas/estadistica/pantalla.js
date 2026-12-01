// Estadística (vistas/estadistica.js): la pantalla. Los controles que muestra cada pregunta (EST_MODO: reparto,
// promesa, precio o rendimiento) y pintarEst, que arma la campana, el inventario, el tarifario, cuánto EMV esperar, la
// concentración y los controles del método. Las cuentas puras (el calce, la tarifa, la concentración) están en
// calculo/estadistica.js.
import { esc, nf, pf, p0, clp, clpk } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { RED } from '../../ui/redes.js';
import { erConfiable } from '../../calculo/engagement.js';
import { tramoDe, TRAMO_ORDEN, TRAMO_LBL } from '../../calculo/personas.js';
import { Phi, logStats, ajusteLineal, calceDelModelo, tarifaSugerida, concentracion } from '../../calculo/estadistica.js';
import { M, P, CFG } from '../../app/estado.js';
import { inventarioHTML, rendimientoHTML } from '../home.js';
import { leerCampoNum } from '../../ui/campos-num.js';
import { grafico, engancharGraficos } from '../../ui/graficos.js';
import { Z, fmtRazon, universo, eF, eV } from './variables.js';
import { guardarEstado } from './panel.js';

const COLOR_Q = {Nano:'var(--q1)', Micro:'var(--q2)', Macro:'var(--q4)',
                 Celebrity:'var(--q5)'};
/* ---------- los controles se arman según la pregunta elegida ---------- */
// Antes había seis campos siempre visibles y la mayoría no aplicaba a lo que estabas mirando.
// Ahora la pregunta manda: cada modo muestra solo lo suyo.
// Los E2E lo leen y asignan por el puente (EST_MODO = …; aplicarModo()): no se renombra.
export let EST_MODO = 'reparto';
export const CTRL_HTML = `
  <div class="campo" data-para="reparto promesa precio" style="min-width:280px">
    <label for="eVar">Qué estamos mirando</label><select id="eVar"></select></div>
  <div class="campo" data-para="reparto promesa precio"><label for="eRed">Red</label>
    <select id="eRed"><option value="">Instagram y TikTok</option>
      <option value="INSTA">Instagram</option><option value="TIK_TOK">TikTok</option></select></div>
  <div class="campo" data-para="reparto promesa"><label for="eTramo">Categoría</label>
    <select id="eTramo"></select></div>
  <div class="campo" data-para="promesa precio"><label for="eSeg">Seguidores del creador</label>
    <input id="eSeg" type="number" data-num="cantidad" min="0" step="1000" value="50000"></div>
  <div class="campo" data-para="precio"><label for="ePz">Piezas que publicaría</label>
    <input id="ePz" type="number" min="1" max="20" value="1"></div>
  <div class="campo" data-para="precio"><label for="eCosto">Lo que pide cobrar (CLP)</label>
    <input id="eCosto" type="number" data-num="monto" min="0" step="10000" value="300000"></div>
  <div class="campo" data-para="promesa"><label for="eConf">Qué tan seguro quieres estar</label>
    <select id="eConf">
      <option value="0.6">60% de las veces</option>
      <option value="0.7">70% de las veces</option>
      <option value="0.75" selected>75% de las veces</option>
      <option value="0.8">80% de las veces</option>
      <option value="0.9">90% de las veces</option>
    </select></div>`;
// Un control que el modo actual no muestra (su data-para) tampoco debe filtrar: si no se ve,
// no se puede soltar.
const aplicaAlModo = id => {
  const campo = $(id).closest('.campo');
  return !campo || campo.dataset.para.split(' ').includes(EST_MODO);
};
export const aplicarModo = () => {
  $('eCtrl').querySelectorAll('.campo').forEach(c =>
    c.classList.toggle('oculto', !c.dataset.para.split(' ').includes(EST_MODO)));
  document.querySelectorAll('#ePreg .preg').forEach(b => {
    b.classList.toggle('on', b.dataset.modo === EST_MODO);
    b.setAttribute('aria-pressed', String(b.dataset.modo === EST_MODO));
  });
};
export const ponerModo = m => { EST_MODO = m; };

/* ================= LA VISTA ================= */
export const pintarEst = () => {
  // Rendimiento (S31): "Dónde rinde mejor cada seguidor"
  $('estSub').textContent =
    'Tres preguntas comerciales y el rendimiento por categoría y por red, con lo que la agencia ya midió. Nada de esto es por campaña: es la cartera completa.';
  if (EST_MODO === 'rendimiento') { $('estSalida').innerHTML = `<div class="campana rendimiento">${rendimientoHTML()}</div>`; return; }
  const fuente = eF(), V = eV(), varId = $('eVar').value;
  const red = $('eRed').value, tramo = aplicaAlModo('eTramo') ? $('eTramo').value : '';
  // Ningún control que el modo no muestra puede pesar en lo que se pinta: igual que el filtro
  // de categoría, cada uno vuelve a su valor neutro cuando no se ve.
  const seg = aplicaAlModo('eSeg') ? (leerCampoNum($('eSeg')) || 0) : 0;
  const pz = aplicaAlModo('ePz') ? Math.max(1, +$('ePz').value || 1) : 1;
  const costo = aplicaAlModo('eCosto') ? (leerCampoNum($('eCosto')) || 0) : 0;
  const conf = aplicaAlModo('eConf') ? (+$('eConf').value || 0.75) : 0.75;
  const fmt = V.fmt;

  const todo = universo(varId);                                 // universo completo, sin filtrar
  const dom = todo.map(x => x.v).filter(v => v > 0);
  if (dom.length < 3) { $('estSalida').innerHTML =
    `<div class="campana"><p class="nota" style="margin:0">Esta variable todavía no tiene
      suficientes datos en la base.</p></div>`; return; }
  const lo = Math.min(...dom), hi = Math.max(...dom);
  const Sfull = logStats(dom);                                 // el universo sin filtrar
  // El eje se fija una vez y no se mueve: cubre tanto los datos reales como la curva
  // completa (±3,4σ), para que ninguna cola quede cortada.
  const x0 = Math.min(Math.log(lo) - 0.28, Sfull.corto ? 1e9 : Sfull.mu - 3.15*Sfull.sg);
  const x1 = Math.max(Math.log(hi) + 0.28, Sfull.corto ? -1e9 : Sfull.mu + 3.15*Sfull.sg);

  const filtra = f => todo.filter(x => (!red || x.red === red) && (!tramo || x.tramo === tramo)
                                       && (!f || f(x)));
  const sel = filtra();
  const S = logStats(sel.map(x => x.v));

  // ---- serie principal
  const marcas = [];
  const Simp = logStats(universo('imp_seg')
    .filter(x => (!red || x.red === red) && (!tramo || x.tramo === tramo)).map(x => x.v));
  const SimpGlobal = logStats(universo('imp_seg').map(x => x.v));
  const modelo = !Simp.corto ? Simp : SimpGlobal;
  const modeloEsGlobal = Simp.corto;

  if (!S.corto && costo > 0 && fuente === 'piezas' && varId === 'imp_seg' && seg > 0)
    marcas.push({v: costo/(seg*pz*CFG.emv_imp), lbl:'equilibrio', color:'#A8382C'});

  // ---- qué tan bien calza el modelo con el dato real: esto es lo que hace creíble la campana
  const calce = S.corto ? null : calceDelModelo(S);


  const g1 = S.corto
    ? `<p class="aviso"><b>Sin datos suficientes para este corte.</b> Hay ${S.n}
        ${S.n === 1 ? 'registro' : 'registros'} y hacen falta al menos 3 para ajustar una
        distribución. Suelta un filtro.</p>`
    : grafico({series:[{...S, lbl:'centro', color:'var(--ink)'}], x0, x1, fmt, marcas,
               histo: sel.map(x=>x.v), un: V.un, alto: 340});

  const dispPts = [];
  P.filter(p => !p.sc).forEach(pp => pp.cuentas.forEach(c => {
    if (!c.seg || !c.er || !erConfiable(c.er, CFG.er_tope)) return;
    if (red && c.red !== red) return;
    const t = tramoDe(c.seg);
    if (tramo && t !== tramo) return;
    dispPts.push({lx: Math.log(c.seg), ly: Math.log(c.er), seg: c.seg, er: c.er,
      lbl: c.u || pp.u, red: c.red, tramo: t, id: pp.id, color: COLOR_Q[t]});
  }));
  const fit = dispPts.length >= 6 ? ajusteLineal(dispPts) : null;
  if (fit) dispPts.forEach(p => {
    p.esp = Math.exp(fit.a + fit.b*p.lx);
    p.ratio = p.er / p.esp;
  });
  const ordRatio = fit ? [...dispPts].sort((a,b) => b.ratio - a.ratio) : [];
  ordRatio.slice(0,5).forEach(p => p.destaca = true);
  ordRatio.slice(-3).forEach(p => p.destaca = true);

  // ---- tarifario: invertir la distribución de alcance
  const z = Z[conf] ?? 0.6745;
  const tarifa = t => tarifaSugerida(universo('imp_seg')
    .filter(x => x.tramo === t && (!red || x.red === red)).map(x => x.v), z, CFG.emv_imp);
  const tarifas = TRAMO_ORDEN.map(t => ({t, r: tarifa(t)}));

  // ---- concentración
  const { orden: emvOrd, acum } = concentracion((M.universo||[]).map(x => x.emv_clp));

  $('estSalida').innerHTML = `
  <div class="campana graf">
    <div class="chead"><h4>${esc(V.lbl)}</h4>
      <span class="nfo" data-nfo="campana" role="button" tabindex="0"
        title="Ver la fórmula y los datos de atrás"
        aria-label="Ver la fórmula y los datos de «${esc(V.lbl)}»">?</span></div>
    <div class="de">${fuente === 'base'
      ? `Universo: toda la base con métricas medidas${red ? ' · '+esc(RED[red]) : ''}${tramo ? ' · '+esc(TRAMO_LBL[tramo]) : ''} · ${S.n} cuentas`
      : `Universo: publicaciones medidas${red ? ' · '+esc(RED[red]) : ''}${tramo ? ' · '+esc(TRAMO_LBL[tramo]) : ''} · ${S.n} publicaciones`}
      · <b>el eje no se mueve</b>: al cambiar el filtro, la curva se desplaza${
        M.n_scouting ? ` · los ${nf(M.n_scouting)} perfiles que solo tienen ficha de scouting
        quedan fuera: su engagement es declarado, no medido` : ''}</div>
    ${g1}
    ${S.corto ? '' : `<div class="cifras3">
      <div class="cf"><b>${fmt(S.gm)}</b><span>centro (media geométrica)</span></div>
      <div class="cf"><b>×${S.gsd.toLocaleString('es-CL',{maximumFractionDigits:2})}</b><span>factor de dispersión</span></div>
      <div class="cf"><b>${fmt(S.gm/S.gsd)} – ${fmt(S.gm*S.gsd)}</b><span>68% del universo</span></div>
      <div class="cf"><b>${fmt(S.datos[0])} – ${fmt(S.datos[S.datos.length-1])}</b><span>mínimo y máximo reales</span></div>
    </div>
    <p class="nota" style="margin:12px 0 0">
      <b>El modelo contra el dato real.</b> De las ${calce.N} mediciones de este corte,
      <b>${calce.n1}</b> caen dentro de μ±1σ (${pf(calce.p1,0)}; la teoría dice 68,3%) y
      <b>${calce.n2}</b> dentro de μ±2σ (${pf(calce.p2,0)}; la teoría dice 95,5%).
      ${Math.abs(calce.p1-0.683) < 0.07
        ? 'El calce es bueno: la campana describe bien a nuestra base.'
        : calce.p1 > 0.683
          ? 'Hay más concentración en el centro que la que predice la campana: la base es más pareja de lo que el modelo supone.'
          : 'Hay más casos en las colas que los que predice la campana: la base es más dispar de lo que el modelo supone.'}
      La mediana real es ${fmt(calce.med)} y el centro del modelo ${fmt(S.gm)}.
      <b>La curva se ve simétrica porque el eje está en escala logarítmica</b>: en pesos y en
      seguidores la distribución está torcida hacia la derecha, y ese es justamente el hallazgo.
    </p>
    <p class="nota" style="margin:12px 0 0">Pasa el mouse por la curva: dice qué porcentaje del
      universo queda por debajo de cada valor. La fórmula, los parámetros y las
      ${S.n} filas de atrás están en el <b>?</b> de arriba a la derecha.</p>`}
  </div>

  ${EST_MODO !== 'reparto' ? '' : `<div class="campana">
    <div class="chead"><h4>Qué tenemos para vender</h4>
      <span class="nfo" data-nfo="inventario" role="button" tabindex="0"
        title="De dónde sale este inventario"
        aria-label="De dónde sale el inventario">?</span></div>
    <div class="de">El inventario de la agencia por categoría: cuánta gente hay, cuánta audiencia
      suman y cuántos se pueden despachar hoy. Esto no depende de ninguna campaña.</div>
    ${inventarioHTML()}
  </div>`}

  ${EST_MODO !== 'promesa' ? '' : `<div class="campana">
    <h4>Tarifario sugerido</h4>
    <div class="de">Lo máximo a pagar por publicación, por cada 1.000 seguidores, para que el EMV
      cubra el costo en al menos ${p0(conf)} de los casos · EMV a ${clp(CFG.emv_imp)} por
      impresión</div>
    <div class="tablaw"><table class="tabcomp"><thead><tr>
      <th>Categoría</th><th class="r">Piezas medidas</th><th class="r">Alcance típico</th>
      <th class="r">Alcance en el percentil ${Math.round((1-conf)*100)}</th>
      <th class="r">Máximo por 1.000 seguidores</th>
      <th class="r">Para ${nf(seg)} seguidores</th>
    </tr></thead><tbody>
      ${tarifas.map(({t,r}) => r
        ? `<tr><td>${esc(TRAMO_LBL[t])}</td>
            <td class="r">${r.n}</td><td class="r">${fmtRazon(r.centro)}</td>
            <td class="r">${fmtRazon(r.alcance)}</td>
            <td class="r"><b>${clp(r.porMil)}</b></td>
            <td class="r">${clp(r.porMil*seg/1000*pz)}</td></tr>`
        : `<tr class="sinDatos"><td>${esc(TRAMO_LBL[t])}</td>
            <td class="r">0</td><td class="r" colspan="4">nunca hemos medido una publicación de esta categoría</td></tr>`).join('')}
    </tbody></table></div>
    <p class="aviso"><b>Cómo se lee.</b> El tarifario invierte la distribución: busca el alcance del
      percentil ${Math.round((1-conf)*100)} y calcula cuánto EMV genera. Pagando eso, el EMV cubre el
      costo en ${p0(conf)} de los casos. Subir la confianza baja el precio máximo — es el precio de
      la certeza.
      ${tarifas.some(x => !x.r) ? `<br><b>Ojo con los huecos:</b>
      ${tarifas.filter(x => !x.r).map(x => esc(TRAMO_LBL[x.t])).join(', ')} no tienen ni una
      publicación medida. Cualquier precio para esas categorías es una apuesta, no un cálculo.` : ''}</p>
  </div>`}

  ${EST_MODO === 'reparto' || !(seg > 0 && !modelo.corto) ? '' : `<div class="campana">
    <h4>Cuánto EMV esperar</h4>
    <div class="de">Si activamos una cuenta de ${nf(seg)} seguidores con ${pz}
      ${pz===1?'publicación':'publicaciones'}${red ? ' en '+esc(RED[red]) : ''}${
      tramo ? ' · '+esc(TRAMO_LBL[tramo]) : ''}${
      modeloEsGlobal ? ' · con el promedio general, porque de esta categoría no hemos medido publicaciones' : ''}</div>
    <div class="cifras3">
      <div class="cf"><b>${clpk(seg*pz*modelo.gm*CFG.emv_imp)}</b><span>centro</span></div>
      <div class="cf"><b>${clpk(seg*pz*modelo.gm/modelo.gsd*CFG.emv_imp)} – ${clpk(seg*pz*modelo.gm*modelo.gsd*CFG.emv_imp)}</b><span>68% de las veces</span></div>
      <div class="cf"><b>${clpk(seg*pz*modelo.gm/modelo.gsd**2*CFG.emv_imp)} – ${clpk(seg*pz*modelo.gm*modelo.gsd**2*CFG.emv_imp)}</b><span>95% de las veces</span></div>
      <div class="cf"><b>${clpk(seg*pz*modelo.gm*CFG.emv_imp*CFG.activacion)}</b><span>ajustado por activación ${p0(CFG.activacion)}</span></div>
    </div>
    ${costo > 0 ? (() => {
      const be = costo/(seg*pz*CFG.emv_imp);
      const prob = Phi((Math.log(be) - modelo.mu)/modelo.sg);
      return `<h4 style="margin-top:22px">Y el costo, dentro del mismo universo</h4>
        <div class="de">Si le pagamos ${clp(costo)}</div>
        <div class="cifras3">
          <div class="cf"><b>${fmtRazon(be)}</b><span>alcance necesario para empatar</span></div>
          <div class="cf" style="${prob>0.5?'background:var(--warn-bg)':''}"><b>${Math.round(prob*100)}%</b>
            <span>probabilidad de no recuperarlo</span></div>
          <div class="cf"><b>${clp(costo/(seg*pz*modelo.gm)*1000)}</b><span>costo por mil impresiones</span></div>
          <div class="cf"><b>${(seg*pz*modelo.gm*CFG.emv_imp/costo).toLocaleString('es-CL',{maximumFractionDigits:2})}x</b>
            <span>retorno en EMV, en el centro</span></div>
        </div>
        <p class="nota" style="margin:12px 0 0">${prob > 0.5
          ? '<b>A ese precio lo más probable es perder:</b> más de la mitad del universo rinde por debajo del equilibrio.'
          : prob > 0.25 ? 'Zona razonable, pero no es seguro.'
          : '<b>Buen precio:</b> casi todo el universo rinde por encima del equilibrio.'}</p>`;
    })() : ''}
  </div>`}

  <div class="campana">
    <h4>Concentración: de quién depende el resultado</h4>
    <div class="de">Qué parte de todo el EMV que hemos generado lo hicieron las mejores
      publicaciones · ${emvOrd.length} publicaciones medidas</div>
    <div class="hbars">
      ${[1,3,5,10].filter(k => k <= emvOrd.length).map(k => `<div class="hbar">
        <span class="lb">Top ${k} ${k===1?'pieza':'piezas'}</span>
        <span class="via"><i class="${k<=3?'oscuro':''}" style="width:${acum(k)*100}%"></i></span>
        <span class="n">${p0(acum(k))}</span></div>`).join('')}
    </div>
    <p class="nota" style="margin:10px 0 0">${emvOrd.length >= 10
      ? `<b>${p0(acum(3))} de todo el EMV lo hicieron 3 publicaciones de ${emvOrd.length}.</b>
         El resultado depende de unos pocos aciertos, no del promedio. Eso justifica trabajar con
         más gente de la que se necesita: no es desperdicio, es cómo se compra una probabilidad.`
      : 'Con pocas publicaciones medidas esta lectura todavía es débil.'}</p>
  </div>

  <div class="campana">
    <h4>Qué tan sólido es esto</h4>
    <div class="de">La honestidad del método</div>
    <div class="tablaw"><table class="tabcomp"><thead><tr><th>Control</th><th>Resultado</th></tr></thead><tbody>
      <tr><td>Registros en el corte elegido</td><td><b>${S.n}</b>${S.n < 8 ? ' — pocos, léelo con pinzas' : ''}</td></tr>
      ${S.corto ? '' : `<tr><td>Asimetría sobre los valores crudos</td>
        <td>${S.asimCru.toLocaleString('es-CL',{maximumFractionDigits:2})}
          ${Math.abs(S.asimCru) > 1 ? '— muy sesgada, una campana normal no sirve' : ''}</td></tr>
      <tr><td>Asimetría en logaritmos</td>
        <td>${S.asim.toLocaleString('es-CL',{maximumFractionDigits:2})}
          ${Math.abs(S.asim) < 0.6 ? '— acampanada, el ajuste es válido' : '— todavía sesgada, tómalo como aproximación'}</td></tr>
      <tr><td>Banda ±1σ sobre valores crudos</td>
        <td>${fmt(S.media - S.sd)} – ${fmt(S.media + S.sd)}
          ${S.media - S.sd < 0 ? '<b> ← negativo, que no existe: por eso se usa la escala logarítmica</b>' : ''}</td></tr>`}
      <tr><td>Publicaciones medidas en total</td><td>${(M.universo||[]).length}</td></tr>
      <tr><td>Categorías sin ninguna publicación medida</td>
        <td>${tarifas.filter(x=>!x.r).length
          ? '<b>'+tarifas.filter(x=>!x.r).map(x=>TRAMO_LBL[x.t]).join(', ')+'</b>'
          : 'ninguna'}</td></tr>
    </tbody></table></div>
  </div>`;

  // el estado queda guardado para que el panel del "?" pueda armarse a demanda
  guardarEstado({V, fmt, S, sel, fuente, red, tramo, dispPts, fit, ordRatio});

  engancharGraficos($('estSalida'), fmt);
};
// Cada tecla en los campos de Estadística rearmaba todos los gráficos. Se pinta cuando la
// persona deja de escribir: los 150 ms no se notan y el panel deja de trabarse.
let estPintar;
export const pintarEstPronto = () => { clearTimeout(estPintar); estPintar = setTimeout(pintarEst, 150); };
