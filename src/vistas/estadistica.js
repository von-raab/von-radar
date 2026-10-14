// Estadística: cómo se reparte lo que la agencia midió, qué alcance prometer y si un precio conviene.
// Las variables (VARS) se ajustan a una log-normal (calculo/estadistica.js); acá están los gráficos
// SVG, el panel del "?" con la fórmula y las filas de atrás, y la pantalla (pintarEst).
import { esc, kf, nf, pf, p0, clp, clpk } from '../ui/formato.js';
import { cabeceraModal } from '../ui/modal.js';
import { copiarBtn } from '../ui/copiar.js';
import { $ } from '../ui/dom.js';
import { RED } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { percentilEmp } from '../calculo/engagement.js';
import { tramoDe, TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { Phi, mediana, logStats, ajusteLineal } from '../calculo/estadistica.js';
import { B, M, P, CFG } from '../estado.js';
import { abrir } from './ficha.js';
import { inventarioHTML } from './home.js';

/* ================= MATEMÁTICA ================= */
// La normal (erf, Phi), la mediana y logStats (el ajuste log-normal) viven en calculo/estadistica.js.
export const Z = {0.6:0.2533, 0.7:0.5244, 0.75:0.6745, 0.8:0.8416, 0.9:1.2816};  // z exactos

/* ================= CATÁLOGO DE VARIABLES ================= */
const fmtPct = v => (v*100).toLocaleString('es-CL',
  {maximumFractionDigits: v < 0.01 ? 2 : v < 0.1 ? 1 : 0}) + '%';
const fmtRazon = v => v >= 1.2
  ? '×' + v.toLocaleString('es-CL',{maximumFractionDigits:1}) : fmtPct(v);
const fmtNum = v => v >= 1000 ? kf(v) : v.toLocaleString('es-CL',{maximumFractionDigits:1});
const razon = fmtRazon;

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
            f: () => filasBase(c => (c.er != null && c.er <= CFG.er_tope) ? c.er : null)},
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
    imp_seg:  {lbl:'Alcance por pieza, sobre sus seguidores', fmt:fmtRazon, un:'de sus seguidores',
               f: () => (M.universo||[]).map(x => ({v: x.impresiones/x.followers, red:x.red,
                 tramo: tramoDe(x.followers), seg:x.followers}))},
    emv_pieza:{lbl:'EMV por pieza', fmt:clpk, un:'de EMV',
               f: () => (M.universo||[]).map(x => ({v: x.emv_clp, red:x.red,
                 tramo: tramoDe(x.followers), seg:x.followers}))},
    emv_seg:  {lbl:'EMV por seguidor, por pieza', fmt:v => '$'+fmtNum(v), un:'por seguidor',
               f: () => (M.universo||[]).map(x => ({v: x.emv_clp/x.followers, red:x.red,
                 tramo: tramoDe(x.followers), seg:x.followers}))},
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
    <input id="eSeg" type="number" min="0" step="1000" value="50000"></div>
  <div class="campo" data-para="precio"><label for="ePz">Piezas que publicaría</label>
    <input id="ePz" type="number" min="1" max="20" value="1"></div>
  <div class="campo" data-para="precio"><label for="eCosto">Lo que pide cobrar (CLP)</label>
    <input id="eCosto" type="number" min="0" step="10000" value="300000"></div>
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
  document.querySelectorAll('#ePreg .preg').forEach(b =>
    b.classList.toggle('on', b.dataset.modo === EST_MODO));
};

