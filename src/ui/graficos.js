// Los gráficos SVG de Estadística: la montaña log-normal con su histograma, y el tooltip. Acá solo
// hay lo que no depende de la pantalla; pintarEst (vistas/estadistica/pantalla.js) los arma.
import { esc } from './formato.js';
import { $ } from './dom.js';
import { Phi } from '../calculo/estadistica.js';

/* ---------- lo que se repite en los ejes ---------- */
// Una etiqueta de eje: la fuente y el color son siempre los mismos. `extra` son atributos sueltos
// (text-anchor…) y `txt` ya viene escapado.
const etq = (x, y, tam, txt, extra = '') => `<text x="${x}" y="${y}" ${extra}
  font-family="Barlow Condensed" font-size="${tam}" fill="var(--ink3)">${txt}</text>`;
// El eje X en escala logarítmica: la línea de base de `x[0]` a `x[1]` a la altura `y`, y una
// marca con su etiqueta en cada valor redondo (ticksLog) que cae entre x0 y x1.
export const ejeX = ({x0, x1, px, y, x, fmt}) => {
  let out = `<line x1="${x[0]}" y1="${y}" x2="${x[1]}" y2="${y}" stroke="var(--line2)" stroke-width="1.2"/>`;
  ticksLog(x0, x1).forEach(v => { const X = px(Math.log(v));
    out += `<line x1="${X}" y1="${y}" x2="${X}" y2="${y+5}" stroke="var(--line2)"/>
      ${etq(X, y+19, 11.5, esc(fmt(v)), 'text-anchor="middle"')}`; });
  return out;
};

// El eje se calcula sobre TODO el universo de la variable y no cambia al filtrar.
// Así, al pasar de Nano a Micro, la curva se desplaza y la diferencia se ve.
export const ticksLog = (x0, x1) => {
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
        ${etq(ML-8, Y+4, 11, v, 'text-anchor="end"')}`;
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
    ${etq(ML+18, MT-35, 11.5, `barras: ${histo.length} datos, contados en el eje izquierdo`)}
    <line x1="${ML+250}" y1="${MT-39}" x2="${ML+270}" y2="${MT-39}" stroke="var(--ink)" stroke-width="2.4"/>
    ${etq(ML+276, MT-35, 11.5, 'línea: el modelo')}
    ${S0 ? `<line x1="${ML+372}" y1="${MT-39}" x2="${ML+390}" y2="${MT-39}" stroke="var(--ink)"
        stroke-width="1.4" stroke-dasharray="3 3"/>
      ${etq(ML+396, MT-35, 11.5, `centro: ${esc(fmt(S0.gm))}`)}` : ''}</g>`;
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
  out += ejeX({x0, x1, px, y: py(0), x: [ML, W-MR], fmt});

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

/* ---------- hover: un tooltip para todos los gráficos ---------- */
const tip = () => $('tip');
const tipMostrar = (x, y, html) => {
  const T = tip(); T.innerHTML = html; T.classList.add('on'); T.setAttribute('aria-hidden','false');
  const r = T.getBoundingClientRect();
  T.style.left = Math.min(window.innerWidth - r.width - 12, Math.max(8, x + 14)) + 'px';
  T.style.top  = Math.max(8, y - r.height - 12) + 'px';
};
const tipOcultar = () => { tip().classList.remove('on'); tip().setAttribute('aria-hidden','true'); };
// `fmt` da formato a los valores del tooltip (el de la variable que se está mirando).
export const engancharGraficos = (cont, fmt = v => v) => {
  cont.querySelectorAll('svg[data-graf]').forEach(svg => {
    const G = JSON.parse(svg.dataset.graf);
    const linea = svg.querySelector('#'+G.id+'l');
    svg.addEventListener('mousemove', ev => {
      const b = svg.getBoundingClientRect();
      const vx = (ev.clientX - b.left)/b.width*G.W;
      if (vx < G.ML || vx > G.W - G.MR) { tipOcultar(); if (linea) linea.setAttribute('opacity','0'); return; }
      const t = G.x0 + (vx - G.ML)/(G.W - G.ML - G.MR)*(G.x1 - G.x0);
      const val = Math.exp(t);
      if (linea) { linea.setAttribute('x1', vx); linea.setAttribute('x2', vx);
                   linea.setAttribute('opacity','.45'); }
      const F = fmt;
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
