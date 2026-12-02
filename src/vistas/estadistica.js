// Estadística: cómo se reparte lo que la agencia midió, qué alcance prometer y si un precio conviene.
// Las variables (VARS) se ajustan a una log-normal (calculo/estadistica.js); acá están los gráficos
// SVG, el panel del "?" con la fórmula y las filas de atrás, y la pantalla (pintarEst).
import { esc, kf, nf, pf, p0, clp, clpk } from '../ui/formato.js';
import { cabeceraModal } from '../ui/modal.js';
import { copiarBtn } from '../ui/copiar.js';
import { $ } from '../ui/dom.js';
import { RED } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { percentilEmp, erConfiable } from '../calculo/engagement.js';
import { tramoDe, TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { Phi, mediana, logStats, ajusteLineal, porSeguidor } from '../calculo/estadistica.js';
import { B, M, P, CFG, versionP } from '../estado.js';
import { inventarioHTML, rendimientoHTML } from './home.js';
import { esB } from '../ui/version.js';
import { leerCampoNum, prepararCamposNum } from '../ui/campos-num.js';
import { grafico, engancharGraficos } from '../ui/graficos.js';
import { abrirCapa, cerrarCapa } from '../ui/capa.js';

/* ================= MATEMÁTICA ================= */
// La normal (erf, Phi), la mediana y logStats (el ajuste log-normal) viven en calculo/estadistica.js.
export const Z = {0.6:0.2533, 0.7:0.5244, 0.75:0.6745, 0.8:0.8416, 0.9:1.2816};  // z exactos

/* ================= CATÁLOGO DE VARIABLES ================= */
const fmtPct = v => (v*100).toLocaleString('es-CL',
  {maximumFractionDigits: v < 0.01 ? 2 : v < 0.1 ? 1 : 0}) + '%';
const fmtRazon = v => v >= 1.2
  ? '×' + v.toLocaleString('es-CL',{maximumFractionDigits:1}) : fmtPct(v);
const fmtNum = v => v >= 1000 ? kf(v) : v.toLocaleString('es-CL',{maximumFractionDigits:1});

// filas del universo: {v, red, tramo, quien, seg}
const filasBase = campo => {
  const out = [];
  // Solo cuentas con datos MEDIDOS. Las que vienen de la planilla de scouting traen
  // engagement declarado por la propia influencer: sirve para buscar, no para medir.
  P.filter(p => !p.sc).forEach(p => p.cuentas.forEach(c => {
    const v = campo(c, p);
    if (v == null || !(v > 0)) return;
    out.push({v, red: c.red, tramo: tramoDe(c.seg), quien: c.u || p.u, seg: c.seg, id: p.id});
  }));
  return out;
};
const pctCL = c => { const h = (c.paises||[]).find(x => x && x[0] === 'CL'); return h ? h[1] : null; };

export const VARS = {
  base: {
    er:    {lbl:'Engagement de la cuenta', fmt:fmtPct, un:'de engagement',
            // bajo el tope y bajo 100 % (erConfiable): un engagement imposible no entra en la distribución
            f: () => filasBase(c => erConfiable(c.er, CFG.er_tope) ? c.er : null)},
    seg:   {lbl:'Seguidores por cuenta', fmt:fmtNum, un:'seguidores', tauto:1,
            f: () => filasBase(c => c.seg)},
    likes: {lbl:'Likes promedio por publicación', fmt:fmtNum, un:'likes',
            f: () => filasBase(c => c.likes)},
    coms:  {lbl:'Comentarios promedio por publicación', fmt:fmtNum, un:'comentarios',
            f: () => filasBase(c => c.coms)},
    score: {lbl:'Calidad de audiencia', fmt:fmtPct, un:'de score',
            f: () => filasBase(c => c.score)},
    muj:   {lbl:'Audiencia femenina', fmt:fmtPct, un:'de mujeres',
            f: () => filasBase(c => c.muj)},
    chl:   {lbl:'Audiencia en Chile', fmt:fmtPct, un:'en Chile',
            f: () => filasBase(c => pctCL(c))},
  },
  piezas: {
    // Las dos razones por seguidor dejan fuera las piezas de cuentas con 0 seguidores (porSeguidor): daban Infinity.
    imp_seg:  {lbl:'Alcance por pieza, sobre sus seguidores', fmt:fmtRazon, un:'de sus seguidores',
               f: () => porSeguidor(M.universo, 'impresiones').map(x => ({...x, tramo: tramoDe(x.seg)}))},
    emv_pieza:{lbl:'EMV por pieza', fmt:clpk, un:'de EMV',
               f: () => (M.universo||[]).map(x => ({v: x.emv_clp, red:x.red,
                 tramo: tramoDe(x.followers), seg:x.followers}))},
    emv_seg:  {lbl:'EMV por seguidor, por pieza', fmt:v => '$'+fmtNum(v), un:'por seguidor',
               f: () => porSeguidor(M.universo, 'emv_clp').map(x => ({...x, tramo: tramoDe(x.seg)}))},
    er_pieza: {lbl:'Engagement de la pieza publicada', fmt:fmtPct, un:'de engagement',
               f: () => (M.universo||[]).filter(x => x.er > 0).map(x => ({v: x.er, red:x.red,
                 tramo: tramoDe(x.followers), seg:x.followers}))},
  },
};
const COLOR_Q = {Nano:'var(--q1)', Micro:'var(--q2)', Macro:'var(--q4)',
                 Celebrity:'var(--q5)'};
// La fuente ya no se elige: se deduce de la variable. Las de cuenta salen de toda la base;
// el alcance y el EMV solo existen para piezas publicadas, porque solo se reportan
// impresiones de las publicaciones que estuvieron dentro de una campaña nuestra.
// Los universos de las variables se arman recorriendo la base (~13 mil cuentas) y no cambian al
// mover un filtro, los seguidores o el costo: se guardan por variable y se botan si cambia el
// tope de engagement (CFG.er_tope), si cambian las personas (versionP) o con invalidarUniversos,
// que invalidarCachesER llama al guardar la configuración.
const UNIVERSOS = new Map();
export const invalidarUniversos = () => { UNIVERSOS.clear(); };
export const universo = id => {
  const clave = `${id}|${CFG.er_tope}|${versionP()}`;
  let filas = UNIVERSOS.get(clave);
  if (!filas) {
    filas = (VARS.base[id] || VARS.piezas[id] || VARS.base.er).f();
    UNIVERSOS.set(clave, filas);
  }
  return filas;
};
const eF = () => VARS.base[$('eVar').value] ? 'base' : 'piezas';
const eV = () => VARS.base[$('eVar').value] || VARS.piezas[$('eVar').value] || VARS.base.er;
export const N_BASE = {size: M.n_cuentas};   // cuentas perfiladas en la base
const pintarVars = () => {
  const actual = $('eVar').value;
  $('eVar').innerHTML =
    `<optgroup label="De toda la base · ${N_BASE.size} cuentas">` +
    Object.entries(VARS.base).map(([id,v]) => `<option value="${id}">${esc(v.lbl)}</option>`).join('') +
    `</optgroup><optgroup label="Solo de las piezas publicadas · ${(M.universo||[]).length} piezas">` +
    Object.entries(VARS.piezas).map(([id,v]) => `<option value="${id}">${esc(v.lbl)}</option>`).join('') +
    `</optgroup>`;
  if (actual && (VARS.base[actual] || VARS.piezas[actual])) $('eVar').value = actual;
};
/* ---------- los controles se arman según la pregunta elegida ---------- */
// Antes había seis campos siempre visibles y la mayoría no aplicaba a lo que estabas mirando.
// Ahora la pregunta manda: cada modo muestra solo lo suyo.
let EST_MODO = 'reparto';
const CTRL_HTML = `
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
const aplicarModo = () => {
  $('eCtrl').querySelectorAll('.campo').forEach(c =>
    c.classList.toggle('oculto', !c.dataset.para.split(' ').includes(EST_MODO)));
  document.querySelectorAll('#ePreg .preg').forEach(b => {
    b.classList.toggle('on', b.dataset.modo === EST_MODO);
    b.setAttribute('aria-pressed', String(b.dataset.modo === EST_MODO));
  });
};

export const teoriaHTML = (S, fmt) => `    <div class="teoria">
      <div class="tcol">
        <span class="eyebrow">La distribución normal</span>
        <div class="formula">
          <span class="fx">f(x)&nbsp;=</span>
          <span class="frac"><span class="num">1</span><span class="den">σ√2π</span></span>
          <span class="fe">e</span><span class="fexp">−
            <span class="frac chico"><span class="num">(x − μ)²</span><span class="den">2σ²</span></span>
          </span>
        </div>
        <p class="nota" style="margin:10px 0 0">
          <b>μ</b> (mu) es la media: define <b>dónde</b> está el centro de la campana.<br>
          <b>σ</b> (sigma) es la desviación estándar: define <b>qué tan ancha</b> es.<br>
          <b>σ²</b> es la varianza, el cuadrado de sigma. En la fórmula aparece σ², pero lo que se
          usa para las bandas es σ.
        </p>
        <div class="params" style="margin-top:12px">
          <div class="pr"><b>μ = ${S.mu.toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
            <span>la media, en logaritmos</span>
            <em>= ${fmt(S.gm)} en escala normal</em></div>
          <div class="pr"><b>σ = ${S.sg.toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
            <span>la desviación estándar</span>
            <em>= factor ×${S.gsd.toLocaleString('es-CL',{maximumFractionDigits:2})}</em></div>
        </div>
      </div>
      <div class="tcol">
        <span class="eyebrow">Las tres propiedades, en nuestro caso</span>
        <div class="prop"><h5>Simétrica</h5>
          <p>Media, mediana y moda caen en el mismo punto, justo en el centro.
          <b>En nuestros datos eso se cumple en logaritmos</b>, no en la escala normal: ahí la
          media es ${fmt(S.media)} y la mediana ${fmt(mediana(S.datos))} — distintas,
          porque unas pocas piezas virales estiran el promedio. Es la razón de usar logaritmos.</p></div>
        <div class="prop"><h5>Regla 68 – 95 – 99,7</h5>
          <p>El 68% de los datos cae a ±1σ de la media, el 95% a ±2σ y el 99,7% a ±3σ. Son los tres
          corchetes bajo la curva. En nuestra escala las bandas se
          <b>multiplican y dividen</b> por el factor:
          <br>±1σ → ${fmt(S.gm/S.gsd)} a ${fmt(S.gm*S.gsd)}
          <br>±2σ → ${fmt(S.gm/S.gsd**2)} a ${fmt(S.gm*S.gsd**2)}
          <br>±3σ → ${fmt(S.gm/S.gsd**3)} a ${fmt(S.gm*S.gsd**3)}</p></div>
        <div class="prop"><h5>Aparece en todos lados</h5>
          <p>Estaturas, errores de medición, notas de pruebas. Cuando algo es la <b>suma</b> de
          muchos factores chicos e independientes, tiende a ser normal: es el Teorema del Límite
          Central. <b>Cuando es el producto en vez de la suma</b> —como el alcance de una
          publicación, que se multiplica por el algoritmo, la hora, el tema, los compartidos— la
          suma ocurre en los logaritmos, y el resultado es log-normal. Es el mismo teorema visto
          desde otro lado.</p></div>
      </div>
    </div>
`;

/* ================= EL PANEL DEL "?" ================= */
export let EST_ST = null;
export const zDe = (v, S) => (Math.log(v) - S.mu)/S.sg;
const filasTabla = (cols, filas) => `<div class="filastab"><table>
  <thead><tr>${cols.map(c => `<th${c[1]?' class="r"':''}>${esc(c[0])}</th>`).join('')}</tr></thead>
  <tbody>${filas.map(f => `<tr>${f.map((v,i) =>
    `<td${cols[i][1]?' class="r"':''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

export const NFO = {
  campana: () => {
    const {V, fmt, S, sel} = EST_ST;
    if (S.corto) return {tit:'Sin datos suficientes', de:'', body:
      '<p class="nota">Este corte tiene menos de 3 registros.</p>'};
    const ord = [...sel].sort((a,b) => b.v - a.v);
    return {
      tit: 'La lógica de la campana',
      de: `${esc(V.lbl)} · ${S.n} registros`,
      body: `
      <span class="eyebrow" style="display:block;margin-bottom:12px">Cómo se calcula, paso a paso</span>
      <div class="paso2"><span class="n">1</span><p>Se toman los <b>${S.n} valores</b> del universo
        elegido. Están todos listados más abajo.</p></div>
      <div class="paso2"><span class="n">2</span><p>Se les aplica <b>logaritmo natural</b>. Sin ese
        paso la campana no sirve: la asimetría cruda es
        <b>${S.asimCru.toLocaleString('es-CL',{maximumFractionDigits:2})}</b> y una normal daría un
        límite inferior de ${fmt(S.media - S.sd)}${S.media - S.sd < 0 ? ' — negativo, imposible' : ''}.
        En logaritmos la asimetría baja a
        <b>${S.asim.toLocaleString('es-CL',{maximumFractionDigits:2})}</b>.</p></div>
      <div class="paso2"><span class="n">3</span><p>De esos logaritmos se sacan la <b>media (μ)</b> y
        la <b>desviación estándar (σ)</b>. Eso define la campana:
        <code>ln(X) ~ N(μ = ${S.mu.toLocaleString('es-CL',{maximumFractionDigits:3})} ;
        σ² = ${(S.sg**2).toLocaleString('es-CL',{maximumFractionDigits:3})})</code></p></div>
      <div class="paso2"><span class="n">4</span><p>Para volver a la escala legible se eleva
        <i>e</i> a esos números: <b>e<sup>μ</sup> = ${fmt(S.gm)}</b> es el centro y
        <b>e<sup>σ</sup> = ×${S.gsd.toLocaleString('es-CL',{maximumFractionDigits:2})}</b> es el
        factor con el que se multiplican y dividen las bandas.</p></div>
      <div class="params">
        <div class="pr"><b>μ = ${S.mu.toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
          <span>mu · la media, en logaritmos</span>
          <em>se lee como ${fmt(S.gm)} al volver a la escala normal (e<sup>μ</sup>)</em></div>
        <div class="pr"><b>σ = ${S.sg.toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
          <span>sigma · la desviación estándar</span>
          <em>se lee como el factor ×${S.gsd.toLocaleString('es-CL',{maximumFractionDigits:2})} (e<sup>σ</sup>)</em></div>
        <div class="pr"><b>σ² = ${(S.sg**2).toLocaleString('es-CL',{maximumFractionDigits:3})}</b>
          <span>la varianza · sigma al cuadrado</span>
          <em>es σ multiplicado por sí mismo; no tiene lectura directa en la escala normal</em></div>
        <div class="pr"><b>n = ${S.n}</b><span>cuántos datos hay detrás</span>
          <em>${S.n < 8 ? 'pocos: las bandas son anchas por eso' : 'suficientes para leer la forma'}</em></div>
      </div>
      <p class="nota" style="margin:14px 0 0">
        <b>Cómo se lee la notación.</b> <code>ln(X) ~ N(μ, σ²)</code> se dice: <i>el logaritmo de
        la variable sigue una distribución normal con media μ y varianza σ²</i>. <b>σ es la
        desviación estándar</b> y <b>σ² es la varianza</b>. Si escribiéramos <code>X ~ N(μ, σ²)</code>
        estaríamos diciendo que la variable misma es normal, y no lo es: su asimetría cruda es
        ${S.asimCru.toLocaleString('es-CL',{maximumFractionDigits:2})}. Lo normal es su logaritmo,
        y a eso se le llama <b>log-normal</b>.</p>
      ${teoriaHTML(S, fmt)}
      <span class="eyebrow" style="display:block;margin:24px 0 4px">Las ${S.n} filas que hay detrás</span>
      <p class="nota" style="margin:0">Ordenadas de mayor a menor. <b>z</b> es a cuántas
        desviaciones está del centro; <b>percentil</b> es qué porcentaje del universo queda por
        debajo.</p>
      ${filasTabla([['#',1],['Quién'],['Red'],['Categoría'],[V.lbl,1],['ln(valor)',1],['z',1],['Percentil',1]],
        ord.map((x,i) => [i+1, esc(x.quien || '—'), esc(RED[x.red]||x.red||'—'),
          esc(TRAMO_LBL[x.tramo]||'—'), '<b>'+fmt(x.v)+'</b>',
          Math.log(x.v).toLocaleString('es-CL',{maximumFractionDigits:3}),
          (zDe(x.v,S) >= 0 ? '+' : '') + zDe(x.v,S).toLocaleString('es-CL',{maximumFractionDigits:2}),
          percentilEmp(x.v, S.datos) + '%']))}
      <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
        <button class="pbtn sec" id="nfoCopiar">Copiar las filas</button></div>`,
      copiar: () => [['#','quien','red','categoria',V.lbl,'valor','ln','z','percentil'].join('\t')]
        .concat(ord.map((x,i) => [i+1, x.quien||'', RED[x.red]||'', TRAMO_LBL[x.tramo]||'',
          fmt(x.v), x.v, Math.log(x.v).toFixed(4), zDe(x.v,S).toFixed(3),
          percentilEmp(x.v, S.datos)+'%'].join('\t'))).join('\n'),
    };
  },
  emvseg: () => ({
    tit: 'EMV por seguidor, explicado',
    de: 'Medido en nuestras campañas',
    body: `
      <div class="paso2"><span class="n">1</span><p>Se suma <b>todo el EMV</b> que generó cada
        categoría en las campañas cargadas, y se divide por la <b>suma de seguidores</b> de la
        gente de esa categoría que participó.</p></div>
      <div class="paso2"><span class="n">2</span><p>Es una razón, no un total: responde
        <i>¿cuánto valor entrega cada seguidor que contrato?</i> Por eso un nano puede ganarle a un
        celebrity aunque genere mucho menos EMV en total.</p></div>
      <div class="paso2"><span class="n">3</span><p>El EMV sale de multiplicar las impresiones por
        ${clp(CFG.emv_imp)}, que es la tarifa que usamos. Ese valor se puede cambiar en
        <b>Ajustes y fórmulas</b> y todo se recalcula.</p></div>
      <div class="paso2"><span class="n">4</span><p><b>Cuidado:</b> con
        ${B.n_posts} piezas medidas esto es una señal fuerte pero temprana. Cada campaña que entre
        lo afina.</p></div>`
  }),
  noticias: () => ({
    tit: 'Para qué sirve este espacio',
    de: 'Lo que no sale en ningún export',
    body: `
      <div class="paso2"><span class="n">1</span><p>Hay cosas que deciden una campaña y no están en
        ningún dato: que a alguien lo estén funando, que cambió de agencia, que se le viralizó algo
        la semana pasada. Eso vive acá.</p></div>
      <div class="paso2"><span class="n">2</span><p>Las publica un admin. Se elige el tipo
        —<b>funa</b>, <b>la está rompiendo</b>, <b>ojo con esto</b> o <b>dato</b>— y se puede
        enlazar al creador para saltar a su plantilla.</p></div>
      <div class="paso2"><span class="n">3</span><p>Las primeras tres salen solas de la base: un
        engagement fuera de rango, quién más EMV generó y cuánta gente activada no tiene ficha de
        envío. Esas no se pueden borrar porque se recalculan.</p></div>
      <div class="paso2"><span class="n">4</span><p>Quedan en la base del equipo: las ve todo el
        equipo, en cualquier computador.</p></div>`
  }),
  inventario: () => ({
    tit: 'De dónde sale el inventario',
    de: `${nf(P.length)} creadores en la base`,
    body: `
      <div class="paso2"><span class="n">1</span><p>Se cuenta <b>una fila por persona</b>, no por
        cuenta: si alguien tiene Instagram y TikTok, cuenta una vez. Su categoría sale de la
        <b>suma</b> de seguidores de todas sus redes.</p></div>
      <div class="paso2"><span class="n">2</span><p>Los cortes son los de la agencia, verificados
        contra la planilla maestra: <b>Nano</b> hasta 10 mil, <b>Micro</b> de 10 mil a 100 mil,
        <b>Macro</b> de 100 mil a un millón y <b>Celebrity</b> sobre el millón.</p></div>
      <div class="paso2"><span class="n">3</span><p><b>Listos para despachar</b> son los que tienen
        RUT y dirección cargados. Es el cuello de botella real: la audiencia está, los datos de
        envío no.</p></div>
      <div class="paso2"><span class="n">4</span><p>La <b>audiencia sumada</b> no es alcance: es la
        suma de seguidores. El alcance real de una pieza es una fracción de eso —
        ${p0(CFG.imp_seg_INSTA)} en Instagram y ${p0(CFG.imp_seg_TIK_TOK)} en TikTok, según lo que
        medimos.</p></div>`
  }),
  despacho: () => ({
    tit: 'Qué trae la tabla de despachos',
    de: `${nf((M.despachos||{}).n || 0)} filas`,
    body: `
      <div class="paso2"><span class="n">1</span><p>Cada fila es <b>un envío</b> de una planilla de
        despacho: la que la agencia le entrega al courier.</p></div>
      <div class="paso2"><span class="n">2</span><p>El cruce con la base se intenta primero por
        <b>RUT</b> y, si no hay, por <b>nombre exacto</b>. Por eso hay filas marcadas como
        "no reconocida": o falta el RUT en la planilla, o el nombre está escrito distinto.</p></div>
      <div class="paso2"><span class="n">3</span><p>El <b>producto</b> es literal: se toma la
        columna de comentario de la planilla, sin interpretarla.</p></div>
      <div class="paso2"><span class="n">4</span><p>Lo que falta para que esto sea seguimiento:
        <b>estado del envío, fecha de entrega y número de seguimiento</b>. Con eso se puede cerrar
        el círculo contra las publicaciones.</p></div>`
  }),
  auditoria: () => ({
    tit: 'Cómo se mide la salud de la base',
    de: `${nf(P.length)} creadores`,
    body: `
      <div class="paso2"><span class="n">1</span><p>Cada barra es un campo dividido por el
        <b>total de creadores</b> de la base, no por los que tienen ese campo.</p></div>
      <div class="paso2"><span class="n">2</span><p><b>Con métricas medidas</b> son los que tienen
        medición nuestra. El resto tiene ficha de scouting: seguidores y engagement declarados.</p></div>
      <div class="paso2"><span class="n">3</span><p><b>Ficha de envío completa</b> exige RUT
        <i>y</i> dirección. Es el número que decide si podemos despachar sin escribirle a la
        persona.</p></div>
      <div class="paso2"><span class="n">4</span><p>Las barras en rojo son las que están bajo el
        30%: ahí está el trabajo pendiente del equipo.</p></div>`
  }),
  uso: () => ({
    tit: 'Cómo se mide el uso',
    de: 'Por persona, a nombre de quien entró',
    body: `
      <div class="paso2"><span class="n">1</span><p>Cada vez que alguien abre la plataforma se suma una
        <b>sesión</b>. El tiempo se cuenta en bloques de 30 segundos mientras la pestaña está
        a la vista: una pestaña de fondo no suma.</p></div>
      <div class="paso2"><span class="n">2</span><p>Se registran las <b>vistas</b> que se abren, las
        <b>plantillas</b> consultadas, las <b>búsquedas</b>, los <b>duelos</b> comparados, las
        <b>campañas</b> creadas, los creadores <b>agregados a mano</b> y las <b>ediciones</b>.</p></div>
      <div class="paso2"><span class="n">3</span><p>Queda en la base, a nombre de cada persona, y solo un
        admin lo ve. Se guardan ids y tipos: nunca lo que se escribió en la búsqueda ni datos de
        contacto. Los envíos se juntan cada 30 segundos y al dejar la pestaña.</p></div>`
  })
};
export const abrirNfo = tipo => {
  if (!NFO[tipo]) return;
  const D = NFO[tipo]();
  if (!D) return;
  $('nfobox').innerHTML = `${cabeceraModal(esc(D.tit), esc(D.de), {idCerrar: 'nfoX', ancho: false})}
    <div class="nfobody">${D.body}</div>`;
  $('nfow').classList.add('on'); sfx('abrir');
  // 2026-11-17: capa modal en B (ui/capa.js): el foco entra al título, Tab no sale y al cerrar vuelve al «?»
  abrirCapa($('nfow'), { dialogo: $('nfobox'), cerrar: cerrarNfo });
  $('nfobox').scrollTop = 0;
  $('nfobox').querySelector('#nfoX').onclick = cerrarNfo;
  const bc = $('nfobox').querySelector('#nfoCopiar');
  if (bc && D.copiar) bc.onclick = () =>
    copiarBtn(bc, () => D.copiar(), {ok: '✓ Copiadas', vuelta: 'Copiar las filas'});
};
const cerrarNfo = () => { $('nfow').classList.remove('on'); sfx('cerrar'); cerrarCapa($('nfow')); };

/* ================= LA VISTA ================= */
export const pintarEst = () => {
  // Rendimiento (B, S31): "Dónde rinde mejor cada seguidor", que en A sigue en el Home. Si la pestaña quedó
  // elegida y se vuelve a A, se pasa a la primera pregunta (al cambiar A ↔ B main.js vuelve a llamar acá).
  $('estSub').textContent = esB()
    ? 'Tres preguntas comerciales y el rendimiento por categoría y por red, con lo que la agencia ya midió. Nada de esto es por campaña: es la cartera completa.'
    : 'Tres preguntas comerciales, respondidas con lo que la agencia ya midió. Nada de esto es por campaña: es la cartera completa.';
  if (EST_MODO === 'rendimiento') {
    if (esB()) { $('estSalida').innerHTML = `<div class="campana rendimiento">${rendimientoHTML()}</div>`; return; }
    EST_MODO = 'reparto'; aplicarModo();
  }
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
  const calce = (() => {
    if (S.corto) return null;
    const d = S.datos, N = d.length;
    const dentro = k => d.filter(v => Math.abs(Math.log(v) - S.mu) <= k*S.sg).length;
    const med = mediana(d);
    return {n1: dentro(1), n2: dentro(2), p1: dentro(1)/N, p2: dentro(2)/N, med, N};
  })();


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
  const tarifa = t => {
    const st = logStats(universo('imp_seg')
      .filter(x => x.tramo === t && (!red || x.red === red)).map(x => x.v));
    if (st.corto) return null;
    const alcance = Math.exp(st.mu - z*st.sg);        // percentil (1-conf) del alcance
    return {alcance, porMil: 1000*alcance*CFG.emv_imp, n: st.n, centro: st.gm};
  };
  const tarifas = TRAMO_ORDEN.map(t => ({t, r: tarifa(t)}));

  // ---- concentración
  const emvOrd = (M.universo||[]).map(x => x.emv_clp).sort((a,b)=>b-a);
  const totEmv = emvOrd.reduce((a,b)=>a+b,0) || 1;
  const acum = k => emvOrd.slice(0,k).reduce((a,b)=>a+b,0)/totEmv;

  $('estSalida').innerHTML = `
  <div class="campana graf">
    <div class="chead"><h4>${esc(V.lbl)}</h4>
      <span class="nfo" data-nfo="campana" role="button" tabindex="0"
        title="Ver la fórmula y los datos de atrás">?</span></div>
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
        title="De dónde sale este inventario">?</span></div>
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
        ? `<tr><td><span class="pt" style="background:${COLOR_Q[t]}"></span>${esc(TRAMO_LBL[t])}</td>
            <td class="r">${r.n}</td><td class="r">${fmtRazon(r.centro)}</td>
            <td class="r">${fmtRazon(r.alcance)}</td>
            <td class="r"><b>${clp(r.porMil)}</b></td>
            <td class="r">${clp(r.porMil*seg/1000*pz)}</td></tr>`
        : `<tr class="sinDatos"><td><span class="pt" style="background:var(--line2)"></span>${esc(TRAMO_LBL[t])}</td>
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
  EST_ST = {V, fmt, S, sel, fuente, red, tramo, dispPts, fit, ordRatio};

  engancharGraficos($('estSalida'), fmt);
};
// Cada tecla en los campos de Estadística rearmaba todos los gráficos. Se pinta cuando la
// persona deja de escribir: los 150 ms no se notan y el panel deja de trabarse.
let estPintar;
const pintarEstPronto = () => { clearTimeout(estPintar); estPintar = setTimeout(pintarEst, 150); };

// Los controles y listeners de la vista. main.js lo llama donde estaba este código.
export const montarEstadistica = () => {
  $('eCtrl').innerHTML = CTRL_HTML;
  prepararCamposNum($('eCtrl'));   // seguidores y costo: en B, de texto con punto de miles (revisión 2026-11-16, #6)
  $('eTramo').innerHTML = '<option value="">Todas las categorías</option>' +
    TRAMO_ORDEN.map(t => `<option value="${t}">${TRAMO_LBL[t]}</option>`).join('');
  $('ePreg').addEventListener('click', e => {
    const b = e.target.closest('[data-modo]'); if (!b) return;
    EST_MODO = b.dataset.modo; aplicarModo(); sfx('tick');
    // cada pregunta arranca con la variable que le sirve
    if (EST_MODO === 'promesa' || EST_MODO === 'precio') $('eVar').value = 'imp_seg';
    else if (!VARS.base[$('eVar').value]) $('eVar').value = 'er';
    pintarEst();
  });
  $('nfow').addEventListener('click', e => { if (e.target.id === 'nfow') cerrarNfo(); });
  // Escape lo cierra desde ui/capa.js
  // S46: el clic en un "?" ([data-nfo], también en el Home) lo escucha main.js, que carga este módulo y llama a abrirNfo.
  ['eVar','eRed','eTramo','eSeg','ePz','eCosto','eConf'].forEach(id =>
    $(id).addEventListener('input', pintarEstPronto));
  pintarVars();
  aplicarModo();
  $('pieEst').innerHTML = `<b>Esta pantalla no habla de una campaña.</b> Habla de la operación
    comercial completa: todo lo que la agencia ha medido, junto. Sirve para decidir a quién
    contactar, cuánto pagar y qué esperar — antes de que exista una campaña.
    <br><b>Por qué algunas variables dicen "de las publicaciones medidas".</b>
    Casi todo sale de la base completa: engagement, seguidores, likes, audiencia — ${N_BASE.size}
    cuentas. Pero el <b>alcance y el EMV solo existen donde hubo una publicación medida</b>
    (${(M.universo||[]).length} hasta ahora), porque solo hay impresiones de las publicaciones
    que estuvieron bajo tracking. No es una decisión de diseño: es lo que hay, y ese grupo crece con
    cada export que entre.
    <br><b>Para qué sirve esta pantalla.</b> No es una evolución en el tiempo: es
    la distribución de lo que ya midió la agencia. Te dice si un número está en el centro de lo normal
    o en la cola, y con qué probabilidad.
    <br><b>El caso de uso de costo:</b> pones lo que te piden cobrar y te dice qué rendimiento hace
    falta para no perder, y qué porcentaje del universo rinde por debajo de eso. Esa es la
    probabilidad de perder plata a ese precio.`;
};