/* ================= GRÁFICO: eje FIJO, la montaña se mueve ================= */
// El eje se calcula sobre TODO el universo de la variable y no cambia al filtrar.
// Así, al pasar de Nano a Micro, la curva se desplaza y la diferencia se ve.
const ticksLog = (x0, x1, fmt) => {
  const base = [1e-4,2e-4,5e-4,1e-3,2e-3,5e-3,1e-2,2e-2,5e-2,.1,.25,.5,1,2,5,10,25,50,100,
                250,500,1e3,2500,5e3,1e4,25e3,5e4,1e5,25e4,5e5,1e6,25e5,5e6,1e7];
  const t = base.filter(v => Math.log(v) >= x0 && Math.log(v) <= x1);
  return t.length > 9 ? t.filter((_,i) => i % 2 === 0) : t;
};
export let GRAF_N = 0;
const GRAF_PREV = {};   // guarda la curva anterior de cada gráfico para el fantasma
export const grafico = ({series, x0, x1, fmt, marcas = [], alto = 300, histo = null, un = ''}) => {
  const W = 720, H = alto, ML = 48, MR = 30, MT = 58, MB = (histo ? 84 : 46);
  const id = 'g' + (++GRAF_N);
  const px = t => ML + (t - x0)/(x1 - x0)*(W - ML - MR);
  const py = v => MT + (1 - v)*(H - MT - MB);
  const pdf = (S, t) => Math.exp(-0.5*((t - S.mu)/S.sg)**2);
  let out = '';
  const S0 = series.find(S => !S.corto);
  // Tres capas separadas y nada encima de nada: rejilla al fondo, barras (el dato real) al
  // medio, y la curva del modelo como una línea arriba. Los conteos se leen en el eje
  // izquierdo, no escritos sobre cada barra: eso era lo que se sobreponía.
  let escY = c => c, pico = 1, bins = null;
  if (histo && histo.length) {
    const NB = 17, bw = (x1-x0)/NB, cu = Array(NB).fill(0);
    histo.forEach(v => { const i = Math.floor((Math.log(v)-x0)/bw);
      if (i >= 0 && i < NB) cu[i]++; });
    const mxc = Math.max(...cu, 1);
    // cuántas cuentas caerían en el tramo del centro si el modelo fuera exacto: n·bw·φ(0)/σ
    const espPico = S0 ? histo.length*bw/(S0.sg*Math.sqrt(2*Math.PI)) : 0;
    // el eje vertical llega a un número redondo, para que sus marcas sean leíbles
    const crudo = Math.max(mxc, espPico);
    const paso = crudo <= 10 ? 2 : crudo <= 25 ? 5 : crudo <= 60 ? 10 : 20;
    const tope = Math.ceil(crudo/paso)*paso;
    escY = c => c/tope; pico = espPico/tope || 1;
    bins = {bw, NB, cu};
    // rejilla horizontal + marcas del eje de cuentas
    for (let v = 0; v <= tope; v += paso) {
      const Y = py(escY(v));
      out += `<line x1="${ML}" y1="${Y}" x2="${W-MR}" y2="${Y}" stroke="var(--line)"
          stroke-width="${v ? 1 : 1.2}"/>
        <text x="${ML-8}" y="${Y+4}" text-anchor="end" font-family="Barlow Condensed"
          font-size="11" fill="var(--ink3)">${v}</text>`;
    }
    // barras: separadas de verdad, sin números encima
    const ancho = (W-ML-MR)/NB;
    const bwpx = Math.max(2, ancho - 4);
    out += cu.map((c,i) => c ? `<rect class="gbarra" x="${px(x0+i*bw)+2}" y="${py(escY(c))}"
      width="${bwpx}" height="${Math.max(1.5, py(0)-py(escY(c)))}"
      style="animation-delay:${i*13}ms" fill="var(--vr)" opacity=".9" rx="1.5"/>` : '').join('');
  }
  // La banda amarilla del modelo se fue: competía con las barras y todo se veía como una
  // sola masa. Cuando no hay histograma (varias series) sí se pinta, porque ahí no molesta.
  if (S0 && series.length === 1 && !histo) {
    const area = (a,b,op) => { let d = `M ${px(a)} ${py(0)}`;
      for (let i=0;i<=70;i++){ const t=a+(b-a)*i/70; d += ` L ${px(t)} ${py(pico*pdf(S0,t))}`; }
      return `<path class="gbanda" d="${d} L ${px(b)} ${py(0)} Z" fill="var(--vr)" opacity="${op}"/>`; };
    out += area(S0.mu-3*S0.sg, S0.mu+3*S0.sg, .09)
         + area(S0.mu-2*S0.sg, S0.mu+2*S0.sg, .17)
         + area(S0.mu-S0.sg,   S0.mu+S0.sg,   .38);
  }
  // leyenda en una sola línea arriba: qué es cada capa y dónde está el centro
  if (histo && histo.length) out += `<g class="getiq">
    <rect x="${ML}" y="${MT-44}" width="12" height="10" rx="2" fill="var(--vr)" opacity=".9"/>
    <text x="${ML+18}" y="${MT-35}" font-family="Barlow Condensed" font-size="11.5"
      fill="var(--ink3)">barras: ${histo.length} datos, contados en el eje izquierdo</text>
    <line x1="${ML+250}" y1="${MT-39}" x2="${ML+270}" y2="${MT-39}" stroke="var(--ink)" stroke-width="2.4"/>
    <text x="${ML+276}" y="${MT-35}" font-family="Barlow Condensed" font-size="11.5"
      fill="var(--ink3)">línea: el modelo</text>
    ${S0 ? `<line x1="${ML+372}" y1="${MT-39}" x2="${ML+390}" y2="${MT-39}" stroke="var(--ink)"
        stroke-width="1.4" stroke-dasharray="3 3"/>
      <text x="${ML+396}" y="${MT-35}" font-family="Barlow Condensed" font-size="11.5"
        fill="var(--ink3)">centro: ${esc(fmt(S0.gm))}</text>` : ''}</g>`;
  // fantasma de la curva anterior: así se VE que la montaña se movió al cambiar el filtro
  const claveG = (histo ? 'h' : 'm') + series.length;
  const prev = GRAF_PREV[claveG];
  if (prev && prev.x0 === x0) prev.paths.forEach(d =>
    out += `<path class="gfantasma" d="${d}" fill="none" stroke="var(--ink3)"
      stroke-width="1.6" stroke-dasharray="5 4"/>`);
  const pathsAhora = [];
  // curvas
  series.filter(S => !S.corto).forEach((S,si) => {
    let d = '';
    for (let i=0;i<=220;i++){ const t = x0 + (x1-x0)*i/220;
      d += (i?' L ':'M ') + px(t) + ' ' + py(pico*pdf(S,t)); }
    pathsAhora.push(d);
    out += `<path class="gcurva" pathLength="1" d="${d}" fill="none"
      stroke="${S.color || 'var(--ink)'}" style="animation-delay:${si*110}ms"
      stroke-width="${series.length===1?2.4:2.1}" stroke-linejoin="round"/>`;
    // Con histograma el centro ya se nombra en la leyenda; la etiqueta flotante solo se pinta
    // cuando hay varias series, que es el único caso donde hace falta distinguirlas.
    if (series.length > 1) out += `<text class="getiq" x="${px(S.mu)}" y="${py(pico)-9}"
      text-anchor="middle" font-family="Barlow Condensed" font-size="12" font-weight="700"
      fill="${S.color || 'var(--ink)'}">${esc(S.lbl)}</text>`;
    out += `<line class="gbanda" x1="${px(S.mu)}" y1="${py(0)}" x2="${px(S.mu)}" y2="${py(pico)}"
      stroke="${S.color || 'var(--ink)'}" stroke-width="1" stroke-dasharray="3 3" opacity=".5"/>`;
  });
  GRAF_PREV[claveG] = {x0, paths: pathsAhora};
  // eje
  out += `<line x1="${ML}" y1="${py(0)}" x2="${W-MR}" y2="${py(0)}"
    stroke="var(--line2)" stroke-width="1.2"/>`;
  ticksLog(x0,x1,fmt).forEach(v => { const X = px(Math.log(v));
    out += `<line x1="${X}" y1="${py(0)}" x2="${X}" y2="${py(0)+5}" stroke="var(--line2)"/>
      <text x="${X}" y="${py(0)+19}" text-anchor="middle" font-family="Barlow Condensed"
        font-size="11.5" fill="var(--ink3)">${esc(fmt(v))}</text>`; });

  // los corchetes de la regla 68-95-99,7, como en el manual
  if (S0 && series.length === 1 && histo) {
    const y0 = py(0) + 30;
    [[1,'68 de cada 100'],[2,'95 de cada 100']].forEach(([k,lbl],j) => {
      const a = px(S0.mu - k*S0.sg), b = px(S0.mu + k*S0.sg), Y = y0 + j*22;
      out += `<g class="getiq" style="animation-delay:${300+j*90}ms">
        <line x1="${a}" y1="${Y}" x2="${b}" y2="${Y}" stroke="var(--line2)" stroke-width="1.2"/>
        <line x1="${a}" y1="${Y-5}" x2="${a}" y2="${Y+5}" stroke="var(--line2)" stroke-width="1.2"/>
        <line x1="${b}" y1="${Y-5}" x2="${b}" y2="${Y+5}" stroke="var(--line2)" stroke-width="1.2"/>
        <rect x="${(a+b)/2-58}" y="${Y-9}" width="116" height="18" rx="4" fill="var(--surface)"/>
        <text x="${(a+b)/2}" y="${Y+4.5}" text-anchor="middle" font-family="Barlow Condensed"
          font-size="12.5" font-weight="600" fill="var(--ink2)">${lbl}</text></g>`;
    });
  }
  // marcas
  marcas.forEach((m,i) => { const t = Math.log(m.v);
    if (!isFinite(t) || t < x0 || t > x1) return;
    const X = px(t), dy = 24 + i*17;
    out += `<g class="gmarca"><line x1="${X}" y1="${MT+dy-12}" x2="${X}" y2="${py(0)}" stroke="${m.color}"
        stroke-width="2" stroke-dasharray="4 3"/>
      <circle cx="${X}" cy="${MT+dy-12}" r="3.5" fill="${m.color}"/>
      <text x="${X + (X > W*0.5 ? -9 : 9)}" y="${MT+dy-8}"
        text-anchor="${X > W*0.5 ? 'end':'start'}" font-family="Barlow Condensed"
        font-size="12" font-weight="700" fill="${m.color}">${esc(m.lbl)} ${esc(fmt(m.v))}</text></g>`; });
  // capa de hover
  out += `<line id="${id}l" x1="0" y1="${MT}" x2="0" y2="${py(0)}" stroke="var(--ink)"
      stroke-width="1" opacity="0" pointer-events="none"/>
    <rect id="${id}h" x="${ML}" y="${MT-16}" width="${W-ML-MR}" height="${py(0)-MT+16}"
      fill="transparent"/>`;
  const meta = {id, x0, x1, ML, MR, W, bins,
    series: series.filter(S=>!S.corto).map(S=>({lbl:S.lbl, mu:S.mu, sg:S.sg, n:S.n, gm:S.gm})),
    un};
  return `<div class="graf"><svg viewBox="0 0 ${W} ${H}" role="img"
    data-graf='${esc(JSON.stringify(meta))}' aria-label="Distribución">${out}</svg></div>`;
};

/* ---------- gráfico de rangos: una fila por categoría, mismo eje ---------- */
// Otro formato a propósito: cinco campanas encimadas son ilegibles. Acá cada categoría es una
// barra con su banda del 68%, su centro y sus datos reales, todas sobre el mismo eje.
export const rangoPlot = ({filas, x0, x1, fmt, un = ''}) => {
  const ML = 92, MR = 58, MT = 26, FH = 38, W = 720;
  const H = MT + filas.length*FH + 42;
  const px = t => ML + (t - x0)/(x1 - x0)*(W - ML - MR);
  const id = 'r' + (++GRAF_N);
  let out = '';
  // rejilla
  ticksLog(x0,x1,fmt).forEach(v => { const X = px(Math.log(v));
    out += `<line x1="${X}" y1="${MT-8}" x2="${X}" y2="${MT+filas.length*FH}"
      stroke="var(--line)" stroke-width="1"/>
      <text x="${X}" y="${MT+filas.length*FH+18}" text-anchor="middle"
        font-family="Barlow Condensed" font-size="11.5" fill="var(--ink3)">${esc(fmt(v))}</text>`; });
  filas.forEach((f, i) => {
    const y = MT + i*FH + FH/2;
    out += `<text x="${ML-12}" y="${y+4}" text-anchor="end" font-family="Barlow Condensed"
      font-size="13" font-weight="600" fill="var(--ink${f.st.corto?'3':'2'})">${esc(f.lbl)}</text>`;
    if (f.st.corto) {
      out += `<text x="${ML+8}" y="${y+4}" font-family="Archivo" font-size="11.5"
        fill="var(--ink3)">sin piezas medidas (n=${f.st.n})</text>`;
      return;
    }
    const S = f.st;
    const xmin = px(Math.log(S.datos[0])), xmax = px(Math.log(S.datos[S.datos.length-1]));
    const xa = px(S.mu - S.sg), xb = px(S.mu + S.sg), xc = px(S.mu);
    // bigote mínimo–máximo
    out += `<g class="gbanda" style="animation-delay:${i*80}ms">
      <line x1="${xmin}" y1="${y}" x2="${xmax}" y2="${y}" stroke="var(--line2)" stroke-width="1.4"/>
      <line x1="${xmin}" y1="${y-5}" x2="${xmin}" y2="${y+5}" stroke="var(--line2)" stroke-width="1.4"/>
      <line x1="${xmax}" y1="${y-5}" x2="${xmax}" y2="${y+5}" stroke="var(--line2)" stroke-width="1.4"/>
      <rect x="${xa}" y="${y-9}" width="${Math.max(2,xb-xa)}" height="18" rx="4"
        fill="${f.color}" opacity=".72"/>
      <line x1="${xc}" y1="${y-13}" x2="${xc}" y2="${y+13}" stroke="var(--ink)" stroke-width="2.4"/>
      ${S.datos.map(v => `<circle cx="${px(Math.log(v))}" cy="${y}" r="2.1"
        fill="var(--ink)" opacity=".34"/>`).join('')}
      <text x="${W-MR+8}" y="${y+4}" font-family="IBM Plex Mono" font-size="11"
        fill="var(--ink3)">n=${S.n}</text>
      <text x="${xc}" y="${y-17}" text-anchor="middle" font-family="Barlow Condensed"
        font-size="11.5" font-weight="700" fill="var(--ink)">${esc(fmt(S.gm))}</text>
    </g>`;
    out += `<rect class="rfila" x="${ML}" y="${MT+i*FH}" width="${W-ML-MR}" height="${FH}"
      fill="transparent" data-fila="${esc(JSON.stringify({lbl:f.lbl, gm:S.gm, gsd:S.gsd, n:S.n,
        lo:S.gm/S.gsd, hi:S.gm*S.gsd, min:S.datos[0], max:S.datos[S.datos.length-1]}))}"/>`;
  });
  return `<div class="graf"><svg viewBox="0 0 ${W} ${H}" role="img"
    data-rango="1" data-un="${esc(un)}" aria-label="Rangos por categoría">${out}</svg>
    <div class="leyenda" style="margin-top:2px">
      <span><i style="background:var(--q3);height:9px;border-radius:3px"></i>banda del 68%</span>
      <span><i style="background:var(--ink);width:3px;height:12px"></i>centro</span>
      <span><i style="background:var(--line2)"></i>mínimo y máximo reales</span>
      <span><i style="background:var(--ink);width:5px;height:5px;border-radius:50%;opacity:.34"></i>cada dato</span>
    </div></div>`;
};

/* ---------- dispersión: tamaño contra engagement, con la línea de tendencia ---------- */
// Aquí el dato útil no es la distribución sino la RELACIÓN: cuánto engagement cabe esperar
// según el tamaño, y quién se sale de esa expectativa para arriba o para abajo.
export const dispersion = ({pts, fit, fmtX, fmtY, ticksX, ticksY}) => {
  const W = 720, H = 380, ML = 54, MR = 22, MT = 24, MB = 46;
  const xs = pts.map(p=>p.lx), ys = pts.map(p=>p.ly);
  const x0 = Math.min(...xs)-.25, x1 = Math.max(...xs)+.25;
  const y0 = Math.min(...ys)-.25, y1 = Math.max(...ys)+.25;
  const px = t => ML + (t-x0)/(x1-x0)*(W-ML-MR);
  const py = t => MT + (1-(t-y0)/(y1-y0))*(H-MT-MB);
  let out = '';
  ticksX.filter(v=>Math.log(v)>=x0&&Math.log(v)<=x1).forEach(v => { const X = px(Math.log(v));
    out += `<line x1="${X}" y1="${MT}" x2="${X}" y2="${py(y0)}" stroke="var(--line)"/>
      <text x="${X}" y="${py(y0)+18}" text-anchor="middle" font-family="Barlow Condensed"
        font-size="11.5" fill="var(--ink3)">${esc(fmtX(v))}</text>`; });
  ticksY.filter(v=>Math.log(v)>=y0&&Math.log(v)<=y1).forEach(v => { const Y = py(Math.log(v));
    out += `<line x1="${ML}" y1="${Y}" x2="${W-MR}" y2="${Y}" stroke="var(--line)"/>
      <text x="${ML-8}" y="${Y+4}" text-anchor="end" font-family="Barlow Condensed"
        font-size="11.5" fill="var(--ink3)">${esc(fmtY(v))}</text>`; });
  // banda de ±1 desviación de los residuos y la línea de tendencia
  const yy = t => fit.a + fit.b*t;
  const band = (k,op) => `<path class="gbanda" d="M ${px(x0)} ${py(yy(x0)+k*fit.sr)}
    L ${px(x1)} ${py(yy(x1)+k*fit.sr)} L ${px(x1)} ${py(yy(x1)-k*fit.sr)}
    L ${px(x0)} ${py(yy(x0)-k*fit.sr)} Z" fill="var(--vr)" opacity="${op}"/>`;
  out += band(1,.13);
  out += `<line class="gcurva" pathLength="1" x1="${px(x0)}" y1="${py(yy(x0))}"
    x2="${px(x1)}" y2="${py(yy(x1))}" stroke="var(--ink)" stroke-width="2.2"/>`;
  pts.forEach((p,i) => {
    out += `<circle class="dpto" cx="${px(p.lx)}" cy="${py(p.ly)}" r="${p.destaca?5.4:4}"
      fill="${p.color}" stroke="${p.destaca?'var(--ink)':'none'}" stroke-width="1.6"
      opacity=".9" data-pto='${esc(JSON.stringify({lbl:p.lbl, red:p.red, tramo:p.tramo,
        seg:p.seg, er:p.er, esp:p.esp, ratio:p.ratio, id:p.id}))}'
      style="animation:aparecer .4s ${i*7}ms both"/>`;
  });
  out += `<text x="${W-MR}" y="${MT+14}" text-anchor="end" font-family="Barlow Condensed"
      font-size="12" font-weight="600" fill="var(--ink2)">línea = engagement esperado para ese tamaño</text>
    <text x="${ML}" y="${H-6}" font-family="Barlow Condensed" font-size="11"
      fill="var(--ink3)">seguidores de la cuenta →</text>`;
  return `<div class="graf"><svg viewBox="0 0 ${W} ${H}" role="img" data-disp="1"
    aria-label="Tamaño contra engagement">${out}</svg></div>`;
};

/* ---------- hover: un tooltip para todos los gráficos ---------- */
const tip = () => $('tip');
const tipMostrar = (x, y, html) => {
  const T = tip(); T.innerHTML = html; T.classList.add('on'); T.setAttribute('aria-hidden','false');
  const r = T.getBoundingClientRect();
  T.style.left = Math.min(window.innerWidth - r.width - 12, Math.max(8, x + 14)) + 'px';
  T.style.top  = Math.max(8, y - r.height - 12) + 'px';
};
const tipOcultar = () => { tip().classList.remove('on'); tip().setAttribute('aria-hidden','true'); };
export const engancharGraficos = cont => {
  // puntos de la dispersión
  cont.querySelectorAll('svg[data-disp] .dpto').forEach(c => {
    const D = JSON.parse(c.dataset.pto);
    c.style.cursor = 'pointer';
    c.addEventListener('mousemove', ev => { c.setAttribute('r','6.4');
      tipMostrar(ev.clientX, ev.clientY,
        `<b>${esc(D.lbl)}</b><span class="l">${esc(RED[D.red]||D.red)} · ${esc(TRAMO_LBL[D.tramo]||'')}</span>
         <div>${nf(D.seg)} seguidores · engagement <b style="display:inline;font-size:12.5px">${pf(D.er)}</b></div>
         <div>Esperado para su tamaño: ${pf(D.esp)}</div>
         <div class="l">${D.ratio >= 1
            ? `rinde ×${D.ratio.toLocaleString('es-CL',{maximumFractionDigits:1})} más de lo esperado`
            : `rinde ×${D.ratio.toLocaleString('es-CL',{maximumFractionDigits:2})} de lo esperado`}
            · clic para ver su plantilla</div>`); });
    c.addEventListener('mouseleave', () => { c.setAttribute('r', D.destaca?'5.4':'4'); tipOcultar(); });
    c.addEventListener('click', () => { tipOcultar(); abrir(D.id); });
  });
  // rangos
  cont.querySelectorAll('svg[data-rango] .rfila').forEach(r => {
    const D = JSON.parse(r.dataset.fila);
    const F = window.__rangoFmt || (v => v);
    const un = r.closest('svg').dataset.un || '';
    r.addEventListener('mousemove', ev => tipMostrar(ev.clientX, ev.clientY,
      `<b>${esc(D.lbl)}</b><span class="l">${esc(un)}</span>
       <div>Centro <b style="display:inline;font-size:12.5px">${esc(F(D.gm))}</b></div>
       <div>68% entre ${esc(F(D.lo))} y ${esc(F(D.hi))}</div>
       <div>Rango real ${esc(F(D.min))} – ${esc(F(D.max))}</div>
       <div class="l">factor ×${D.gsd.toLocaleString('es-CL',{maximumFractionDigits:2})} · n=${D.n}</div>`));
    r.addEventListener('mouseleave', tipOcultar);
    r.style.cursor = 'pointer';
  });
  cont.querySelectorAll('svg[data-graf]').forEach(svg => {
    const G = JSON.parse(svg.dataset.graf);
    const linea = svg.querySelector('#'+G.id+'l');
    const fmt = svg.dataset.fmt;
    svg.addEventListener('mousemove', ev => {
      const b = svg.getBoundingClientRect();
      const vx = (ev.clientX - b.left)/b.width*G.W;
      if (vx < G.ML || vx > G.W - G.MR) { tipOcultar(); if (linea) linea.setAttribute('opacity','0'); return; }
      const t = G.x0 + (vx - G.ML)/(G.W - G.ML - G.MR)*(G.x1 - G.x0);
      const val = Math.exp(t);
      if (linea) { linea.setAttribute('x1', vx); linea.setAttribute('x2', vx);
                   linea.setAttribute('opacity','.45'); }
      const F = window.__grafFmt && window.__grafFmt[G.id] ? window.__grafFmt[G.id] : (v=>v);
      const filas = G.series.map(S => {
        const pc = Phi((t - S.mu)/S.sg);
        return `<div>${esc(S.lbl)}: <b style="display:inline;font-size:12.5px">${Math.round(pc*100)}%</b>
          <span class="l">rinde menos que esto · n=${S.n}</span></div>`;
      }).join('');
      let real = '';
      if (G.bins) {
        const bi = Math.floor((t - G.x0)/G.bins.bw);
        const c = (bi >= 0 && bi < G.bins.NB) ? G.bins.cu[bi] : 0;
        const a = Math.exp(G.x0 + bi*G.bins.bw), b = Math.exp(G.x0 + (bi+1)*G.bins.bw);
        real = `<div class="l">dato real: <b style="display:inline;font-size:12.5px">${c}</b>
          ${c === 1 ? 'caso' : 'casos'} entre ${esc(F(a))} y ${esc(F(b))}</div>`;
      }
      tipMostrar(ev.clientX, ev.clientY,
        `<b>${esc(F(val))}</b><span class="l">${esc(G.un)}</span>${filas}${real}`);
    });
    svg.addEventListener('mouseleave', () => { tipOcultar();
      if (linea) linea.setAttribute('opacity','0'); });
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
      <div class="paso2"><span class="n">2</span><p>Las escribe el equipo. Se elige el tipo
        —<b>funa</b>, <b>la está rompiendo</b>, <b>ojo con esto</b> o <b>dato</b>— y se puede
        enlazar al creador para saltar a su plantilla.</p></div>
      <div class="paso2"><span class="n">3</span><p>Las primeras tres salen solas de la base: un
        engagement fuera de rango, quién más EMV generó y cuánta gente activada no tiene ficha de
        envío. Esas no se pueden borrar porque se recalculan.</p></div>
      <div class="paso2"><span class="n">4</span><p>Por ahora quedan guardadas en este navegador.
        Cuando haya backend, las ve todo el equipo.</p></div>`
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
    de: 'Sin login, se mide por navegador',
    body: `
      <div class="paso2"><span class="n">1</span><p>Cada vez que se abre la plataforma se suma una
        <b>sesión</b>. El tiempo se cuenta en bloques de 30 segundos mientras la pestaña está
        abierta.</p></div>
      <div class="paso2"><span class="n">2</span><p>Se registran las <b>vistas</b> que se abren, las
        <b>plantillas</b> consultadas, las <b>búsquedas</b>, los <b>duelos</b> comparados y los
        creadores <b>agregados a mano</b>.</p></div>
      <div class="paso2"><span class="n">3</span><p>Todo queda en <b>este</b> navegador: no viaja a
        ningún servidor y no distingue personas. Cuando haya login, este mismo registro pasa a ser
        por usuario y esta pantalla se vuelve la medición real del equipo.</p></div>`
  })
};
const abrirNfo = tipo => {
  if (!NFO[tipo]) return;
  const D = NFO[tipo]();
  if (!D) return;
  $('nfobox').innerHTML = `${cabeceraModal(esc(D.tit), esc(D.de), {idCerrar: 'nfoX', ancho: false})}
    <div class="nfobody">${D.body}</div>`;
  $('nfow').classList.add('on'); sfx('abrir');
  $('nfobox').scrollTop = 0;
  $('nfobox').querySelector('#nfoX').onclick = cerrarNfo;
  const bc = $('nfobox').querySelector('#nfoCopiar');
  if (bc && D.copiar) bc.onclick = () =>
    copiarBtn(bc, () => D.copiar(), {ok: '✓ Copiadas', vuelta: 'Copiar las filas'});
};
const cerrarNfo = () => { $('nfow').classList.remove('on'); sfx('cerrar'); };

/* ================= LA VISTA ================= */
export const pintarEst = () => {
  const fuente = eF(), V = eV(), varId = $('eVar').value;
  const red = $('eRed').value, tramo = aplicaAlModo('eTramo') ? $('eTramo').value : '';
  // Ningún control que el modo no muestra puede pesar en lo que se pinta: igual que el filtro
  // de categoría, cada uno vuelve a su valor neutro cuando no se ve.
  const seg = aplicaAlModo('eSeg') ? (+$('eSeg').value || 0) : 0;
  const pz = aplicaAlModo('ePz') ? Math.max(1, +$('ePz').value || 1) : 1;
  const costo = aplicaAlModo('eCosto') ? (+$('eCosto').value || 0) : 0;
  const conf = aplicaAlModo('eConf') ? (+$('eConf').value || 0.75) : 0.75;
  const fmt = V.fmt;

  const todo = V.f();                                    // universo completo, sin filtrar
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
  window.__grafFmt = window.__grafFmt || {};

  // ---- serie principal
  const marcas = [];
  const Simp = logStats((VARS.piezas.imp_seg.f())
    .filter(x => (!red || x.red === red) && (!tramo || x.tramo === tramo)).map(x => x.v));
  const SimpGlobal = logStats(VARS.piezas.imp_seg.f().map(x => x.v));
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

  // ---- todas las categorías juntas (acá se ve moverse la montaña)
  const porTramo = TRAMO_ORDEN.map(t => {
    const v = filtra(x => x.tramo === t).filter(x => x.tramo === t);
    const st = logStats(todo.filter(x => x.tramo === t && (!red || x.red === red)).map(x => x.v));
    return {t, st};
  });
  const conDatos = porTramo.filter(x => !x.st.corto);
  const dispPts = [];
  P.filter(p => !p.sc).forEach(pp => pp.cuentas.forEach(c => {
    if (!c.seg || !c.er || c.er > CFG.er_tope) return;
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
    const st = logStats(VARS.piezas.imp_seg.f()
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

  // formatos por gráfico, para el tooltip
  const svgs = $('estSalida').querySelectorAll('svg[data-graf]');
  svgs.forEach(sv => { const G = JSON.parse(sv.dataset.graf); window.__grafFmt[G.id] = fmt; });
  window.__rangoFmt = fmt;
  engancharGraficos($('estSalida'));
  $('estSalida').querySelectorAll('[data-tr]').forEach(tr => tr.onclick = () => {
    $('eTramo').value = $('eTramo').value === tr.dataset.tr ? '' : tr.dataset.tr;
    sfx('click'); pintarEst(); });
};
// Cada tecla en los campos de Estadística rearmaba todos los gráficos. Se pinta cuando la
// persona deja de escribir: los 150 ms no se notan y el panel deja de trabarse.
let estPintar;
const pintarEstPronto = () => { clearTimeout(estPintar); estPintar = setTimeout(pintarEst, 150); };

// Los controles y listeners de la vista. main.js lo llama donde estaba este código.
export const montarEstadistica = () => {
  $('eCtrl').innerHTML = CTRL_HTML;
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
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('nfow').classList.contains('on')) cerrarNfo(); });
  document.body.addEventListener('click', e => {
    const n = e.target.closest('[data-nfo]');
    if (n) { e.stopPropagation(); abrirNfo(n.dataset.nfo); }
  });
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
