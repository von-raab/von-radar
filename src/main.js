// Radar Von-Raab: todo el JS de la plataforma, en un solo módulo (S13–S15 lo separan).
// Antes vivía dentro de un IIFE en index.html; como módulo ES ya queda aislado de `window`,
// así que el envoltorio (() => { … })(); se fue. Ver "Estructura" en CLAUDE.md.
import datos from './datos/datos.json';
import { KAL } from './ui/kal.js';

// D es el JSON crudo. Va como const propia del módulo, y no como el nombre del import, para
// que el puente de pruebas (al final) la vea con este nombre: el bundler reescribe los imports.
const D = datos;
const M = D.meta, B = M.bench;

/* ================= UNA PERSONA, UNA PLANTILLA =================
   Lefty entrega un MetaId distinto por red, así que alguien con Instagram y TikTok
   llegaba como dos plantillas separadas: media biografía en cada una. Acá se juntan
   por usuario antes de que el resto del código las vea. Los seguidores se suman —la
   misma regla que ya usaba la plantilla— y engagement, likes, comentarios y audiencia
   se ponderan por seguidores. Si una de las dos está medida y la otra es solo ficha,
   manda la medida: la ficha aporta contacto y seguidores, no métricas declaradas. */
const normU0 = s => String(s ?? '').trim().toLowerCase().replace(/^@+/, '').replace(/\/+$/, '');
const EDADES0 = ['13-17','18-24','25-34','35-44','45-64','65+'];
const TRAMO_LBL0 = {Nano:'Nano-influencer', Micro:'Micro-influencer',
                    Macro:'Macro-influencer', Celebrity:'Celebrity'};
const corteTramo = s => s >= 1e6 ? 'Celebrity' : s >= 1e5 ? 'Macro' : s >= 1e4 ? 'Micro' : 'Nano';
// Mismo corte con el nombre que usa el resto del código. Antes vivía más abajo como const y
// manAPersona/aplicarEdit la llamaban al arrancar: ReferenceError y pantalla pegada en la intro.
const tramoDe = f => corteTramo(f || 0);
// Lee un número escrito a la chilena (1.234,5), a la inglesa (1234.5) o con un solo punto de
// miles (150.000). Un punto seguido de exactamente tres dígitos y sin coma es separador de miles.
const numCL = s => {
  s = String(s ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return parseFloat(s);
};

function fundirPersonas(g) {
  // La plantilla base es la medida con más seguidores: su id y su foto mandan.
  const or = [...g].sort((a, b) => ((a.sc ? 1 : 0) - (b.sc ? 1 : 0)) || ((b.seg || 0) - (a.seg || 0)));
  const base = or[0];
  const p = Object.assign({}, base);
  p.fundida = or.length;
  p.ids = or.map(x => x.id);

  const vistas = new Set(); p.cuentas = [];
  or.forEach(x => (x.cuentas || []).forEach(c => {
    const k = c.red + '|' + normU0(c.u);
    if (vistas.has(k)) return; vistas.add(k); p.cuentas.push(c);
  }));
  p.redes = [...new Set(p.cuentas.map(c => c.red))];
  p.seg = p.cuentas.reduce((a, c) => a + (c.seg || 0), 0) || null;
  p.tramo = corteTramo(p.seg || 0);
  p.tramo_lbl = (TRAMO_LBL0[p.tramo] || '').toUpperCase();

  // Si hay medición en alguna red, las métricas salen solo de esas plantillas.
  const med = or.filter(x => !x.sc);
  const fu = med.length ? med : or;
  p.sc = med.length ? 0 : 1;
  p.er_decl = fu.every(x => x.er_decl) ? 1 : 0;

  const pond = campo => { let a = 0, w = 0;
    fu.forEach(x => { const v = x[campo], ww = x.seg || 0;
      if (v == null || !ww) return; a += v * ww; w += ww; });
    return w ? a / w : null; };
  ['er','likes','coms','score','muj'].forEach(c => { const v = pond(c); p[c] = v; });
  // Si alguna de las plantillas traía un engagement sobre el tope de confiabilidad (una pieza
  // viral), la persona fusionada queda marcada "a revisar": el promedio no la vuelve confiable.
  p.er_dudoso = fu.some(x => x.er != null && x.er > 0.25) ? 1 : 0;

  const ed = [0,0,0,0,0,0]; let we = 0;
  fu.forEach(x => { const a = x.edades, ww = x.seg || 0;
    if (!Array.isArray(a) || !ww || a.every(v => v == null)) return;
    we += ww; a.forEach((v, i) => ed[i] += (v || 0) * ww); });
  if (we) { p.edades = ed.map(v => v / we);
    p.edad_top = EDADES0[p.edades.indexOf(Math.max(...p.edades))]; }

  const mezcla = campo => { const m = new Map(); let w = 0;
    fu.forEach(x => { const arr = x[campo], ww = x.seg || 0;
      if (!Array.isArray(arr) || !arr.length || !ww) return; w += ww;
      arr.forEach(t => { if (!t) return; m.set(t[0], (m.get(t[0]) || 0) + (t[1] || 0) * ww); }); });
    return w ? [...m.entries()].map(([k, v]) => [k, v / w]).sort((a, b) => b[1] - a[1]).slice(0, 6) : []; };
  p.paises = mezcla('paises'); p.ciudades = mezcla('ciudades');

  p.posts_tot = or.reduce((a, x) => a + (x.posts_tot || 0), 0) || null;
  p.emv_hist  = or.reduce((a, x) => a + (x.emv_hist || 0), 0) || null;
  ['activado','invitada','tiene_email','ficha_envio','tiene_agente'].forEach(k =>
    p[k] = or.reduce((a, x) => Math.max(a, x[k] || 0), 0));

  const hh = new Map();
  or.forEach(x => (x.hist || []).forEach(h => {
    const e = hh.get(h.c);
    if (!e) { hh.set(h.c, Object.assign({}, h, {redes: [...(h.redes || [])]})); return; }
    e.act = Math.max(e.act || 0, h.act || 0);
    e.pub = (e.pub || 0) + (h.pub || 0);
    e.imp = (e.imp || 0) + (h.imp || 0);
    e.emv = (e.emv || 0) + (h.emv || 0);
    (h.redes || []).forEach(r => { if (!e.redes.includes(r)) e.redes.push(r); });
  }));
  p.hist = [...hh.values()];
  p.n_camp = p.hist.filter(h => h.act).length;

  const mm = new Map();
  or.forEach(x => (x.marcas || []).forEach(b => {
    const e = mm.get(b.marca) || {marca: b.marca, piezas: 0, emv: 0, ultima: null};
    e.piezas += b.piezas || 0; e.emv += b.emv || 0;
    if (!e.ultima || (b.ultima || '') > e.ultima) e.ultima = b.ultima;
    mm.set(b.marca, e); }));
  p.marcas = [...mm.values()].sort((a, b) => (b.emv || 0) - (a.emv || 0));
  p.clientes = [...new Set(or.flatMap(x => x.clientes || []))];
  p.top_posts = or.flatMap(x => x.top_posts || [])
    .sort((a, b) => (b.impresiones || 0) - (a.impresiones || 0)).slice(0, 8);

  p.contacto = Object.assign({}, ...[...or].reverse().map(x => x.contacto || {}));
  ['nom','ini','comuna','fee','labels','d_seg','d_er'].forEach(k => {
    if (p[k] == null) { const h = or.find(x => x[k] != null); if (h) p[k] = h[k]; } });
  return p;
}

const P = (() => {
  const g = new Map(), orden = [];
  D.personas.forEach(p => { const k = normU0(p.u) || ('#' + p.id);
    if (!g.has(k)) { g.set(k, []); orden.push(k); }
    g.get(k).push(p); });
  const out = orden.map(k => { const gr = g.get(k);
    return gr.length === 1 ? gr[0] : fundirPersonas(gr); });
  M.fundidas = out.filter(p => p.fundida).length;
  M.n_personas = out.length;
  M.n_cuentas = out.reduce((a, p) => a + p.cuentas.length, 0);
  M.n_medidos = out.filter(p => !p.sc).length;
  M.n_scouting = out.filter(p => p.sc).length;
  return out;
})();
const RED = {INSTA:'Instagram', TIK_TOK:'TikTok', YOUTUBE:'YouTube', TWEET:'X'};
const EDADES = ['13-17','18-24','25-34','35-44','45-64','65+'];
const TRAMO_ORDEN = ['Nano','Micro','Macro','Celebrity'];
// El vocabulario es el de la agencia: cuatro categorías, los mismos cortes que usa la planilla.
const TRAMO_LBL = {Nano:'Nano-influencer', Micro:'Micro-influencer',
                   Macro:'Macro-influencer', Celebrity:'Celebrity'};
const TIER = {Celebrity:'elite', Macro:'oro', Micro:'plata', Nano:'bronce'};

// Escapa también la comilla simple: hay atributos armados entre comillas simples (data-graf,
// data-pto), y un apóstrofe en el texto los cortaba y dejaba colar otros atributos.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// esc() cuida las comillas de un atributo, no el esquema del link: un href="javascript:…" se
// ejecuta al hacer clic aunque esté bien escapado. Un link que viene de los datos (planillas,
// campos que alguien pegó a mano) solo se pinta si es http, https o mailto; con cualquier otro
// esquema da '#', un destino que no hace nada. Se usa en TODO href armado con datos, por dentro
// de esc(): esc(urlSegura(link)). Si falta, falla el test que revisa esos href en index.html.
const urlSegura = u => {
  const s = String(u ?? '').trim();
  return /^(https?|mailto):/i.test(s) ? s : '#';
};
const sinAc = s => (s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const nf  = n => n == null ? '—' : Math.round(n).toLocaleString('es-CL');
const kf  = n => {           // compacto: 1,6M · 13,2K · 716
  if (n == null) return '—';
  if (n >= 1e6) return (n/1e6).toLocaleString('es-CL',{maximumFractionDigits:1})+'M';
  if (n >= 1e4) return Math.round(n/1e3).toLocaleString('es-CL')+'K';
  if (n >= 1e3) return (n/1e3).toLocaleString('es-CL',{maximumFractionDigits:1})+'K';
  return Math.round(n).toLocaleString('es-CL');
};
const pf  = (n,d=1) => n == null ? '—' : (n*100).toLocaleString('es-CL',
  {minimumFractionDigits:d, maximumFractionDigits:d})+'%';
const p0  = n => n == null ? '—' : Math.round(n*100)+'%';
const clp = n => !n ? '—' : '$'+Math.round(n).toLocaleString('es-CL');
const clpk = n => !n ? '—' : n >= 1e6 ? '$'+(n/1e6).toLocaleString('es-CL',{maximumFractionDigits:1})+'M'
  : n >= 1e3 ? '$'+Math.round(n/1e3).toLocaleString('es-CL')+'K' : '$'+Math.round(n);
const $ = id => document.getElementById(id);
const logo = red => `<svg class="redlogo" aria-hidden="true"><use href="#l-${red}"/></svg>`;
const bandera = iso => !iso || iso.length !== 2 ? '' :
  String.fromCodePoint(...[...iso.toUpperCase()].map(ch => 127397 + ch.charCodeAt(0)));
// Sin datos de audiencia devuelve null (la carta muestra "—"); 0 solo cuando hay países y Chile no está.
const pctPais = (p,iso) => { if (!(p.paises||[]).length) return null;
  const h = p.paises.find(x => x && x[0] === iso); return h ? (h[1]||0) : 0; };

/* ---------- configuración de valores (editable, se guarda en el navegador) ---------- */
const CFG_DEF = {
  emv_imp:        B.emv_imp,
  imp_seg_INSTA:  B.imp_seg_INSTA,
  imp_seg_TIK_TOK:B.imp_seg_TIK_TOK,
  activacion:     B.activacion,
  costo_creador:  0,
  costo_producto: 0,
  er_tope:        0.25,
};
const CFG_META = {
  emv_imp:        ['EMV por impresión', 'CLP', `medido en ${B.campana_base}: constante en las ${B.n_posts} piezas. Es la tarifa estándar de la industria para EMV.`],
  imp_seg_INSTA:  ['Alcance por pieza · Instagram', 'del total de seguidores', `mediana de las piezas de Instagram en ${B.campana_base}`],
  imp_seg_TIK_TOK:['Alcance por pieza · TikTok', 'del total de seguidores', `mediana de las piezas de TikTok en ${B.campana_base}`],
  activacion:     ['Tasa de activación', 'de los invitados publica', 'perfiles que publicaron sobre invitados, en las campañas cargadas'],
  costo_creador:  ['Costo por creador', 'CLP', 'lo que se paga en promedio por creador. En cero si es canje puro.'],
  costo_producto: ['Costo del producto enviado', 'CLP', 'lo que cuesta el producto + envío. Se usa para calcular lo que se pierde con quien no publica.'],
  er_tope:        ['Tope de engagement confiable', 'sobre esto se marca con *', 'el engagement combinado se dispara cuando una pieza se viraliza'],
};
const CFG_PCT = new Set(['imp_seg_INSTA','imp_seg_TIK_TOK','activacion','er_tope']);
const cfgLeer = () => { try { return JSON.parse(localStorage.getItem('radar_cfg') || '{}'); }
                        catch(e) { return {}; } };
const cfgGuardar = () => { try { localStorage.setItem('radar_cfg', JSON.stringify(CFG)); } catch(e){} };
// Rangos plausibles por constante. Fuera de ellos el valor no se guarda, y si ya estaba guardado
// (hubo un parser que convertía 48,4867 en 484.867) vuelve al medido.
const CFG_RANGO = { emv_imp:[0.5, 5000], imp_seg_INSTA:[0.001, 5], imp_seg_TIK_TOK:[0.001, 5],
  activacion:[0.01, 1], costo_creador:[0, 1e8], costo_producto:[0, 1e8], er_tope:[0.01, 5] };
const cfgEnRango = (k, v) => { const r = CFG_RANGO[k]; return isFinite(v) && (!r || (v >= r[0] && v <= r[1])); };
let CFG = Object.assign({}, CFG_DEF, cfgLeer());
{ let saneado = false;
  for (const k of Object.keys(CFG_DEF)) if (!cfgEnRango(k, CFG[k])) { CFG[k] = CFG_DEF[k]; saneado = true; }
  if (saneado) try { localStorage.setItem('radar_cfg', JSON.stringify(CFG)); } catch(e) {} }
const impSeg = red => CFG['imp_seg_'+red] ?? CFG.imp_seg_INSTA ?? 0.25;
// La regla de "engagement confiable", en un solo lugar: la usan recalcER, el alta manual y el editor.
const erOkDe = p => p.er != null && p.er <= CFG.er_tope && !p.er_dudoso;
const recalcER = () => P.forEach(p => { p.erOk = erOkDe(p); });
// Los perfiles de scouting vienen sin los campos vacíos para que el archivo no pese de más:
// acá se rellenan una sola vez, y el resto del código no se entera.
const VACIO = () => ({edades:[null,null,null,null,null,null], paises:[], ciudades:[], marcas:[],
  clientes:[], hist:[], top_posts:[]});
const VACIO_CUENTA = () => ({edades:[null,null,null,null,null,null], paises:[], ciudades:[]});
P.forEach(p => {
  const v = VACIO();
  for (const k in v) if (p[k] === undefined) p[k] = v[k];
  p.cuentas.forEach(c => { const w = VACIO_CUENTA();
    for (const k in w) if (c[k] === undefined) c[k] = w[k]; });
  p.tier = TIER[p.tramo] || 'bronce'; p.chl = pctPais(p,'CL');
});
recalcER();
const erRank = p => (p.erOk && !p.er_decl) ? p.er : -1;

/* ================= TENDENCIAS ================= */
// Cuando la base tenga dos capturas o más, las flechas salen de datos reales
// (campos d_seg / d_er que calcula datos_web.py). Mientras haya una sola captura,
// se muestra una variación de DEMOSTRACIÓN, estable por creador y marcada como tal.
// Apagadas por defecto: una flecha inventada en una carta o un PDF se lee como dato real.
// Se encienden desde el banner del Home, y cada una lleva su etiqueta "demo" al lado.
let DEMO_TR = false;
try { const g = localStorage.getItem('radar_tend');
      if (g !== null) DEMO_TR = g === '1' && !M.historia; } catch(e) {}
const hashN = t => { let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0); };
const demoD = (k, lo, hi) => lo + (hashN(k) % 997)/997 * (hi - lo);
const tend = (p, campo) => {
  const real = campo === 'seg' ? p.d_seg : p.d_er;
  if (real != null) return {v: real, demo: false};
  if (!DEMO_TR) return null;
  return {v: campo === 'seg' ? demoD(p.id+campo, -0.06, 0.22) : demoD(p.id+campo, -0.28, 0.34),
          demo: true};
};
const FL_UP = '<svg viewBox="0 0 10 10" fill="currentColor"><path d="M5 0 10 8H0z"/></svg>';
const FL_DN = '<svg viewBox="0 0 10 10" fill="currentColor"><path d="M5 10 0 2h10z"/></svg>';
const flecha = t => {
  if (!t) return '';
  const k = t.v > 0.005 ? 'up' : t.v < -0.005 ? 'dn' : 'fl';
  const ic = k === 'up' ? FL_UP : k === 'dn' ? FL_DN : '';
  const sg = t.v > 0 ? '+' : '';
  return `<span class="tr ${k}${t.demo ? ' demo' : ''}" title="${t.demo
    ? 'Variación de demostración: la base tiene una sola captura todavía'
    : 'Variación real entre la primera y la última captura'}">${ic}${sg}${pf(t.v,1)}${
    t.demo ? '<i class="trdemo" aria-label="de demostración">demo</i>' : ''}</span>`;
};

/* ================= SONIDO ================= */
// Sintetizado con Web Audio: nada de archivos externos, que la CSP del artifact bloquea.
// Apagado por defecto — una página que suena sin permiso es una página que se cierra.
let SON = false;
try { SON = localStorage.getItem('radar_son') === '1'; } catch(e) {}
let AC = null;
const ac = () => {
  if (!SON) return null;
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    return AC;
  } catch(e) { return null; }
};
// una nota con envolvente, para que no chasquee al empezar ni al cortar
const nota = (f, t0, dur, vol = .06, tipo = 'sine') => {
  const A = ac(); if (!A) return;
  const o = A.createOscillator(), g = A.createGain();
  o.type = tipo; o.frequency.value = f;
  const t = A.currentTime + t0;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(A.destination);
  o.start(t); o.stop(t + dur + 0.02);
};
const SFX = {
  click: () => nota(620, 0, .055, .045, 'triangle'),
  nav:   () => { nota(430, 0, .07, .05, 'sine'); nota(660, .045, .09, .035, 'sine'); },
  abrir: () => { nota(523, 0, .09, .05); nota(784, .06, .13, .04); },
  cerrar:() => { nota(660, 0, .07, .035); nota(440, .05, .1, .03); },
  mas:   () => { nota(880, 0, .06, .05, 'triangle'); nota(1175, .05, .08, .035, 'triangle'); },
  menos: () => { nota(520, 0, .07, .04, 'triangle'); nota(340, .05, .09, .03, 'triangle'); },
  tick:  () => nota(1500, 0, .03, .022, 'square'),
  listo: () => { [523,659,784,1047].forEach((f,i) => nota(f, i*.075, .22, .05)); },
  nada:  () => { nota(300, 0, .12, .05, 'sawtooth'); },
};
const sfx = k => { if (SON && SFX[k]) SFX[k](); };
const pintarSon = () => {
  $('bSon').setAttribute('aria-pressed', String(SON));
  const e = $('sonVal'); if (e) e.textContent = SON ? 'Encendidos' : 'Apagados';
};
$('bSon').onclick = e => {
  e.stopPropagation();
  SON = !SON;
  try { localStorage.setItem('radar_son', SON ? '1' : '0'); } catch(err) {}
  pintarSon();
  if (SON) { AC = null; sfx('listo'); }
};
pintarSon();

/* ================= LA PLANTILLA ================= */
const carta = p => {
  const s = (b,l) => `<li><b>${b}</b><span>${l}</span></li>`;
  const ci = p.ciudades?.[0];
  return `<div class="carta t-${p.tier}" data-id="${esc(p.id)}" role="button" tabindex="0"
    aria-label="Plantilla de ${esc(p.u)}">
    <div class="cbg"></div>
    <div class="cin">
      <div class="ctop">
        <div class="cizq">
          <div class="credes">${p.cuentas.map(c => c.link
            ? `<a href="${esc(urlSegura(c.link))}" target="_blank" rel="noopener" title="${esc(RED[c.red]||c.red)}"
                 onclick="event.stopPropagation()" aria-label="Abrir ${esc(RED[c.red]||c.red)}">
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
          ${p.foto ? `<img src="${esc(p.foto)}" alt="">`
            : `<span class="ini">${esc(p.ini)}</span><span class="sf">sin foto</span>`}
        </div></div>
      </div>
      <div class="cnom">
        ${p.nom ? `<div class="real">${esc(p.nom)}</div>` : ''}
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
const badges = p => {
  const b = [];
  if (p.activado) b.push(`<span class="bdg g">${p.n_camp > 1 ? p.n_camp+' campañas' : 'ya trabajó'}</span>`);
  else if (p.invitada) b.push('<span class="bdg">invitada</span>');
  if (p.ficha_envio) b.push('<span class="bdg">ficha ✓</span>');
  if (p.sc) b.push('<span class="bdg w">solo ficha</span>');
  const pe = persDe(p.id).slice(0,3);
  return `<div class="cbadges">${b.join('')}${cmpChip(p)}</div>` +
    (pe.length ? `<div class="cpers">${pe.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '');
};

/* ================= BÚSQUEDA ================= */
const ciudadesTop = Object.entries(P.reduce((a,p) => {
  const c = p.ciudades?.[0]?.[0]; if (c) a[c] = (a[c]||0)+1; return a; }, {}))
  .sort((a,b) => b[1]-a[1]).map(x => x[0]);
const comunasTop = Object.entries(P.reduce((a,p) => {
  if (p.comuna) a[p.comuna] = (a[p.comuna]||0)+1; return a; }, {}))
  .sort((a,b) => b[1]-a[1]).map(x => x[0]);
const F = {q:'', red:new Set(), tramo:new Set(), ciudad:new Set(), comuna:new Set(),
           flag:new Set(), orden:'seg', comunaSel:'', nichoSel:''};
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
const sincronizarTags = () => document.querySelectorAll('.tag').forEach(b =>
  b.setAttribute('aria-pressed', String(!!(F[b.dataset.t] && F[b.dataset.t].has(b.dataset.v)))));
document.getElementById('tags').innerHTML = ETQ.map(e => e.sep ? '<span class="tsep"></span>' :
  `<button class="tag" aria-pressed="false" data-t="${e.t}" data-v="${esc(e.v)}">
    ${e.ico ? logo(e.v) : ''}${esc(e.l)}</button>`).join('');
document.querySelectorAll('.tag').forEach(b => b.onclick = () => {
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
// El texto donde busca el buscador se arma UNA vez por persona y queda guardado en p._txt:
// normalizar las 6.504 en cada tecla costaba más que pintar los resultados. Se borra cuando la
// plantilla cambia (el editor) y se vuelve a armar en la búsqueda siguiente.
const txtBusca = p => p._txt != null ? p._txt : (p._txt = sinAc([p.u, p.nom,
  p.cuentas.map(c=>c.u).join(' '),
  (p.ciudades||[]).map(c=>c&&c[0]).join(' '), (p.paises||[]).map(c=>c&&c[0]).join(' '),
  p.labels, p.id, TRAMO_LBL[p.tramo], p.redes.map(r=>RED[r]).join(' '),
  p.comuna, p.contacto?.nicho].join(' ')));
const filtrar = () => {
  // la consulta se normaliza una vez por búsqueda, no una vez por persona
  const pal = F.q ? sinAc(F.q).split(/\s+/) : null;
  return P.filter(p => {
    if (pal) {
      const t = txtBusca(p);
      if (!pal.every(w => t.includes(w))) return false;
    }
    if (F.red.size    && !p.redes.some(r => F.red.has(r))) return false;
    if (F.tramo.size  && !F.tramo.has(p.tramo)) return false;
    if (F.ciudad.size && !F.ciudad.has(p.ciudades?.[0]?.[0])) return false;
    if (F.comuna.size && !F.comuna.has(p.comuna)) return false;
    if (F.comunaSel && p.comuna !== F.comunaSel) return false;
    if (F.nichoSel && (p.contacto?.nicho || '') !== F.nichoSel) return false;
    if (F.flag.has('act')   && !p.activado) return false;
    if (F.flag.has('nuevo') && p.activado) return false;
    if (F.flag.has('ficha') && !p.ficha_envio) return false;
    if (F.flag.has('medido') && p.sc) return false;
    if (F.flag.has('solof')  && !p.sc) return false;
    return true;
  });
};
const ORD = {seg:p=>-(p.seg??-1), er:p=>-erRank(p), emv:p=>-(p.emv_hist??-1), muj:p=>-(p.muj??-1)};
const grid = document.getElementById('grid'), lbody = document.getElementById('lbody');
let ULT = [], ULT_N = 1;
// Con miles de plantillas, dibujarlas todas de una vez congela el navegador: se pagina de a 40.
const POR_PAGINA = 40;
let PAG = 1;
const render = () => {
  let r = filtrar();
  const hay = F.q || F.red.size || F.tramo.size || F.ciudad.size || F.flag.size
              || F.comuna.size || F.comunaSel || F.nichoSel;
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
      return `<tr data-id="${esc(p.id)}">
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

/* ================= FICHA ================= */
const CONT_CAMPOS = [
  ['nombre_ficha','Nombre para la ficha', 't'],
  ['rut',         'RUT',                  'rut'],
  ['telefono',    'Teléfono',             'tel'],
  ['email',       'Email',                'mail'],
  ['direccion',   'Dirección',            't'],
  ['depto',       'Depto / casa',         't'],
  ['comuna',      'Comuna',               't'],
  ['ciudad',      'Ciudad',               't'],
  ['region',      'Región',               't'],
  ['cp',          'Código postal',        't'],
  ['pais',        'País',                 't'],
  ['website',     'Sitio o link extra',   'url'],
  ['nicho',       'Nicho declarado',      't'],
  ['tarifa',      'Tarifa base declarada','clp'],
  ['agente',      'Agente',               't'],
  ['agente_email','Email del agente',     'mail'],
  ['agente_tel',  'Teléfono del agente',  'tel'],
  ['origen',      'De qué lista salió',   't'],
  ['nota_equipo', 'Nota del equipo',      't'],
  ['filtrado',    'Filtro de la agencia',  't'],
  ['quiere_regalo','Quiere regalo',        't'],
  ['cumple_requisitos','Cumple requisitos de envío', 't'],
  ['estado',      'Estado de la automatización', 't'],
  ['comentario',  'Comentario del scouting','t'],
];
const CONT_ENVIO = ['nombre_ficha','rut','telefono','direccion','comuna','ciudad'];
const contactoHTML = p => {
  const c = p.contacto || {};
  const hay = CONT_CAMPOS.filter(([k]) => c[k] != null && c[k] !== '');
  const faltan = CONT_ENVIO.filter(k => !c[k]);
  const val = (k, tipo) => {
    const v = c[k];
    if (tipo === 'mail') return `<a href="mailto:${esc(v)}">${esc(v)}</a>`;
    if (tipo === 'tel')  return `<a href="tel:${esc(String(v).replace(/[^0-9+]/g,''))}">${esc(v)}</a>`;
    if (tipo === 'url')  return `<a href="${esc(urlSegura(v))}" target="_blank" rel="noopener">${esc(v)}</a>`;
    if (tipo === 'clp')  return esc(clp(v));
    if (tipo === 'rut')  return `${esc(v)} ${c.rut_ok === false
      ? '<span class="e w" title="El dígito verificador no calza: hay un tipeo en la fuente">dígito verificador inválido</span>'
      : '<span class="e g">RUT válido</span>'}`;
    return esc(v);
  };
  return `
    <div class="cont">
      ${hay.length ? hay.map(([k,lbl,t]) => `<div class="cfil">
        <span class="k">${esc(lbl)}</span>
        <span class="v">${val(k,t)}</span></div>`).join('')
        : `<p class="nota" style="margin:0">De esta persona todavía no hay ningún dato de
           contacto cargado en la base.</p>`}
    </div>
    ${hay.length ? `<div class="fbtns" style="margin:12px 0 0">
      <button class="pbtn sec" data-copcont="${esc(p.id)}">Copiar los datos de contacto</button>
    </div>` : ''}
    <p class="nota" style="margin:12px 0 0">
      ${faltan.length
        ? `<b>Para enviar producto falta:</b> ${faltan.map(k =>
            esc((CONT_CAMPOS.find(x => x[0] === k)||[undefined,k])[1].toLowerCase())).join(', ')}.
           Eso llega con la planilla de scouting (RUT, celular, dirección y comuna), que se carga
           al motor y aparece acá sola.`
        : '<b>✓ La ficha de envío está completa:</b> se puede despachar producto sin pedir nada más.'}
      <br>Todo esto sale de la base (pestaña <b>Influencers</b> del Excel maestro, MetaId
      <b>${esc(p.id)}</b>). Son datos personales: esta página se comparte solo dentro de la agencia.
    </p>`;
};

const ficha = document.getElementById('ficha'), ovl = document.getElementById('ovl');
const metro = (l,v,top) => `<div class="metro"><span class="lab">${esc(l)}</span>
  <span class="via"><i class="${top?'top':''}" style="width:${Math.min(100,(v||0)*100)}%"></i></span>
  <span class="val">${pf(v,1)}</span></div>`;
const abrir = id => {
  const p = PID.get(id); if (!p) return;
  const e = p.edades || [], mx = Math.max(...e.map(v=>v||0), 0);
  const f = p.muj != null ? Math.round(p.muj*100) : null;
  ficha.innerHTML = `
  <button class="fcerrar" id="fc" aria-label="Cerrar">✕</button>
  <div class="fwrap">
    <div><div class="fcarta">${carta(p)}</div></div>
    <div class="fmeta">
      <h2>${esc(p.u || '—')}</h2>
      <div class="sub">${p.nom ? esc(p.nom)+' · ' : ''}${esc(TRAMO_LBL[p.tramo]||'')} ·
        ${nf(p.seg)} seguidores entre ${p.cuentas.length} ${p.cuentas.length === 1 ? 'cuenta':'cuentas'} ·
        MetaId ${esc(p.id)}</div>
      <div class="fbtns">
        ${p.cuentas.filter(c => c.link).map(c => `<a class="pbtn" href="${esc(urlSegura(c.link))}"
          target="_blank" rel="noopener">${logo(c.red)} ${esc(RED[c.red]||c.red)} ↗</a>`).join('')}
        <button class="pbtn sec" id="fedit">✎ Editar plantilla</button>
        <button class="pbtn sec" id="fcmp" data-id="${esc(p.id)}">⇄ Comparar con otro</button>
        <button class="pbtn sec" id="fanal">Analizar audiencia</button>
        <button class="pbtn sec" id="fcopy">Copiar ficha</button>
      </div>
      ${p.sc ? `<p class="aviso" style="margin:0 0 14px">
        <b>Perfil de la planilla de scouting.</b> Tiene ficha y contacto, pero todavía no hay
        medición nuestra para él: no hay engagement medido, ni composición de audiencia, ni
        historial. Los seguidores y el engagement que se ven acá son los <b>declarados</b> en la
        planilla${p.contacto?.origen ? ' ('+esc(p.contacto.origen)+')' : ''}. Por eso no entra en
        la estadística interna, que solo usa datos medidos.</p>` : ''}
      <div class="etq">
        ${p.activado ? `<span class="e g">${p.n_camp > 1 ? p.n_camp+' campañas con nosotros' : 'ya trabajó con nosotros'}</span>`
          : p.invitada ? '<span class="e w">invitada, no publicó</span>'
          : '<span class="e">sin historial</span>'}
        ${p.ficha_envio ? '<span class="e k">ficha de envío lista</span>' : '<span class="e">ficha incompleta</span>'}
        ${p.tiene_email ? '<span class="e">con email</span>' : ''}
        ${p.tiene_agente ? '<span class="e">con agente</span>' : ''}
        ${p.ciudades?.[0]?.[0] ? `<span class="e">${esc(p.ciudades[0][0])}</span>` : ''}
        ${p.edad_top ? `<span class="e">${esc(p.edad_top)}</span>` : ''}
        ${f != null ? `<span class="e">${f}% mujeres</span>` : ''}
        ${p.er != null && !p.erOk ? '<span class="e w">engagement a revisar</span>' : ''}
        ${p.editado?.length ? `<span class="e k" title="${esc(p.editado.filter(x=>x!=='foto').join(', '))}">
          ${p.editado.length} ${p.editado.length === 1 ? 'dato' : 'datos'} del equipo</span>` : ''}
      </div>
      <div class="perswrap">
        <span class="eyebrow">Personalidad</span>
        <p class="nota" style="margin:4px 0 8px">Esto no viene en ningún export: lo pone el equipo,
          que es quien conoce al creador. Marca las que apliquen y quedan en su plantilla.</p>
        ${persChips(p, true)}
      </div>
      <div class="stgrid">
        <div class="st"><b>${nf(p.seg)}</b><span>seguidores ${flecha(tend(p,'seg'))}</span></div>
        <div class="st"><b>${pf(p.er)}${p.er != null && !p.erOk ? '*' : ''}</b><span>engagement ${flecha(tend(p,'er'))}</span></div>
        <div class="st"><b>${nf(p.likes)}</b><span>likes prom.</span></div>
        <div class="st"><b>${nf(p.coms)}</b><span>coment. prom.</span></div>
        <div class="st"><b>${nf(p.posts_tot)}</b><span>publicaciones</span></div>
        <div class="st"><b>${clp(p.emv_hist)}</b><span>EMV con nosotros</span></div>
      </div>

      <div class="stgrid dos">
        <div class="st"><b>${p.comuna ? esc(p.comuna) : '—'}</b><span>vive en</span></div>
        <div class="st"><b>${p.contacto?.nicho ? esc(p.contacto.nicho) : '—'}</b><span>tipo de contenido</span></div>
        <div class="st"><b>${p.contacto?.tarifa ? clpk(p.contacto.tarifa) : '—'}</b><span>tarifa declarada</span></div>
        <div class="st"><b>${p.marcas?.length ? nf(p.marcas.length) : '—'}</b><span>marcas con las que publicó</span></div>
        <div class="st"><b>${(p.ciudades?.[0]?.[0]) ? esc(p.ciudades[0][0]) : '—'}</b><span>audiencia principal</span></div>
        <div class="st"><b>${p.contacto?.origen ? esc(p.contacto.origen) : '—'}</b><span>de dónde salió</span></div>
      </div>
      <details class="sec" open><summary>Sus cuentas</summary><div class="secbody">
        <table class="htab"><thead><tr><th>Red</th><th>Usuario</th><th class="r">Seguidores</th>
          <th class="r">ER</th><th class="r">Likes</th><th></th></tr></thead><tbody>
        ${p.cuentas.map(c => `<tr><td>${logo(c.red)} ${esc(RED[c.red]||c.red)}</td>
          <td>${esc(c.u||'—')}</td><td class="r">${nf(c.seg)}</td><td class="r">${pf(c.er)}</td>
          <td class="r">${nf(c.likes)}</td>
          <td class="r">${c.link ? `<a class="pbtn sec" style="padding:3px 9px;font-size:11.5px"
            href="${esc(urlSegura(c.link))}" target="_blank" rel="noopener">abrir ↗</a>`:''}</td></tr>`).join('')}
        </tbody></table>
      </div></details>

      <details class="sec"><summary>Audiencia</summary><div class="secbody">
        ${p.cuentas.length > 1 ? '<p class="nota" style="margin:0 0 12px">Ponderada por seguidores entre sus '+p.cuentas.length+' cuentas.</p>':''}
        ${f != null ? `<div class="gen">
          <div class="genbar"><i style="width:${f}%;background:var(--negro)"></i>
            <i style="width:${100-f}%;background:var(--vr)"></i></div>
          <div class="genlab"><span>Mujeres ${f}%</span><span>Hombres ${100-f}%</span></div></div>`:''}
        ${e.some(v=>v) ? `<div class="metros">${EDADES.map((n,i) =>
          metro(n, e[i], (e[i]||0) === mx)).join('')}</div>`:''}
        ${(p.paises||[]).length ? `<div style="margin-top:14px" class="metros">
          ${p.paises.map((x,i) => metro(x[0], x[1], i===0)).join('')}</div>`:''}
        ${(p.ciudades||[]).length ? `<div style="margin-top:14px" class="metros">
          ${p.ciudades.map((x,i) => metro(x[0], x[1], i===0)).join('')}</div>`:''}
      </div></details>

      <details class="sec" ${(p.top_posts||[]).length ? 'open' : ''}>
        <summary>Sus publicaciones ${(p.top_posts||[]).length
          ? '<span class="cnt">'+p.top_posts.length+'</span>' : ''}</summary>
        <div class="secbody">
        ${(p.top_posts||[]).length ? (() => {
          const mx = Math.max(...p.top_posts.map(t => t.impresiones || 0), 1);
          return `<div class="posts">${p.top_posts.map(t => `<div class="post">
            <div class="ptop2">
              <span class="pred">${logo(t.network || p.cuentas[0].red)}</span>
              <span class="ptipo">${esc(t.tipo || '—')}</span>
              <span class="pfecha">${esc(t.fecha || '')}</span>
              ${t.likes_ocultos ? '<span class="e w" style="font-size:10px">likes ocultos</span>' : ''}
            </div>
            <div class="pbarra"><i style="width:${(t.impresiones||0)/mx*100}%"></i></div>
            <div class="pnums">
              <div><b>${nf(t.impresiones)}</b><span>impresiones</span></div>
              <div><b>${nf(t.likes)}</b><span>likes</span></div>
              <div><b>${nf(t.comentarios)}</b><span>coment.</span></div>
              <div><b>${pf(t.er)}</b><span>ER</span></div>
              <div><b>${clpk(t.emv_clp)}</b><span>EMV</span></div>
              ${t.shares ? `<div><b>${nf(t.shares)}</b><span>shares</span></div>` : ''}
            </div>
            ${t.caption ? `<p class="pcap">${esc(String(t.caption).slice(0,160))}${
              String(t.caption).length > 160 ? '…' : ''}</p>` : ''}
            ${t.menciones ? `<div class="petq">${String(t.menciones).split(',').slice(0,4)
              .map(m => `<span class="e">@${esc(m.trim())}</span>`).join('')}</div>` : ''}
            ${t.hashtags ? `<div class="petq">${String(t.hashtags).split(',').slice(0,5)
              .map(h => `<span class="e" style="opacity:.8">#${esc(h.trim().replace(/^#/,''))}</span>`).join('')}</div>` : ''}
            ${t.link ? `<a class="pbtn sec plink" href="${esc(urlSegura(t.link))}" target="_blank"
              rel="noopener">Ver la publicación ↗</a>` : ''}
          </div>`).join('')}</div>
          <p class="nota" style="margin:12px 0 0">Ordenadas por EMV. Son las publicaciones que
            estuvieron bajo seguimiento nuestro — las que hizo fuera de nuestras campañas no aparecen
            acá. <b>Las miniaturas no se pueden cargar</b> en esta página por seguridad del
            navegador; el botón abre la publicación original.</p>`;
        })() : `<p class="nota" style="margin:0">Todavía no tenemos ninguna publicación medida de
          ${esc(p.u)}. Aparecen acá en cuanto participe en una activación con tracking.</p>`}
      </div></details>

      <details class="sec"><summary>Historial con nosotros</summary><div class="secbody">
        ${(p.hist||[]).length ? `<table class="htab"><thead><tr><th>Campaña</th><th>Estado</th>
          <th class="r">Piezas</th><th class="r">Impresiones</th><th class="r">EMV</th></tr></thead><tbody>
          ${p.hist.map(h => `<tr><td>${esc(h.c)}${h.tipo === 'pool_scouting' ? ' <span class="e">pool</span>':''}</td>
            <td>${h.act ? '<span class="e g">publicó</span>' : '<span class="e w">no publicó</span>'}</td>
            <td class="r">${nf(h.pub)}</td><td class="r">${nf(h.imp)}</td>
            <td class="r">${clp(h.emv)}</td></tr>`).join('')}</tbody></table>`
          : '<p class="nota" style="margin:0">Todavía no la hemos invitado a ninguna campaña.</p>'}
            </div></details>

      <details class="sec" open><summary>Contacto</summary><div class="secbody">
        ${contactoHTML(p)}
      </div></details>
    </div>
  </div>`;
  ficha.classList.add('on'); ovl.classList.add('on'); ficha.scrollTop = 0; sfx('abrir');
  USO.fichas = (USO.fichas||0) + 1; usoGuardar();
  ficha.querySelector('#fc').onclick = cerrar;
  ficha.querySelector('#fanal').onclick = () => { cerrar(); irA('aud', p); };
  ficha.querySelector('#fedit').onclick = () => { cerrar(); abrirEditor(p.id); };
  ficha.querySelector('#fcmp').onclick = () => {
    cmpToggle(p.id);
    if (CMP.length >= 2) { cerrar(); abrirDuelo(); }
  };
  ficha.querySelector('#fcopy').onclick = async ev => {
    const t = [`${p.u}${p.nom ? ' ('+p.nom+')' : ''}`,
      `${TRAMO_LBL[p.tramo]} · ${nf(p.seg)} seguidores`,
      `Engagement ${pf(p.er)} · ${nf(p.likes)} likes prom · ${nf(p.coms)} comentarios prom`,
      `Audiencia ${p0(p.muj)} mujeres · ${p0(p.chl)} Chile · ${p.edad_top||''}`,
      `Ciudad ${p.ciudades?.[0]?.[0] || '—'}`,
      p.activado ? `Ya trabajó con nosotros (${p.n_camp}) · EMV ${clp(p.emv_hist)}` : 'Sin historial',
      ...p.cuentas.map(c => `${RED[c.red]||c.red}: ${c.link||'—'}`)].join('\n');
    try { await navigator.clipboard.writeText(t); ev.target.textContent = '✓ Copiada';
      setTimeout(() => ev.target.textContent = 'Copiar ficha', 1600);
    } catch(err) { ev.target.textContent = 'No se pudo copiar'; }
  };
};
const cerrar = () => { if (ficha.classList.contains('on')) sfx('cerrar');
  ficha.classList.remove('on'); ovl.classList.remove('on'); };
ovl.onclick = cerrar;
document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrar(); });
document.body.addEventListener('click', e => {
  const lnk = e.target.closest('button.lnk[data-id]');          // "clic en el nombre para ver su plantilla"
  if (lnk) { if (lnk.dataset.id) abrir(lnk.dataset.id); return; }
  if (e.target.closest('a, .addb, input, select, textarea, button')) return;
  const c = e.target.closest('.carta[data-id], tr[data-id], .sugrow[data-id], .hfila[data-id]');
  if (c) abrir(c.dataset.id);
});
document.body.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const c = e.target.closest && e.target.closest('.carta[data-id]');
  if (c) { e.preventDefault(); abrir(c.dataset.id); }
});

/* ================= COMPARAR: EL DUELO ================= */
// La mecánica, en tres pasos: (1) en la búsqueda, cada plantilla trae un chip "⇄ comparar";
// (2) al marcar el primero aparece el dock de abajo con el botón amarillo; (3) con dos o tres
// marcados se abre el duelo, una fila por medida real y un borde amarillo en quien gana.
// El veredicto NO usa un puntaje inventado: cuenta cuántos indicadores POR SEGUIDOR gana cada
// uno. El tamaño se muestra como contexto, porque tener más seguidores no es rendir mejor.
let CMP = [];
const CMP_MAX = 3;
const CMP_COSTO = {};
// ajuste tamaño→engagement de toda la base: se calcula a pedido y depende de CFG.er_tope, así
// que invalidarCachesER lo bota al guardar o restablecer la configuración
let FIT_ER;
const fitER = () => {
  if (FIT_ER !== undefined) return FIT_ER;
  const pts = [];
  P.filter(p => !p.sc).forEach(pp => pp.cuentas.forEach(c => {
    if (c.seg && c.er && c.er <= CFG.er_tope) pts.push({lx: Math.log(c.seg), ly: Math.log(c.er)});
  }));
  FIT_ER = pts.length >= 6 ? ajusteLineal(pts) : null;
  return FIT_ER;
};
const erEsperado = p => { const f = fitER();
  return (f && p.seg) ? Math.exp(f.a + f.b*Math.log(p.seg)) : null; };
// Con varias cuentas, el editor deja el total editado en p.seg y las cuentas con lo que trae
// la base: no hay cómo saber qué red creció. Acá se reparte el total a prorrata de lo que cada
// cuenta trae, para que el alcance use los seguidores que el equipo corrigió. Sin edición de
// seguidores, o con una sola cuenta (que el editor sí escribe), el factor es 1 y nada cambia.
const segFactor = p => {
  if (!p.editado?.includes('seg') || p.cuentas.length < 2) return 1;
  const s = p.cuentas.reduce((a,c) => a + (c.seg||0), 0);
  return (s > 0 && p.seg > 0) ? p.seg/s : 1;
};
// alcance esperado por pieza, con el benchmark de CADA red que la persona tiene
const alcEsp = p => { let s = 0, ok = false;
  const f = segFactor(p);
  p.cuentas.forEach(c => { const b = CFG['imp_seg_'+c.red];
    if (b && c.seg) { s += c.seg*f*b; ok = true; } });
  return ok ? s : null; };

function cmpChip(p) {
  const on = CMP.includes(p.id);
  return `<button class="cmpchip${on ? ' on' : ''}" data-cmp="${esc(p.id)}"
    aria-pressed="${on}" title="${on ? 'Quitar de la comparación' : 'Agregar a la comparación'}"
    >⇄ ${on ? 'elegido' : 'comparar'}</button>`;
}
const cmpPintar = () => {
  document.querySelectorAll('.cmpchip[data-cmp]').forEach(b => {
    const on = CMP.includes(b.dataset.cmp);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.innerHTML = '⇄ ' + (on ? 'elegido' : 'comparar');
  });
  const n = CMP.length;
  $('bCmpN').textContent = n;
  $('bCmp').classList.toggle('listo', n >= 2);
  $('cmpdock').classList.toggle('on', n > 0);
  $('cmpsel').innerHTML = CMP.map(id => { const p = PID.get(id);
    return `<span class="pill"><b>${esc(p ? (p.u || p.id) : id)}</b>
      <button data-cmpq="${esc(id)}" aria-label="Quitar">✕</button></span>`; }).join('');
  $('cmpGo').disabled = n < 2;
  $('cmpHint').innerHTML = n < 2
    ? 'Marca <b>otro</b> creador con su chip ⇄ para verlos frente a frente'
    : `${n} perfiles listos${n < CMP_MAX ? ' · puedes sumar uno más' : ''}`;
  const fb = $('fcmp');
  if (fb) { const on = CMP.includes(fb.dataset.id);
    fb.textContent = on ? '⇄ Quitar de la comparación' : '⇄ Comparar con otro'; }
};
const cmpToggle = id => {
  const i = CMP.indexOf(id);
  if (i >= 0) { CMP.splice(i,1); sfx('menos'); }
  else { if (CMP.length >= CMP_MAX) CMP.shift(); CMP.push(id); sfx('mas'); }
  cmpPintar();
};

// ---- las filas del duelo: cada una es una medida real de la base
const cmpFilas = ps => {
  const costos = ps.map(p => +CMP_COSTO[p.id] || 0);
  const f = fitER();
  const filas = [];
  const F = (lab, nota, val, fmt, dir, grupo) => filas.push({lab, nota, val, fmt, dir, grupo});

  F('Seguidores entre todas sus redes', 'tamaño: contexto, no rendimiento',
    p => p.seg, kf, null, 'ctx');
  F('Engagement rate ponderado', 'likes + comentarios sobre alcance, ponderado por seguidores',
    p => p.erOk === false ? null : p.er, v => pf(v,2), 'alto', 'rend');
  if (f) F('Rinde vs lo esperado para su tamaño',
    `su engagement dividido por el que anticipa la base para ese tamaño (r² ${pf(f.r2,0)})`,
    p => { const e = erEsperado(p);
      return (e && p.er && p.erOk !== false) ? p.er/e : null; },
    v => '×' + v.toLocaleString('es-CL',{maximumFractionDigits:2}), 'alto', 'rend');
  F('Likes por cada 1.000 seguidores', 'promedio por publicación, normalizado por tamaño',
    p => (p.likes && p.seg) ? p.likes/p.seg*1000 : null, v => nf(v), 'alto', 'rend');
  F('Comentarios por cada 1.000 seguidores', 'conversación, que cuesta más que un like',
    p => (p.coms && p.seg) ? p.coms/p.seg*1000 : null,
    v => v.toLocaleString('es-CL',{maximumFractionDigits:1}), 'alto', 'rend');
  F('Alcance esperado por pieza',
    `seguidores de cada red × el alcance medido en ${B.campana_base}`,
    alcEsp, kf, 'alto', 'ctx');
  F('Alcance esperado por cada 1.000 seguidores', 'acá se ve si su mezcla de redes es eficiente',
    p => { const a = alcEsp(p); return (a && p.seg) ? a/p.seg*1000 : null; }, kf, 'alto', 'rend');
  F('EMV esperado por pieza', `alcance esperado × ${clp(CFG.emv_imp)} de EMV por impresión`,
    p => { const a = alcEsp(p); return a ? a*CFG.emv_imp : null; }, clpk, 'alto', 'ctx');
  if (costos.some(c => c > 0)) {
    F('Costo por cada 1.000 impresiones', 'lo que pagarías por mil impresiones esperadas · gana el más barato',
      (p,i) => { const a = alcEsp(p); return (a && costos[i] > 0) ? costos[i]/a*1000 : null; },
      clp, 'bajo', 'rend');
    F('Retorno esperado sobre lo pagado', 'EMV esperado dividido por el costo que escribiste',
      (p,i) => { const a = alcEsp(p); return (a && costos[i] > 0) ? a*CFG.emv_imp/costos[i] : null; },
      v => '×' + v.toLocaleString('es-CL',{maximumFractionDigits:2}), 'alto', 'rend');
  }
  F('Campañas con nosotros', 'historial real de nuestras campañas', p => p.n_camp || null,
    nf, 'alto', 'ctx');
  F('EMV real generado', 'medido, no proyectado', p => p.emv_hist || null, clpk, 'alto', 'ctx');
  F('EMV real por seguidor', 'solo aparece si ya trabajó con nosotros',
    p => (p.emv_hist && p.seg) ? p.emv_hist/p.seg : null, clp, 'alto', 'rend');
  F('Audiencia femenina', 'no hay ganador: depende del brief', p => p.muj, p0, null, 'ctx');
  F('Audiencia en Chile', 'no hay ganador: depende del brief', p => p.chl, p0, null, 'ctx');
  F('Marcas con las que ya publicó', 'sirve para detectar conflicto de categoría',
    p => p.marcas ? p.marcas.length : null, nf, null, 'ctx');

  // ganador por fila + brecha contra el segundo
  const wins = ps.map(() => 0), winsRend = ps.map(() => 0);
  filas.forEach(fi => {
    fi.vs = ps.map((p,i) => { const v = fi.val(p,i);
      return (v == null || !isFinite(v)) ? null : v; });
    const hay = fi.vs.filter(v => v != null);
    fi.gan = -1;
    if (!fi.dir || hay.length < 2) return;
    const best = fi.dir === 'alto' ? Math.max(...hay) : Math.min(...hay);
    if (fi.vs.filter(v => v === best).length > 1) return;      // empate: nadie gana
    fi.gan = fi.vs.indexOf(best);
    const resto = hay.filter(v => v !== best);
    const seg2 = fi.dir === 'alto' ? Math.max(...resto) : Math.min(...resto);
    fi.brecha = (fi.dir === 'alto' ? best/seg2 : seg2/best);
    wins[fi.gan]++; if (fi.grupo === 'rend') winsRend[fi.gan]++;
  });
  return {filas, wins, winsRend, costos};
};

const cmpCuerpo = () => {
  const ps = CMP.map(id => PID.get(id)).filter(Boolean);
  if (ps.length < 2) return '<p class="nota">Marca al menos dos creadores.</p>';
  const {filas, wins, winsRend, costos} = cmpFilas(ps);
  const k = ps.length;
  const maxR = Math.max(...winsRend);
  const empateR = winsRend.filter(v => v === maxR).length > 1;
  const mejor = empateR ? -1 : winsRend.indexOf(maxR);
  const totRend = filas.filter(fi => fi.grupo === 'rend' && fi.gan >= 0).length;
  const segs = ps.map(p => p.seg || 0);
  const mayor = segs.indexOf(Math.max(...segs));
  const alc = ps.map(p => { const a = alcEsp(p); return (a && p.seg) ? a/p.seg*1000 : null; });

  // ---- el veredicto, en palabras
  let ver;
  if (mejor < 0) {
    ver = `<p>Empate en ${maxR} de ${totRend} indicadores de rendimiento. Los dos rinden
      parecido para su tamaño: decide por audiencia, por ciudad o por precio.</p>`;
  } else {
    const g = ps[mejor];
    ver = `<p><b>${esc(g.u)}</b> gana en <b>${winsRend[mejor]} de ${totRend}</b> indicadores de
      rendimiento (los que están normalizados por seguidor), y en ${wins[mejor]} de todos los
      comparados.</p>`;
    const vecesSeg = (segs[mayor] > 0 && segs[mejor] > 0) ? segs[mayor]/segs[mejor] : 1;
    if (mejor !== mayor && vecesSeg < 1.15) {
      ver += `<p>Los dos son casi del mismo tamaño (${kf(segs[mejor])} contra
        ${kf(segs[mayor])} seguidores), así que la diferencia es puro rendimiento.</p>`;
    } else if (mejor !== mayor && segs[mayor] > 0 && segs[mejor] > 0) {
      const extra = (alc[mejor] && alc[mayor]) ? alc[mejor]/alc[mayor] : null;
      ver += `<p><b>Y acá está el punto:</b> ${esc(ps[mayor].u)} tiene
        ×${vecesSeg.toLocaleString('es-CL',{maximumFractionDigits:1})} más seguidores, pero
        ${esc(g.u)} rinde mejor por seguidor${extra ? ` —entrega
        ×${extra.toLocaleString('es-CL',{maximumFractionDigits:2})} más alcance por cada mil
        seguidores—` : ''}. Si el presupuesto es fijo, el tamaño no es lo que decide.</p>`;
    } else if (mejor === mayor) {
      ver += `<p>Además es el más grande de los dos, así que en este caso tamaño y rendimiento
        apuntan al mismo lado: no hay que elegir.</p>`;
    }
  }
  const sinPiezas = ps.filter(p => !p.n_camp).map(p => p.u);
  const dudoso = ps.filter(p => p.er != null && p.erOk === false).map(p => p.u);
  let aviso = [];
  if (sinPiezas.length) aviso.push(`${sinPiezas.map(esc).join(' y ')} todavía no
    ${sinPiezas.length > 1 ? 'tienen' : 'tiene'} piezas medidas con nosotros: su alcance y su EMV
    son proyección con el benchmark de la agencia, no medición`);
  if (dudoso.length) aviso.push(`el engagement de ${dudoso.map(esc).join(' y ')} está sobre el tope
    confiable (${pf(CFG.er_tope,0)}) y queda fuera de la comparación`);
  if (!costos.some(c => c > 0)) aviso.push(`escribe lo que costaría cada uno arriba y aparecen dos
    filas más: costo por mil impresiones y retorno esperado`);
  if (aviso.length) ver += `<p style="font-size:12.5px">Con cuidado: ${aviso.join('; ')}.</p>`;

  const cab = ps.map((p,i) => `<div class="dhcel${i === mejor ? ' mejor' : ''}">
    <h5>${esc(p.u || '—')}</h5>
    <div class="s">${esc(TRAMO_LBL[p.tramo] || '')} · ${kf(p.seg)} seguidores ·
      ${p.cuentas.map(c => esc(RED[c.red] || c.red)).join(' + ')}</div>
    <div class="s" style="margin-top:7px">Costo por pieza (CLP)</div>
    <input type="number" min="0" step="10000" data-cmpc="${esc(p.id)}"
      value="${costos[i] || ''}" placeholder="escribe lo que te cobraría"
      aria-label="Costo por pieza de ${esc(p.u || '')}" style="margin-top:3px">
  </div>`).join('');

  const cuerpo = filas.map(fi => `<div class="dfila">
    <div class="dlab">${esc(fi.lab)}${fi.nota ? `<em>${esc(fi.nota)}</em>` : ''}</div>
    <div class="dcols" style="--k:${k}">
      ${fi.vs.map((v,i) => `<div class="dcel${fi.gan === i ? ' gana' : ''}${v == null ? ' vacio' : ''}"
        style="animation-delay:${i*40}ms">
        <b>${v == null ? '—' : esc(fi.fmt(v))}</b>
        ${fi.gan === i ? `<span class="g">gana${fi.brecha && isFinite(fi.brecha) && fi.brecha > 1.02
            ? ' ×' + fi.brecha.toLocaleString('es-CL',{maximumFractionDigits:fi.brecha < 10 ? 2 : 0}) : ''}</span>`
          : v == null ? '<span style="font-size:11.5px;color:var(--ink3)">sin dato</span>' : ''}
      </div>`).join('')}
    </div></div>`).join('');

  return `<div class="dhead" style="--k:${k}">${cab}</div>
    <div class="veredicto"><h4>${mejor < 0 ? 'Empate técnico' : 'Rinde mejor: ' + esc(ps[mejor].u)}</h4>
      ${ver}</div>
    <div class="duelo">${cuerpo}</div>
    <p class="nota" style="margin:18px 0 0">
      <b>Cómo se decide.</b> No hay puntaje inventado: cada fila es una medida real de la base y
      gana quien tiene el mejor número. El veredicto cuenta solo las filas <b>normalizadas por
      seguidor</b>, porque un creador con diez veces más audiencia gana casi cualquier total
      absoluto sin rendir mejor. El alcance esperado usa el benchmark medido en
      ${esc(B.campana_base)} (${p0(CFG.imp_seg_INSTA)} de los seguidores en Instagram,
      ${p0(CFG.imp_seg_TIK_TOK)} en TikTok) y se puede cambiar en Configuración.</p>`;
};
const cmpRedibujar = () => { const c = $('cmpbody'); if (c) c.innerHTML = cmpCuerpo(); };
const abrirDuelo = () => {
  if (CMP.length < 2) { cmpPintar(); sfx('nada'); return; }
  USO.duelos = (USO.duelos || 0) + 1; usoGuardar();
  $('cmpbox').innerHTML = `
    <div class="nfotop"><div style="flex:1"><h3>El duelo</h3>
      <div class="de">Fila por fila, con los números reales de la base. Gana quien tiene el mejor
        dato; el veredicto se decide con los indicadores por seguidor.</div></div>
      <button class="cerrar" id="cmpX" aria-label="Cerrar">✕</button></div>
    <div class="nfobody" id="cmpbody">${cmpCuerpo()}</div>`;
  $('cmpw').classList.add('on'); sfx('abrir');
  $('cmpX').onclick = cerrarDuelo;
};
const cerrarDuelo = () => { $('cmpw').classList.remove('on'); sfx('cerrar'); };
$('cmpw').addEventListener('click', e => { if (e.target.id === 'cmpw') cerrarDuelo(); });
$('cmpw').addEventListener('change', e => {
  const i = e.target.closest('input[data-cmpc]');
  if (!i) return;
  CMP_COSTO[i.dataset.cmpc] = +i.value || 0;
  cmpRedibujar(); sfx('tick');
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('cmpw').classList.contains('on')) cerrarDuelo();
});
$('bCmp').onclick = () => {
  if (CMP.length >= 2) abrirDuelo();
  else { $('cmpdock').classList.add('on');
    $('cmpHint').innerHTML = CMP.length
      ? 'Marca <b>otro</b> creador con su chip ⇄ y se abre el duelo'
      : 'Marca <b>dos</b> creadores con el chip ⇄ de su plantilla';
    sfx('click'); }
};
$('cmpGo').onclick = abrirDuelo;
$('bAlta').onclick = () => { sfx('abrir'); abrirAlta(); };
$('cmpClr').onclick = () => { CMP = []; cmpPintar(); sfx('menos'); };
document.body.addEventListener('click', async e => {
  const cc = e.target.closest('[data-copcont]');
  if (cc) {
    e.stopPropagation();
    const p = PID.get(cc.dataset.copcont);
    if (p) { const c = p.contacto || {};
      const t = [`${p.u}${p.nom ? ' ('+p.nom+')' : ''}`]
        .concat(CONT_CAMPOS.filter(([k]) => c[k] != null && c[k] !== '')
          .map(([k,lbl]) => `${lbl}: ${k === 'tarifa' ? clp(c[k]) : c[k]}`)).join('\n');
      try { await navigator.clipboard.writeText(t);
        cc.textContent = '✓ Copiado'; setTimeout(() => cc.textContent = 'Copiar los datos de contacto', 1600);
      } catch(err) { cc.textContent = 'No se pudo copiar'; }
      sfx('tick'); }
    return;
  }
  const c = e.target.closest('[data-cmp]');
  if (c) { e.stopPropagation(); cmpToggle(c.dataset.cmp); return; }
  const q = e.target.closest('[data-cmpq]');
  if (q) { e.stopPropagation(); cmpToggle(q.dataset.cmpq);
    if (CMP.length < 2) cerrarDuelo(); else cmpRedibujar(); }
});

/* ================= PERSONALIDAD Y ALTA MANUAL ================= */
// La personalidad no viene en ningún export: la pone el equipo, que es quien conoce al creador.
// Se guarda en este navegador por ahora; cuando haya backend, viaja igual.
const PERS_OPC = ['Carismático','Serio','Gracioso','Elegante','Cercano','Provocador','Educativo',
  'Deportista','Familiar','Aspiracional','Auténtico','Técnico','Sofisticado','Irreverente'];
const persLeer = () => { try { return JSON.parse(localStorage.getItem('radar_pers') || '{}'); }
                         catch(e) { return {}; } };
let PERS = persLeer();
const persGuardar = () => { try { localStorage.setItem('radar_pers', JSON.stringify(PERS)); } catch(e){} };
const persDe = id => PERS[id] || [];
const persToggle = (id, v) => {
  const l = persDe(id);
  PERS[id] = l.includes(v) ? l.filter(x => x !== v) : [...l, v];
  if (!PERS[id].length) delete PERS[id];
  persGuardar();
};
const persChips = (p, editable) => `<div class="perschips">
  ${(editable ? PERS_OPC : persDe(p.id)).map(v => {
    const on = persDe(p.id).includes(v);
    return editable
      ? `<button class="pchip2${on ? ' on' : ''}" data-pers="${esc(p.id)}" data-v="${esc(v)}"
           aria-pressed="${on}">${esc(v)}</button>`
      : `<span class="pchip2 on">${esc(v)}</span>`; }).join('')}
</div>`;

/* ---------------- alta manual ---------------- */
const MAN_CAMPOS = [
  ['u','Usuario', '@usuario', 1], ['nom','Nombre real','Nombre y apellido'],
  ['red','Red','', 0, ['TIK_TOK','INSTA','YOUTUBE','TWEET']],
  ['seg','Seguidores','12000', 1, null, 'number'],
  ['er','Engagement %','4,5'],
  ['comuna','Comuna','Las Condes'], ['nicho','Tipo de contenido','Belleza, humor, deporte…'],
  ['telefono','Teléfono','56912345678'], ['email','Email','hola@correo.cl'],
  ['rut','RUT','12.345.678-9'], ['direccion','Dirección','Calle 123, depto 45'],
  ['tarifa','Tarifa base (CLP)','300000', 0, null, 'number'],
];
const manLeer = () => { try { return JSON.parse(localStorage.getItem('radar_manuales') || '[]'); }
                        catch(e) { return []; } };
const manGuardar = l => { try { localStorage.setItem('radar_manuales', JSON.stringify(l)); } catch(e){} };
const LINK_RED = {TIK_TOK: u => `https://www.tiktok.com/@${u}`,
                  INSTA: u => `https://www.instagram.com/${u}/`,
                  YOUTUBE: u => `https://www.youtube.com/@${u}`,
                  TWEET: u => `https://x.com/${u}`};
// El campo de engagement se escribe siempre en %: "0,8" es 0,8 % y "4,5" es 4,5 %. Antes
// cualquier valor sobre 1 se dividía por 100, así que "0.8" terminaba guardado como 80 %.
// No pasa por numCL: en un porcentaje "3.456" es 3,456 %, no un número con punto de miles.
// Un negativo o algo que no sea un número da null.
const erDesdePct = t => { const s = String(t ?? '').replace(/[\s%]/g, '').replace(',', '.');
  return /^\d*\.?\d+$/.test(s) ? +s/100 : null; };
// Lo que se guarda lleva siempre coma decimal: la migración radar_er_v2 solo convierte valores
// escritos con punto, así que un engagement nuevo no puede volver a reinterpretarse aunque la
// migración llegara a correr otra vez. Por eso "4" queda como "4,0".
const erGuardable = t => {
  const s = String(t ?? '').replace(/[\s%]/g, '').replace(',', '.');
  if (!/^\d*\.?\d+$/.test(s)) return String(t ?? '');
  const [ent, dec] = s.split('.');
  return (ent || '0') + ',' + (dec || '0');
};
// Bajo el campo de engagement se va mostrando cómo se lee lo escrito ("0.8" → 0,8%), con los
// decimales que se escribieron, para que nadie guarde un 80 % creyendo que puso 0,8 %.
const erLectura = t => {
  const s = String(t ?? '').trim(); if (!s) return '';
  const er = erDesdePct(s);
  if (er == null) return '<b style="color:var(--bad)">no se entiende como porcentaje</b>';
  const dec = (s.split(/[.,]/)[1] || '').replace(/\D/g, '').length;
  return 'se lee como <b>' + pf(er, Math.min(dec, 4)) + '</b>';
};
const ER_NO_SE_ENTIENDE = '<b style="color:var(--bad)">No se entiende el engagement.</b> ' +
  'Escríbelo como porcentaje: 4,5 para 4,5 %.';
const manAPersona = m => {
  const seg = +m.seg || 0, tr = tramoDe(seg);
  const er = erDesdePct(m.er);
  const red = m.red || 'TIK_TOK';
  const u = (m.u || '').replace(/^@/, '').trim();
  const contacto = {};
  ['telefono','email','rut','direccion','comuna','nicho'].forEach(k => { if (m[k]) contacto[k] = m[k]; });
  if (m.nom) contacto.nombre_ficha = m.nom;
  if (m.tarifa) contacto.tarifa = +m.tarifa;
  if (m.rut) contacto.rut_ok = null;
  contacto.origen = 'Alta manual';
  return {id: 'man:' + u, u, nom: m.nom || null, manual: 1, sc: 1,
    ini: (u.replace(/[^a-z0-9]/gi,'')[0] || '?').toUpperCase() + (u.replace(/[^a-z0-9]/gi,'')[1] || '').toUpperCase(),
    cuentas: [{red, u, link: (LINK_RED[red] || LINK_RED.TIK_TOK)(u), seg, er, posts: null,
      likes: null, coms: null, score: null, muj: null, tramo: tr, sc: 1,
      edades: [null,null,null,null,null,null], paises: [], ciudades: []}],
    redes: [red], seg, tramo: tr, tramo_lbl: (TRAMO_LBL[tr]||'').toUpperCase(),
    er, er_decl: er != null ? 1 : 0, likes: null, coms: null, score: null, muj: null,
    edades: [null,null,null,null,null,null], edad_top: null, paises: [], ciudades: [],
    comuna: m.comuna || null, posts_tot: null, n_camp: 0, emv_hist: null,
    activado: 0, invitada: 0, tiene_email: m.email ? 1 : 0,
    ficha_envio: (m.rut && m.direccion && m.telefono) ? 1 : 0, tiene_agente: 0,
    fee: m.tarifa ? +m.tarifa : null, labels: null, d_seg: null, d_er: null,
    marcas: [], clientes: [], hist: [], top_posts: [], contacto};
};
// Los manuales entran a P después del barrido que completa los derivados de la base, así que
// hay que dejarlos en las mismas condiciones: campos vacíos, tier, el porcentaje de Chile y el
// engagement ya revisado. Lo usan la carga al arrancar y el botón de guardar del alta.
const prepararPersona = p => {
  const v = VACIO();
  for (const k in v) if (p[k] === undefined) p[k] = v[k];
  p.cuentas.forEach(c => { const w = VACIO_CUENTA();
    for (const k in w) if (c[k] === undefined) c[k] = w[k]; });
  p.tier = TIER[p.tramo] || 'bronce';
  p.chl = pctPais(p, 'CL');
  p.erOk = erOkDe(p);
  return p;
};
// Hasta S3 el engagement del alta y el del editor eran campos numéricos con la regla "sobre 1 es
// %, hasta 1 es fracción": un "0.05" guardado se veía como 5 %. Ahora se leen siempre en %, así que
// lo guardado antes se reescribe una sola vez como el % que el equipo veía en pantalla ("0.8", que
// se veía como 80 %, queda en 80 y sigue a revisar). Corre antes de enchufar los manuales y de que
// el editor lea sus ediciones.
(() => {
  // La marca va primero: si no se puede escribir (cuota llena), no se migra nada y se reintenta en
  // la próxima carga. Al revés, un fallo a medias dejaría datos migrados sin marca y la carga
  // siguiente los volvería a multiplicar ("0.008" → "0.8" → "80"). Un fallo después de la marca a
  // lo más deja algún valor viejo sin migrar, pero ninguno multiplicado dos veces.
  try {
    if (localStorage.getItem('radar_er_v2') !== null) return;
    localStorage.setItem('radar_er_v2', '1');
  } catch (e) { return; }
  // Solo se convierte lo que tiene la forma que guardaba el campo numérico viejo: dígitos con punto
  // decimal y, a lo más, notación científica. Lo que trae coma o % ya se escribió con la regla
  // nueva, y lo vacío o lo que no es un número queda como estaba.
  const aPct = t => { const s = String(t).trim();
    if (!/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return t;
    const v = parseFloat(s);
    return isFinite(v) ? String(+(v <= 1 ? v*100 : v).toPrecision(12)) : t; };
  try {
    const man = manLeer();
    if (man.some(m => m.er)) {
      man.forEach(m => { if (m.er) m.er = aPct(m.er); });
      localStorage.setItem('radar_manuales', JSON.stringify(man));
    }
  } catch (e) {}
  try {
    const ed = JSON.parse(localStorage.getItem('radar_edits') || '{}') || {};
    const conEr = Object.keys(ed).filter(id => ed[id] && ed[id].erpct);
    if (conEr.length) {
      conEr.forEach(id => { ed[id].erpct = aPct(ed[id].erpct); });
      localStorage.setItem('radar_edits', JSON.stringify(ed));
    }
  } catch (e) {}
})();
// los manuales se enchufan a la base al arrancar
manLeer().forEach(m => { if (!P.some(p => p.id === 'man:' + (m.u||'').replace(/^@/,''))) P.push(prepararPersona(manAPersona(m))); });

const abrirAlta = () => {
  $('cmpbox').innerHTML = `
    <div class="nfotop"><div style="flex:1"><h3>Agregar creador a mano</h3>
      <div class="de">Para el que llegó por Instagram, por un contacto o por scouting de la calle,
        y todavía no está en ninguna planilla. Queda guardado en este navegador y se puede
        exportar para subirlo a la base.</div></div>
      <button class="cerrar" id="cmpX" aria-label="Cerrar">✕</button></div>
    <div class="nfobody">
      <div class="campos alta">
        ${MAN_CAMPOS.map(([k,l,ph,req,opts,tipo]) => `<label>
          <span class="eyebrow">${esc(l)}${req ? ' *' : ''}</span>
          ${opts ? `<select id="ma_${k}">${opts.map(o =>
              `<option value="${o}">${esc(RED[o]||o)}</option>`).join('')}</select>`
            : `<input id="ma_${k}" type="${tipo||'text'}" placeholder="${esc(ph||'')}">`}
          ${k === 'er' ? '<em class="edorig" id="maErLee"></em>' : ''}
        </label>`).join('')}
      </div>
      <div style="margin-top:18px">
        <span class="eyebrow" style="display:block;margin-bottom:8px">Personalidad</span>
        <div class="perschips" id="maPers">
          ${PERS_OPC.map(v => `<button class="pchip2" data-mapers="${esc(v)}">${esc(v)}</button>`).join('')}
        </div>
      </div>
      <p class="nota" id="maAviso" style="margin:16px 0 0"></p>
      <div class="fbtns" style="margin-top:16px">
        <button class="pbtn" id="maGuardar">Guardar creador</button>
        <button class="pbtn sec" id="maCancelar">Cancelar</button>
      </div>
    </div>`;
  $('cmpw').classList.add('on'); sfx('abrir');
  $('cmpX').onclick = $('maCancelar').onclick = cerrarDuelo;
  $('ma_er').oninput = ev => { $('maErLee').innerHTML = erLectura(ev.target.value); };
  const elegidas = new Set();
  $('maPers').onclick = e => {
    const b = e.target.closest('[data-mapers]'); if (!b) return;
    const v = b.dataset.mapers;
    elegidas.has(v) ? elegidas.delete(v) : elegidas.add(v);
    b.classList.toggle('on', elegidas.has(v)); sfx('tick');
  };
  $('maGuardar').onclick = () => {
    const m = {};
    MAN_CAMPOS.forEach(([k]) => { const e = $('ma_'+k); if (e && e.value.trim()) m[k] = e.value.trim(); });
    if (!m.u || !m.seg) { $('maAviso').innerHTML =
      '<b style="color:var(--bad)">Falta el usuario o los seguidores.</b> Son los dos mínimos para que la plantilla tenga sentido.'; return; }
    if (m.er && erDesdePct(m.er) == null) { $('maAviso').innerHTML = ER_NO_SE_ENTIENDE; return; }
    if (m.er) m.er = erGuardable(m.er);
    const u = m.u.replace(/^@/,'');
    // Se compara normalizado (igual que la fusión) y contra todas las redes: "Foo" ya está si
    // la base tiene "foo", y también si ese usuario solo aparece en otra de sus cuentas.
    const nu = normU0(u);
    if (P.some(p => normU0(p.u) === nu || (p.cuentas || []).some(c => normU0(c.u) === nu))) {
      $('maAviso').innerHTML =
      `<b style="color:var(--bad)">Ya existe <i>${esc(u)}</i> en la base.</b> Búscalo en Creadores y complétalo ahí.`; return; }
    const lista = manLeer(); lista.push(m); manGuardar(lista);
    const p = prepararPersona(manAPersona(m));
    if (elegidas.size) { PERS[p.id] = [...elegidas]; persGuardar(); }
    agregarPersona(p);
    USO.altas = (USO.altas||0) + 1; usoGuardar();
    cerrarDuelo(); sfx('listo');
    F.q = u; $('q').value = u; PAG = 1; render();
    setTimeout(() => abrir(p.id), 260);
  };
};

/* ================= EDITAR LA PLANTILLA ================= */
// El equipo conoce cosas que ningún export trae: la foto, el nombre real, el celular, la tarifa.
// Acá puede completarlas o corregirlas sin tocar la base. Lo editado a mano gana sobre lo cargado
// y queda marcado, para que después se pueda distinguir qué es medido y qué es de la casa.
const editLeer = () => { try { return JSON.parse(localStorage.getItem('radar_edits') || '{}'); }
                         catch(e) { return {}; } };
let EDITS = editLeer();
const editPeso = () => { try { return (localStorage.getItem('radar_edits') || '').length; }
                         catch(e) { return 0; } };
const editGuardar = () => {
  try { localStorage.setItem('radar_edits', JSON.stringify(EDITS)); return true; }
  catch(e) { return false; }   // cuota llena
};
const ED_CAMPOS = [
  ['nom',       'Nombre real',            'texto',  'Nombre y apellido'],
  ['u',         'Usuario que se muestra', 'texto',  'sin el @'],
  ['seg',       'Seguidores totales',     'numero', '12000'],
  ['erpct',     'Engagement %',           'texto',  '4,5'],
  ['comuna',    'Comuna donde vive',      'texto',  'Las Condes'],
  ['nicho',     'Tipo de contenido',      'texto',  'Belleza, humor, deporte…'],
  ['tarifa',    'Tarifa base (CLP)',      'numero', '300000'],
  ['telefono',  'Teléfono',               'texto',  '56912345678'],
  ['email',     'Email',                  'texto',  'hola@correo.cl'],
  ['rut',       'RUT',                    'texto',  '12.345.678-9'],
  ['direccion', 'Dirección',              'texto',  'Calle 123, depto 45'],
  ['nota',      'Nota del equipo',        'area',   'Lo que hay que saber antes de escribirle'],
];
const ED_CONTACTO = new Set(['telefono','email','rut','direccion','comuna','nicho','tarifa']);
// Lo que la edición pisa en la persona. Se guarda una copia la primera vez que se edita a
// alguien, porque después p ya trae lo editado encima y el original se pierde: lo necesitan
// el "en la base:" del editor y la vuelta atrás cuando se vacía un campo. erOk no va en la
// copia: depende del tope de la configuración, que puede cambiar después, y se recalcula.
const ED_PISA = ['foto','nom','u','ini','seg','tramo','tramo_lbl','tier','er','er_decl',
  'comuna','ficha_envio','tiene_email'];
const edOriginales = p => {
  if (!p._orig) {
    const o = {};
    ED_PISA.forEach(k => o[k] = p[k]);
    o.contacto = Object.assign({}, p.contacto || {});
    o.seg_cuenta = p.cuentas[0] ? p.cuentas[0].seg : null;
    p._orig = o;
  }
  return p._orig;
};
// el valor que trae la base para un campo del editor, sin lo editado encima
const edOrig = (p, k) => {
  const o = p._orig || p;
  if (k === 'nom') return o.nom;
  if (k === 'u') return o.u;
  if (k === 'seg') return o.seg;
  if (k === 'erpct') return o.er != null ? pf(o.er, 2) : null;
  if (k === 'comuna') return o.comuna;
  if (k === 'nota') return null;
  return (o.contacto || {})[k];
};

// aplica lo editado sobre la persona en memoria, y recalcula lo que dependa de eso
const aplicarEdit = p => {
  const e = EDITS[p.id]; if (!e && !p._orig) return;
  p._txt = null;        // acá cambian el usuario, el nombre o la comuna: el texto de búsqueda se rearma
  // Se vuelve a la base y recién ahí se aplica lo editado: si el equipo vació un campo que
  // había editado, el valor cargado vuelve al tiro y no hay que recargar para verlo.
  const o = edOriginales(p);
  ED_PISA.forEach(k => p[k] = o[k]);
  p.contacto = Object.assign({}, o.contacto);
  if (p.cuentas[0] && o.seg_cuenta != null) p.cuentas[0].seg = o.seg_cuenta;
  p.erOk = erOkDe(p);   // con el tope vigente, no con el de cuando se sacó la copia
  if (!e) { delete p.editado; return; }
  p.editado = Object.keys(e).filter(k => k !== 'fecha');
  if (e.foto) p.foto = e.foto;
  if (e.nom) { p.nom = e.nom; p.contacto.nombre_ficha = e.nom; }
  if (e.u) { p.u = e.u; p.ini = (e.u.replace(/[^a-z0-9]/gi,'').slice(0,2) || '?').toUpperCase(); }
  if (e.seg != null && e.seg !== '') {
    p.seg = +e.seg; p.tramo = tramoDe(p.seg); p.tramo_lbl = (TRAMO_LBL[p.tramo]||'').toUpperCase();
    p.tier = TIER[p.tramo] || 'bronce';
    // Con una sola cuenta el valor editado es el de esa cuenta. Con varias redes sumadas no
    // hay cómo repartirlo, así que manda como total y cada red queda con lo que trae la base.
    if (p.cuentas.length === 1) p.cuentas[0].seg = +e.seg;
  }
  if (e.erpct != null && e.erpct !== '') {
    const er = erDesdePct(e.erpct);
    if (er != null) { p.er = er; p.erOk = erOkDe(p); p.er_decl = 1; }
  }
  if (e.comuna) p.comuna = e.comuna;
  ED_CONTACTO.forEach(k => { if (e[k]) p.contacto[k] = k === 'tarifa' ? +e[k] : e[k]; });
  if (e.rut) p.contacto.rut_ok = rutValido(e.rut);
  if (e.nota) p.contacto.nota_equipo = e.nota;
  p.ficha_envio = (p.contacto.rut && p.contacto.direccion && p.contacto.telefono) ? 1 : p.ficha_envio;
  if (e.email) p.tiene_email = 1;
};
// mismo módulo 11 del motor, para poder avisar en el momento si el RUT está mal escrito
const rutValido = v => {
  const c = String(v || '').replace(/[^0-9kK]/g,'').toUpperCase();
  if (c.length < 8 || c.length > 9) return false;
  const cuerpo = c.slice(0,-1), dv = c.slice(-1);
  if (!/^\d+$/.test(cuerpo)) return false;
  let suma = 0, mult = 2;
  for (let i = cuerpo.length-1; i >= 0; i--) { suma += +cuerpo[i]*mult; mult = mult === 7 ? 2 : mult+1; }
  const r = 11 - (suma % 11);
  return dv === (r === 11 ? '0' : r === 10 ? 'K' : String(r));
};
// Las personas fusionadas heredan un solo id. Lo que el equipo guardó con el id de la otra red
// (ediciones, personalidad, análisis de audiencia, propuestas) se migra una vez al id vigente.
(() => {
  const mapa = {};
  P.forEach(p => (p.ids || []).forEach(id => { if (id !== p.id) mapa[id] = p.id; }));
  const viejos = Object.keys(mapa); if (!viejos.length) return;
  let e = false, pr = false;
  viejos.forEach(v => {
    const n = mapa[v];
    if (EDITS[v]) { EDITS[n] = Object.assign({}, EDITS[v], EDITS[n] || {}); delete EDITS[v]; e = true; }
    if (PERS[v])  { PERS[n] = [...new Set([...(PERS[v] || []), ...(PERS[n] || [])])]; delete PERS[v]; pr = true; }
  });
  try {
    if (e) localStorage.setItem('radar_edits', JSON.stringify(EDITS));
    if (pr) localStorage.setItem('radar_pers', JSON.stringify(PERS));
    // Análisis de audiencia: radar_aud_<id>|<red>. Las claves se juntan antes de tocar nada:
    // guardar y borrar mientras se recorre localStorage por índice se salta claves.
    Object.keys(localStorage).filter(k => k.startsWith('radar_aud_')).forEach(k => {
      const [id, red] = k.slice(10).split('|'); if (!mapa[id]) return;
      const nk = 'radar_aud_' + mapa[id] + '|' + red;
      if (!localStorage.getItem(nk)) localStorage.setItem(nk, localStorage.getItem(k));
      localStorage.removeItem(k);
    });
    // propuestas: listas de ids
    const props = JSON.parse(localStorage.getItem('radar_propuestas') || '[]');
    let tocado = false;
    props.forEach(x => { if (Array.isArray(x.ids)) x.ids = x.ids.map(id => { if (mapa[id]) { tocado = true; return mapa[id]; } return id; }); });
    if (tocado) localStorage.setItem('radar_propuestas', JSON.stringify(props));
  } catch (err) {}
})();
P.forEach(aplicarEdit);

// Índice por id. Buscar con P.find recorre las 6.504 personas, y hay pantallas que lo hacen una
// vez por fila: la comparación, el brief de la campaña, las propuestas de scouting. Se mantiene
// al día cuando entra alguien nuevo — el alta manual es lo único que agrega personas en vivo.
const PID = new Map(P.map(p => [p.id, p]));
const agregarPersona = p => { P.push(p); PID.set(p.id, p); return p; };

// ---------- redimensionar la foto en el navegador ----------
// Una foto de teléfono son 3 MB y el almacenamiento del navegador tiene 5. Se recorta a
// cuadrado y se baja a 256 px antes de guardarla: quedan unos 10 KB por creador.
const fotoAData = archivo => new Promise((res, rej) => {
  const fr = new FileReader();
  fr.onerror = () => rej(new Error('no se pudo leer el archivo'));
  fr.onload = () => {
    const im = new Image();
    im.onerror = () => rej(new Error('el archivo no es una imagen válida'));
    im.onload = () => {
      const L = 256, cv = document.createElement('canvas');
      cv.width = cv.height = L;
      const cx = cv.getContext('2d');
      const lado = Math.min(im.width, im.height);
      cx.drawImage(im, (im.width-lado)/2, (im.height-lado)/2, lado, lado, 0, 0, L, L);
      let d = cv.toDataURL('image/webp', 0.72);
      if (d.length > 60000 || d.slice(0,15).indexOf('webp') < 0)
        d = cv.toDataURL('image/jpeg', 0.68);
      res(d);
    };
    im.src = fr.result;
  };
  fr.readAsDataURL(archivo);
});

const abrirEditor = id => {
  const p = PID.get(id); if (!p) return;
  const e = EDITS[id] || {};
  const val = k => e[k] != null ? e[k] : '';
  const orig = k => edOrig(p, k);
  $('cmpbox').innerHTML = `
    <div class="nfotop"><div style="flex:1"><h3>Editar la plantilla de ${esc(p.u)}</h3>
      <div class="de">Lo que escribas acá manda sobre lo que trae la base, y queda marcado como
        dato del equipo. Vacío significa "no lo toques": se sigue usando el valor cargado.</div></div>
      <button class="cerrar" id="cmpX" aria-label="Cerrar">✕</button></div>
    <div class="nfobody">
      <div class="edfoto">
        <div class="edprev" id="edPrev">${(e.foto || p.foto)
          ? `<img src="${esc(e.foto || p.foto)}" alt="">`
          : `<span class="ini">${esc(p.ini)}</span>`}</div>
        <div class="edfbtns">
          <span class="eyebrow">Foto</span>
          <p class="nota" style="margin:4px 0 9px">Se recorta a cuadrado y se guarda a 256 px,
            unos 10 KB. Queda en este navegador.</p>
          <div class="fbtns">
            <label class="pbtn sec" style="cursor:pointer">Elegir imagen
              <input type="file" id="edFoto" accept="image/*" style="display:none"></label>
            ${(e.foto) ? '<button class="pbtn sec" id="edQuitarFoto">Quitar la foto</button>' : ''}
          </div>
          <p class="nota" id="edFotoMsg" style="margin:9px 0 0"></p>
        </div>
      </div>
      <div class="campos alta" style="margin-top:20px">
        ${ED_CAMPOS.filter(c => c[2] !== 'area').map(([k,l,t,ph]) => `<label>
          <span class="eyebrow">${esc(l)}</span>
          <input id="ed_${k}" type="${t === 'numero' ? 'number' : 'text'}"
            value="${esc(val(k))}" placeholder="${esc(ph)}">
          <em class="edorig">${orig(k) != null && orig(k) !== ''
            ? 'en la base: ' + esc(String(orig(k)))
            : 'la base no lo tiene'}</em>
          ${k === 'seg' && p.cuentas.length > 1
            ? `<em class="edorig">Son ${p.cuentas.length} redes sumadas: lo que escribas
                 reemplaza el total y no cambia los seguidores de cada red.</em>`
            : ''}
          ${k === 'erpct' ? `<em class="edorig" id="edErLee">${erLectura(val(k))}</em>` : ''}
        </label>`).join('')}
      </div>
      <label style="display:block;margin-top:14px"><span class="eyebrow">Nota del equipo</span>
        <textarea id="ed_nota" rows="3" style="width:100%;margin-top:4px"
          placeholder="Lo que hay que saber antes de escribirle">${esc(val('nota'))}</textarea></label>
      <p class="nota" id="edAviso" style="margin:14px 0 0"></p>
      <div class="fbtns" style="margin-top:16px">
        <button class="pbtn" id="edGuardar">Guardar cambios</button>
        <button class="pbtn sec" id="edCancelar">Cancelar</button>
        ${Object.keys(e).length ? '<button class="pbtn sec" id="edBorrar">Borrar todo lo editado</button>' : ''}
      </div>
      <p class="nota" style="margin:14px 0 0">Guardado en este navegador:
        <b>${Math.round(editPeso()/1024)} KB</b> de unos 5.000 disponibles ·
        ${Object.keys(EDITS).length} ${Object.keys(EDITS).length === 1 ? 'plantilla editada' : 'plantillas editadas'}.
        Cuando la plataforma tenga cuentas, esto se comparte con el equipo.</p>
    </div>`;
  $('cmpw').classList.add('on'); sfx('abrir');
  $('cmpX').onclick = $('edCancelar').onclick = cerrarDuelo;
  $('ed_erpct').oninput = ev => { $('edErLee').innerHTML = erLectura(ev.target.value); };
  let fotoNueva = e.foto || null;
  $('edFoto').onchange = async ev => {
    const a = ev.target.files?.[0]; if (!a) return;
    $('edFotoMsg').textContent = 'Procesando…';
    try {
      fotoNueva = await fotoAData(a);
      $('edPrev').innerHTML = `<img src="${fotoNueva}" alt="">`;
      $('edFotoMsg').innerHTML = `Lista: <b>${Math.round(fotoNueva.length/1024)} KB</b>.
        Se guarda al apretar Guardar cambios.`;
      sfx('tick');
    } catch(err) { $('edFotoMsg').innerHTML =
      `<b style="color:var(--bad)">${esc(err.message)}</b>`; }
  };
  const bq = $('edQuitarFoto');
  if (bq) bq.onclick = () => { fotoNueva = null;
    $('edPrev').innerHTML = `<span class="ini">${esc(p.ini)}</span>`;
    $('edFotoMsg').textContent = 'La foto se quita al guardar.'; sfx('menos'); };
  const bb = $('edBorrar');
  if (bb) bb.onclick = () => {
    delete EDITS[id]; editGuardar();
    sfx('menos'); cerrarDuelo();
    $('edAviso') && ($('edAviso').textContent = '');
    location.reload();   // lo más honesto: los derivados vuelven a su valor original
  };
  $('edGuardar').onclick = () => {
    const nuevo = {};
    ED_CAMPOS.forEach(([k]) => { const el = $('ed_'+k);
      if (el && el.value.trim()) nuevo[k] = el.value.trim(); });
    if (fotoNueva) nuevo.foto = fotoNueva;
    if (nuevo.rut && !rutValido(nuevo.rut)) {
      $('edAviso').innerHTML = `<b style="color:var(--bad)">El RUT no valida.</b>
        El dígito verificador no calza con el número. Revísalo antes de guardar.`;
      return;
    }
    if (nuevo.seg && +nuevo.seg <= 0) {
      $('edAviso').innerHTML = '<b style="color:var(--bad)">Los seguidores tienen que ser mayores que cero.</b>';
      return;
    }
    if (nuevo.erpct && erDesdePct(nuevo.erpct) == null) { $('edAviso').innerHTML = ER_NO_SE_ENTIENDE; return; }
    if (nuevo.erpct) nuevo.erpct = erGuardable(nuevo.erpct);
    const antes = EDITS[id];
    // Si no quedó ningún campo, no hay nada editado: se borra la edición en vez de guardar solo
    // la fecha, que dejaría a la persona contada como editada y con "Borrar todo lo editado".
    if (Object.keys(nuevo).length) {
      nuevo.fecha = new Date().toLocaleDateString('es-CL');
      EDITS[id] = nuevo;
    } else delete EDITS[id];
    if (!editGuardar()) {
      EDITS[id] = antes;
      $('edAviso').innerHTML = `<b style="color:var(--bad)">No cabe en el navegador.</b>
        El almacenamiento local está lleno. Quita fotos de otras plantillas o exporta lo editado
        antes de seguir.`;
      return;
    }
    aplicarEdit(p);
    USO.edits = (USO.edits||0) + 1; usoGuardar();
    cerrarDuelo(); sfx('listo');
    render();
    setTimeout(() => abrir(id), 200);
  };
};

/* ================= CREAR CAMPAÑA ================= */
const SEL = new Map();          // id -> piezas
$('fTramo').innerHTML = '<option value="">Todas</option>' +
  TRAMO_ORDEN.filter(k => P.some(p => p.tramo === k))
    .map(k => `<option value="${k}">${TRAMO_LBL[k]}</option>`).join('');
$('fCiudad').innerHTML = '<option value="">Todas</option>' +
  ciudadesTop.slice(0,12).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');

const candidatos = () => {
  const red = $('cRed').value, tr = $('fTramo').value, ci = $('fCiudad').value;
  const muj = +$('fMuj').value/100, er = +$('fEr').value/100, est = $('fEstado').value;
  return P.filter(p => {
    if (red && !p.redes.includes(red)) return false;
    if (tr && p.tramo !== tr) return false;
    if (ci && p.ciudades?.[0]?.[0] !== ci) return false;
    if (muj && (p.muj||0) < muj) return false;
    if (er && (p.er||0) < er) return false;
    if (est === 'act' && !p.activado) return false;
    if (est === 'nuevo' && p.activado) return false;
    if (est === 'ficha' && !p.ficha_envio) return false;
    return true;
  }).sort((a,b) => erRank(b)-erRank(a));
};
const pintarSug = () => {
  const c = candidatos(), ver = c.filter(p => !SEL.has(p.id)).slice(0,12);
  $('sugC').textContent = `${nf(c.length)} calzan · mostrando ${ver.length} ordenados por engagement`;
  $('sug').innerHTML = ver.length ? ver.map(p => `<div class="sugrow" data-id="${esc(p.id)}">
      <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
      <span class="nm"><b class="abrir">${esc(p.u)}</b><span>${p.cuentas.map(c2=>RED[c2.red]).join(' + ')} ·
        ${kf(p.seg)} seg · ${pf(p.er)} ER · ${p0(p.muj)} muj</span></span>
      <button class="addb" data-add="${esc(p.id)}" title="Agregar">+</button></div>`).join('')
    : '<div class="vacia">Nadie calza con esos filtros. Suelta alguno.</div>';
  $('sug').querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
    SEL.set(b.dataset.add, +$('cPiezas').value || 1); sfx('mas'); pintarSug(); pintarSel(); });
};
const pintarSel = () => {
  const ids = [...SEL.keys()];
  $('selC').textContent = ids.length ? `${ids.length} creadores` : 'nadie todavía';
  if (!ids.length) {
    $('selBody').innerHTML = '<div class="vacia">Agrega creadores desde el paso 2 con el botón <b>+</b>.</div>';
    return;
  }
  $('selBody').innerHTML = `<div style="overflow-x:auto"><table class="htab" style="min-width:520px">
    <thead><tr><th>Creador</th><th>Redes</th><th class="r">Seguidores</th><th class="r">ER</th>
    <th class="r">Piezas</th><th></th></tr></thead><tbody>
    ${ids.map(id => { const p = PID.get(id); return `<tr data-id="${esc(id)}">
      <td><b class="abrir">${esc(p.u)}</b></td><td>${p.cuentas.map(c=>logo(c.red)).join(' ')}</td>
      <td class="r">${nf(p.seg)}</td><td class="r">${pf(p.er)}</td>
      <td class="r"><input class="piezas" type="number" min="1" max="10" value="${SEL.get(id)}"
        data-pz="${esc(id)}"></td>
      <td class="r"><button class="addb quitar" data-del="${esc(id)}" title="Quitar">−</button></td>
      </tr>`; }).join('')}</tbody></table></div>`;
  $('selBody').querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    SEL.delete(b.dataset.del); sfx('menos'); pintarSug(); pintarSel(); });
  $('selBody').querySelectorAll('[data-pz]').forEach(i => i.onchange = () => {
    SEL.set(i.dataset.pz, Math.max(1, +i.value || 1)); });
};
const proyectar = () => {
  const red = $('cRed').value, costo = +$('cCosto').value || 0;
  let seg = 0, imp = 0, cuentas = 0;
  for (const [id, pz] of SEL) {
    const p = PID.get(id); if (!p) continue;
    const f = segFactor(p);
    for (const c of p.cuentas) {
      if (red && c.red !== red) continue;
      const bench = impSeg(c.red), cSeg = (c.seg || 0) * f;
      seg += cSeg; cuentas++;
      imp += formCalc('impresiones', {seguidores: cSeg, alcance: bench, piezas: pz});
    }
  }
  const emv = formCalc('emv', {impresiones: imp, emv_imp: CFG.emv_imp || 0});
  const act = CFG.activacion || 1;
  const costoTot = formCalc('costo_total', {
    costo_creador: costo || CFG.costo_creador || 0,
    costo_producto: CFG.costo_producto || 0, creadores: SEL.size});
  const emvR = formCalc('emv_esperado', {emv, activacion: act});
  return {n:SEL.size, cuentas, seg, imp, emv, act,
    impR: imp*act, emvR, costoTot,
    roi: costoTot ? formCalc('roi', {emv_esperado: emvR, costo_total: costoTot}) : null,
    cpm: imp ? formCalc('cpm', {costo_total: costoTot, impresiones: imp}) : null};
};
const MSGS = [
  ['Leyendo la base de creadores', `${nf(P.length)} personas · ${nf(M.n_cuentas)} cuentas`],
  ['Cruzando audiencias por red', 'Instagram y TikTok se comportan distinto'],
  ['Aplicando el benchmark propio', `medido en ${M.bench.campana_base}`],
  ['Estimando impresiones', `IG ${p0(B.imp_seg_INSTA)} de los seguidores · TikTok ${p0(B.imp_seg_TIK_TOK)}`],
  ['Calculando EMV', `${clp(B.emv_imp)} por impresión`],
  ['Ajustando por activación real', `${p0(B.activacion)} de los invitados publica`],
];
const MSGS_CREAR = [
  ['Creando la campaña',        'nombre, cliente, periodo y redes'],
  ['Armando la lista de invitados', 'con sus cuentas y sus links'],
  ['Revisando fichas de envío', 'quién tiene RUT y dirección cargados'],
  ['Preparando la cola de WhatsApp','los que hay que contactar por ManyChat'],
  ['Dejando el seguimiento listo',  'para medir cada pieza'],
  ['Cerrando el brief',          'listo para pasar al equipo'],
];
const loader = $('loader');
// cargar() no carga nada: los datos están en memoria desde el arranque. Recibe el trabajo de
// verdad, lo corre sin esperar nada y devuelve lo que ese trabajo devuelva. Los mensajes son
// textos de estado, no pasos cronometrados: antes se mostraban uno cada 480 ms y eran segundos
// de espera inventada en cada clic. El loader solo se asoma si el trabajo pasa de 150 ms; si
// termina antes, mostrarlo sería un parpadeo que estorba más de lo que informa.
const LOADER_MS = 150;
const cargar = async (MSGS, trabajo) => {
  let asomado = false;
  const asomar = setTimeout(() => {
    asomado = true;
    loader.classList.add('on');
    $('lmsg').textContent = MSGS[0][0];
    $('lsub').textContent = MSGS[0][1] || '';
    $('lbar').style.width = '0%';
    void $('lbar').offsetWidth;          // reinicia la transición de la barra
    $('lbar').style.width = '100%';
  }, LOADER_MS);
  try {
    return await trabajo();
  } finally {
    clearTimeout(asomar);
    if (asomado) {
      $('lmsg').textContent = 'Listo'; $('lsub').textContent = '';
      loader.classList.remove('on');
    }
    sfx('listo');
  }
};
$('bArmar').onclick = async () => {
  if (!SEL.size) { $('proyVacia').innerHTML = 'Primero agrega creadores en el paso 2.'; return; }
  volarPlantillas([...SEL.keys()]);      // la animación corre sola; los números no la esperan
  const r = await cargar(MSGS, proyectar);
  $('proyVacia').classList.add('oculto');
  $('proyKpis').classList.remove('oculto');
  $('proyNota').classList.remove('oculto');
  $('proyKpis').innerHTML = `
    <div class="kpi big"><b>${clpk(r.emvR)}</b><span>EMV esperado</span></div>
    <div class="kpi"><b>${kf(r.impR)}</b><span>impresiones esperadas</span></div>
    <div class="kpi"><b>${kf(r.seg)}</b><span>seguidores alcanzables</span></div>
    <div class="kpi"><b>${r.n}</b><span>creadores invitados</span></div>
    <div class="kpi"><b>${Math.round(r.n*r.act)}</b><span>publicarían</span></div>
    ${r.costoTot ? `<div class="kpi"><b>${clpk(r.costoTot)}</b><span>costo total</span></div>
      <div class="kpi"><b>${r.roi ? r.roi.toLocaleString('es-CL',{maximumFractionDigits:1})+'x' : '—'}</b>
      <span>retorno en EMV</span></div>` : ''}`;
  $('proyNota').innerHTML = `<p class="nota" style="margin:0">
    <b>Cómo se calcula.</b> No es una promesa: es lo que dicen nuestros propios datos.
    Cada pieza de Instagram alcanzó el <b>${p0(B.imp_seg_INSTA)}</b> de los seguidores y cada
    pieza de TikTok el <b>${p0(B.imp_seg_TIK_TOK)}</b> (medianas de ${B.n_posts} publicaciones en
    ${esc(B.campana_base)}). El EMV sale de <b>${clp(B.emv_imp)} por impresión</b>, la tarifa que
    aplica la industria. Y el resultado se ajusta por la <b>tasa de activación real de
    ${p0(B.activacion)}</b>: de cada 10 invitados, ${Math.round(B.activacion*10)} publican.
    <br>Si todos publicaran: ${kf(r.imp)} impresiones y ${clpk(r.emv)} de EMV.
    <br><b>Ojo:</b> los seguidores alcanzables se suman entre cuentas, así que hay superposición —
    no son personas únicas.</p>`;
};
['cRed','cPiezas','fTramo','fCiudad','fMuj','fEr','fEstado'].forEach(id =>
  $(id).addEventListener('change', pintarSug));

// Fecha local de hoy en ISO (sin el salto de día que da toISOString() en UTC después de las 21:00).
const hoyISO = () => { const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const diaMas = n => {                    // hoy + n días, como fecha local
  const d = new Date(hoyISO() + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d;
};
const fecha = n => diaMas(n).toLocaleDateString('es-CL', {day:'numeric', month:'long'});
// hoy + n días en ISO, siempre en fecha local: toISOString() a secas da la fecha UTC y
// adelanta o atrasa el día según la zona horaria.
const isoMas = n => { const d = diaMas(n);
  return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const slugCamp = t => (t||'campana').normalize('NFD').replace(/[̀-ͯ]/g,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,34);

$('bCrear').onclick = async () => {
  if (!SEL.size) {
    $('flujo').innerHTML = '<div class="vacia">Primero agrega creadores en el paso 2.</div>';
    return;
  }
  const nom = $('cNom').value.trim() || 'Campaña sin nombre';
  const cli = $('cCli').value.trim() || 'Sin cliente';
  const cod = slugCamp(cli) + '-' + slugCamp(nom);
  // Si el código ya está tomado no se guarda nada: hay que avisarlo antes de armar el flujo,
  // o la pantalla diría que la campaña se creó cuando no se creó ninguna.
  if (cpsLeer().some(x => x.id === cod)) {
    $('flujo').innerHTML = `<div class="vacia">Ya existe una campaña con el código
      <b>${esc(cod)}</b>. Cambia el nombre o el cliente en el paso 1 y vuelve a apretar
      <b>Crear campaña</b>.</div>`;
    sfx('nada');
    return;
  }
  // El trabajo de verdad: proyectar, registrar la campaña y pintar el flujo. Ya no hay nada
  // que esperar — los datos están en memoria — así que esto corre de inmediato.
  await cargar(MSGS_CREAR, () => {
    const r = proyectar();
    const gente = [...SEL.keys()].map(id => PID.get(id)).filter(Boolean);
    const piezas = [...SEL.values()].reduce((a,b) => a+b, 0);
    const conFicha  = gente.filter(p => p.ficha_envio).length;
    const sinFicha  = gente.length - conFicha;
    const conEmail  = gente.filter(p => p.tiene_email).length;
    const conAgente = gente.filter(p => p.tiene_agente).length;
    const yaTrabajo = gente.filter(p => p.activado).length;
    const nuevos    = gente.length - yaTrabajo;
    const red = $('cRed').value;
    const handles = gente.flatMap(p => p.cuentas
      .filter(c => !red || c.red === red)
      .map(c => '@' + (c.u||'') + '  ' + (RED[c.red]||c.red)));
    // piezas comprometidas: el campo del paso 1 es solo el valor por defecto, cada creador puede
    // tener el suyo en la selección
    const pzs = [...SEL.values()];
    const pzIgual = pzs.every(p => p === pzs[0]) ? pzs[0] : null;

    // queda registrada para que aparezca en la vista Campañas
    const guardadas = cpsLeer();
    guardadas.unshift({id: cod, nombre: nom, cliente: cli, tipo: 'campana',
      desde: HOY, hasta: isoMas(30),
      redes: red ? RED[red] : 'Instagram, TikTok', influencers: gente.length,
      perfiles: r.cuentas, activos: null, piezas: null, impresiones: null, emv: null,
      carga: HOY});
    cpsGuardar(guardadas);
    USO.campanas = (USO.campanas || 0) + 1; usoGuardar();
    const chip = (t,k) => `<span class="fchip ${k}">${t}</span>`;
    const num = (b,l) => `<div><b>${b}</b><span>${l}</span></div>`;
    const PASOS = [
      {n:'✓', st:'ok', tit:'Campaña creada en el Radar',
       chips: chip('hecho','ok'),
       cuerpo: `<div class="fnums">${num(gente.length,'creadores')}${num(piezas,'piezas comprometidas')}
         ${num(kf(r.seg),'seguidores alcanzables')}${num(clpk(r.emvR),'EMV esperado')}</div>
         <p>Queda registrada como <b>${esc(nom)}</b> para ${esc(cli)}, del ${fecha(0)} al ${fecha(30)},
         en ${red ? esc(RED[red]) : 'Instagram y TikTok'}.</p>`,
       quien:'El Radar · automático'},

      {n:'2', st:'now', tit:'Dejar la campaña bajo seguimiento',
       chips: chip('a mano','mano') + chip('5 min','pend'),
       cuerpo: `<p>La campaña tiene que quedar bajo seguimiento antes de que la gente publique,
         allá con el mismo nombre y el mismo periodo. Copia la lista de cuentas y pégala al crear
         la campaña.</p>
         <button class="pbtn sec" id="fCopyH">Copiar las ${handles.length} cuentas</button>`,
       quien:'Community manager · en app.lefty.io'},

      {n:'3', st:'now', tit:'Contactar por WhatsApp',
       chips: chip('automático','auto'),
       cuerpo: `<div class="fnums">${num(gente.length,'a contactar')}${num(nuevos,'nunca trabajaron con nosotros')}
         ${num(yaTrabajo,'ya nos conocen')}${num(conAgente,'con agente de por medio')}</div>
         <p>Entran a la cola del agente de ManyChat + n8n: saludo, propuesta y confirmación de
         interés.${yaTrabajo ? ` A ${yaTrabajo === 1 ? 'la persona' : `las ${yaTrabajo} personas`} que
         ya ${yaTrabajo === 1 ? 'trabajó' : 'trabajaron'} con nosotros el mensaje le${yaTrabajo === 1 ? '' : 's'}
         llega distinto — no hay que presentarse de nuevo.` : ''}${conAgente ? ` ${conAgente === 1
         ? 'Hay uno' : `Hay ${conAgente}`} con agente: a ${conAgente === 1 ? 'ese' : 'esos'} se
         contacta por su representante, no directo.` : ''}</p>`,
       quien:'Agente de ManyChat · automático'},

      {n:'4', st:'now', tit:'Capturar los datos de despacho',
       chips: sinFicha ? chip(`faltan ${sinFicha} de ${gente.length}`,'pend') : chip('nadie pendiente','ok'),
       cuerpo: `<div class="fnums">${num(conFicha,'con ficha completa')}${num(sinFicha,'hay que pedirles datos')}
         ${num(conEmail,'con email registrado')}</div>
         <p>${conFicha ? `A los <b>${conFicha}</b> que ya tienen RUT y dirección cargados el agente
         se salta la captura completa: solo confirma que los datos siguen vigentes.` : ''}
         ${sinFicha ? `${conFicha ? ' A los' : 'A los'} <b>${sinFicha}</b> ${conFicha ? 'restantes' : 'invitados'}
         les pide nombre completo, RUT, dirección y comuna, uno por uno.` : ''}</p>
         <p class="quien">Ojo con lo de siempre: el RUT tiene que quedar normalizado a
         <b>12.345.678-9</b> antes de entrar a la planilla, y el teléfono como texto.</p>`,
       quien:'Agente de ManyChat → planilla · automático'},

      {n:'5', st:'pend', tit:'Despachar los productos',
       chips: chip('a mano','mano'),
       cuerpo: `<p>Con la ficha completa se arma la orden de despacho. ${conFicha
         ? `Hoy ya se podrían despachar <b>${conFicha}</b> de ${gente.length}; el resto entra a medida
            que van respondiendo.`
         : `Ninguno de los ${gente.length} tiene ficha todavía, así que el despacho arranca cuando
            empiecen a llegar los datos del paso anterior.`}</p>
         <p class="quien">Antes de despachar, revisar direcciones duplicadas — ya pasó una vez que
         dos personas distintas tenían el mismo teléfono y la misma dirección.</p>`,
       quien:'Operaciones'},

      {n:'6', st:'pend', tit:'Trackear y cerrar',
       chips: chip('automático al cargar el export','auto'),
       cuerpo: `<p>Las publicaciones se van registrando durante el periodo de seguimiento. Al cerrar,
         se descarga el export desde dentro de la campaña (pestaña Report → descargar) y se carga a
         la base con <b>ingesta.py</b>. Ahí mismo se recalculan los benchmarks y se puede comparar lo
         proyectado con lo real.</p>
         <p>Proyectado hoy: <b>${kf(r.impR)}</b> impresiones y <b>${clpk(r.emvR)}</b> de EMV, con
         ${Math.round(r.n*r.act)} de ${r.n} publicando.</p>`,
       quien:'El Radar · automático'},
    ];

    $('flujo').innerHTML = `
      <div class="fcab">
        <div><h4>${esc(nom)}</h4>
          <div class="sub">${esc(cli)} · ${fecha(0)} al ${fecha(30)} ·
            ${red ? esc(RED[red]) : 'Instagram y TikTok'} · ${gente.length} invitados</div></div>
        <span class="cod">${esc(cod)}</span>
      </div>
      <div class="flujo">
        ${PASOS.map(x => `<div class="fpaso">
          <span class="fbola ${x.st}">${x.n}</span>
          <div class="fcont">
            <h5>${esc(x.tit)} ${x.chips}</h5>
            ${x.cuerpo}
            <div class="quien">${esc(x.quien)}</div>
          </div></div>`).join('')}
      </div>
      <div style="display:flex;gap:8px;margin-top:22px;flex-wrap:wrap">
        <button class="pbtn" id="fCopyB">Copiar el brief completo</button>
        <button class="pbtn sec" onclick="window.print()">Imprimir / PDF</button>
      </div>
      <p class="nota" style="margin:16px 0 0">Los pasos 2, 5 y parte del 4 hoy se disparan a mano.
        El Radar deja el material listo — la lista de cuentas, la cola de contacto, quién tiene ficha
        y quién no — para que nadie tenga que armarlo desde cero en una planilla.</p>`;

    const copiar = async (btn, texto, ok) => {
      try { await navigator.clipboard.writeText(texto);
        const o = btn.textContent; btn.textContent = ok;
        setTimeout(() => btn.textContent = o, 1700);
      } catch(err) { btn.textContent = 'No se pudo copiar'; }
    };
    $('flujo').querySelector('#fCopyH').onclick = ev =>
      copiar(ev.target, handles.join('\n'), '✓ Copiadas');
    $('flujo').querySelector('#fCopyB').onclick = ev => copiar(ev.target, [
      `CAMPAÑA: ${nom}`, `Cliente: ${cli}`, `Código: ${cod}`,
      `Periodo de tracking: ${fecha(0)} al ${fecha(30)}`,
      `Red: ${red ? RED[red] : 'Instagram y TikTok'}`,
      `Piezas por creador: ${pzIgual != null ? pzIgual : 'distintas por creador (ver INVITADOS)'}`,
      '', `INVITADOS (${gente.length})`,
      ...gente.map(p => `  ${p.u} · ${TRAMO_LBL[p.tramo]} · ${nf(p.seg)} seg · ER ${pf(p.er)} · ` +
        `${p.ficha_envio ? 'ficha lista' : 'FALTA FICHA'}${p.activado ? ' · ya trabajó con nosotros' : ''}` +
        `${pzIgual != null ? '' : ` · ${SEL.get(p.id)} ${SEL.get(p.id) === 1 ? 'pieza' : 'piezas'}`}`),
      '', 'PROYECCIÓN (benchmarks de ' + B.campana_base + ')',
      `  Alcance sumado: ${nf(r.seg)} seguidores (con superposición)`,
      `  Impresiones esperadas: ${nf(r.impR)}`,
      `  EMV esperado: ${clp(r.emvR)}`,
      `  Publicarían ${Math.round(r.n*r.act)} de ${r.n} (activación ${p0(r.act)})`,
      '', 'FICHAS', `  ${conFicha} con RUT y dirección · ${sinFicha} por capturar`,
    ].join('\n'), '✓ Brief copiado');
  });
};


/* ---------- la campaña queda lista: las plantillas entran volando ---------- */
// Movimiento con sentido: cada creador elegido "vuela" a su lugar en el equipo. Rápido (bajo
// medio segundo por carta, todas encimadas) y una sola vez, para que no canse. La animación es
// de CSS: se dispara y listo, nadie espera a que termine para ver la proyección.
const volarPlantillas = ids => {
  const cont = $('proyVuelo');
  const gente = ids.map(id => PID.get(id)).filter(Boolean).slice(0, 12);
  if (!gente.length) return;
  cont.classList.remove('oculto');
  cont.innerHTML = `<div class="vtit"><b>El equipo quedó así</b>
      <span>${gente.length} ${gente.length === 1 ? 'creador' : 'creadores'} en cancha</span></div>
    <div class="vpista">${gente.map((p,i) => `
      <div class="vcarta" style="--i:${i};--gi:${(i%2?1:-1)*(18+i*4)}deg">
        <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
        <b>${esc(p.u)}</b>
        <em>${kf(p.seg)} · ${esc(TRAMO_LBL[p.tramo]||'')}</em>
      </div>`).join('')}</div>`;
  if (SON) gente.forEach((_,i) => setTimeout(() => sfx('tick'), i*70));
};

/* ================= ANÁLISIS DE AUDIENCIA ================= */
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
const aKey = k => 'radar_aud_' + k;
const aLeer = k => { try { return JSON.parse(localStorage.getItem(aKey(k)) || '{}'); }
                     catch(e) { return {}; } };
const aGuardar = (k, d) => { try { localStorage.setItem(aKey(k), JSON.stringify(d)); } catch(e){} };
const aParse = txt => (txt||'').split('\n').map(l => {
    const m = l.match(/^\s*(.+?)\s*[,;:\t]\s*([\d.,]+)\s*%?\s*$/);
    if (m) return [m[1], parseFloat(m[2].replace(',','.'))/100];
    const t = l.trim(); return t ? [t, null] : null;
  }).filter(Boolean).sort((a,b) => (b[1]??-1)-(a[1]??-1));

// histograma de engagement de nuestra propia base
// El último número no es un tope sino el piso de la última barra, que es abierta ("25%+"):
// así toda cuenta que entra al percentil cae en alguna barra y ninguna queda sin dibujar.
const ER_BINS = [0,.01,.02,.03,.04,.05,.06,.08,.10,.15,.25];
const erBin = v => v == null ? -1 : ER_BINS.findIndex((lo,i) =>
  v >= lo && (i === ER_BINS.length-1 || v < ER_BINS[i+1]));
// Percentil empírico con la convención de rango medio: lo que está estrictamente por debajo
// más la mitad de los empates. Así una observación nunca se cuenta entera a sí misma y la
// más alta no da 100%. Devuelve el porcentaje ya truncado a entero, el que se muestra, y lo
// calcula con enteros: con la fracción, 29 de 50 daba 0,58 × 100 = 57,99… y truncaba a 57.
const percentilEmp = (v, datos) => {
  if (v == null || !datos.length) return null;
  let menores = 0, iguales = 0;
  datos.forEach(x => { if (x < v) menores++; else if (x === v) iguales++; });
  return Math.floor((2*menores + iguales) * 50 / datos.length);
};
// Qué engagement entra a la base: medido, no negativo (un negativo no cae en ninguna barra) y
// bajo el tope vigente. Lo usan el histograma y el informe: una cuenta se compara contra la
// base solo si estaría en ella.
const erConfiable = er => er != null && er >= 0 && er <= CFG.er_tope;
// Las cuentas del histograma dependen de CFG.er_tope, así que se calculan a pedido y el
// caché se bota al guardar la configuración (invalidarCachesER).
let ER_BASE;
const erBase = () => {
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
const invalidarCachesER = () => { FIT_ER = undefined; ER_BASE = undefined; };
// null sin valor o con la base vacía: contra nada no se puede estar "sobre el 0%"
const erPercentil = v => percentilEmp(v, erBase().todos);

let A_ACT = null;   // {p, c, clave}
let A_ID = null;    // metaid elegido en el selector
const aRellenarRedes = p => {
  $('aRed').innerHTML = p.cuentas.map((c,i) =>
    `<option value="${i}">${esc(RED[c.red]||c.red)} · ${esc(c.u||'')} · ${kf(c.seg)}</option>`).join('');
};
const aBuscarPersona = () => A_ID ? PID.get(A_ID) : null;
const pkPintarBtn = () => {
  const p = aBuscarPersona();
  $('aPkAv').textContent = p ? p.ini : '·';
  $('aPkAv').className = 'pkav' + (p ? ' trchip ' + p.tier : '');
  $('aPkLbl').innerHTML = p
    ? `${esc(p.u)}<small>${esc(TRAMO_LBL[p.tramo]||'')} · ${kf(p.seg)} seguidores</small>`
    : 'Elegir creador…';
};
const pkPintarLista = () => {
  const t = sinAc($('aPkQ').value.trim());
  const ver = (t ? P.filter(p => sinAc([p.u, p.nom, p.cuentas.map(c=>c.u).join(' '),
      p.ciudades?.[0]?.[0]].join(' ')).includes(t)) : P)
    .slice().sort((a,b) => (b.seg||0)-(a.seg||0)).slice(0,60);
  $('aPkList').innerHTML = ver.length ? ver.map(p => `<div class="pkrow" role="option"
      aria-selected="${p.id === A_ID}" data-pk="${esc(p.id)}">
      <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
      <span class="nm"><b>${esc(p.u)}</b><span>${p.cuentas.map(c=>RED[c.red]).join(' + ')}${
        p.ciudades?.[0]?.[0] ? ' · '+esc(p.ciudades[0][0]) : ''}</span></span>
      <span class="sg">${kf(p.seg)}</span></div>`).join('')
    : '<div class="vacia" style="padding:22px">Nadie calza con eso.</div>';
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
$('aPickBtn').onclick = e => { e.stopPropagation();
  pkAbrir($('aPkDrop').classList.contains('oculto')); };
$('aPkQ').addEventListener('input', pkPintarLista);
$('aPkQ').addEventListener('keydown', e => {
  if (e.key === 'Escape') pkAbrir(false);
  if (e.key === 'Enter') { const f = $('aPkList').querySelector('[data-pk]'); if (f) f.click(); }
});
document.addEventListener('click', e => {
  if (!e.target.closest('.picker')) pkAbrir(false);
});
const metroL = (l,v,top) => `<div class="metro"><span class="lab">${esc(l)}</span>
  <span class="via"><i class="${top?'top':''}" style="width:${v == null ? 0 : Math.min(100,v*100)}%"></i></span>
  <span class="val">${v == null ? '—' : pf(v,0)}</span></div>`;

const aInforme = () => {
  const p = aBuscarPersona();
  if (!p) { $('aInf').innerHTML = '<div class="bloque ancho"><h4>Elige un creador</h4>' +
    '<p class="nota" style="margin:0">Aprieta <b>Elegir creador</b> arriba: la lista trae los ' +
    nf(P.length) + ' de la base, buscables por nombre o ciudad.</p></div>'; return; }
  if (!$('aRed').options.length || !p.cuentas[+$('aRed').value]) aRellenarRedes(p);
  const ci = Math.min(p.cuentas.length-1, Math.max(0, +$('aRed').value || 0));
  const c = p.cuentas[ci];
  const clave = p.id + '|' + c.red;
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
      <div><b>${pf(c.er)}</b><span>engagement</span></div>
      <div><b>${nf(c.posts)}</b><span>publicaciones</span></div>
    </div>
  </div>

  <div class="bloque">
    <h4>Estadísticas de la cuenta</h4>
    <div class="de">Medido</div>
    <div class="duo tres">
      <div class="st"><b>${nf(c.seg)}</b><span>seguidores</span></div>
      <div class="st"><b>${pf(c.er)}</b><span>engagement</span></div>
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
      c.paises.filter(x=>x&&x[0]).map((x,i) => metroL(bandera(x[0])+' '+x[0], x[1], i===0)).join('')}</div>` : ''}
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
    <div class="de">Se guarda en este navegador, por cuenta. Los porcentajes van como número:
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
      <button class="pbtn sec" onclick="window.print()">Imprimir / PDF</button>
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
$('aGen').onclick = aInforme;
$('aRed').addEventListener('change', () => { if (A_ACT) aInforme(); });
$('aCopy').onclick = async ev => {
  if (!A_ACT) return;
  const {p, c, clave} = A_ACT, G = aLeer(clave);
  const L = k => aParse(G[k]).map(d => `  ${d[0]}${d[1] != null ? ' '+Math.round(d[1]*100)+'%' : ''}`).join('\n');
  const t = [
    `INFORME DE AUDIENCIA · ${c.u || p.u} · ${RED[c.red]||c.red}`,
    `${TRAMO_LBL[p.tramo]} · ${nf(c.seg)} seguidores · engagement ${pf(c.er)}`,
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
  try { await navigator.clipboard.writeText(t); ev.target.textContent = '✓ Copiado';
    setTimeout(() => ev.target.textContent = 'Copiar informe', 1600);
  } catch(err) { ev.target.textContent = 'No se pudo copiar'; }
};

/* ================= HOME ================= */
const TR_ORD = ['Celebrity','Macro','Micro','Nano'];
const homeTot = () => {
  const seg = P.reduce((a,p) => a+(p.seg||0), 0);
  const emv = P.reduce((a,p) => a+(p.emv_hist||0), 0);
  const act = P.filter(p => p.activado).length;
  const conFicha = P.filter(p => p.ficha_envio).length;
  const camps = M.campanas.filter(c => c.tipo === 'campana').length;
  return {seg, emv, act, conFicha, camps};
};
const fila = (p, i, valor, sub) => `<div class="hfila" data-id="${esc(p.id)}" style="--i:${i}">
  <span class="pos">${i+1}</span>
  <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
  <span class="nm"><b>${esc(p.u)}</b><span>${p.cuentas.map(c=>RED[c.red]).join(' + ')} ·
    ${esc(TRAMO_LBL[p.tramo]||'')}</span></span>
  <span class="val"><b>${valor}</b>${sub || ''}</span></div>`;

const pintarHome = () => {
  const T = homeTot();
  const dg = (v) => { // variación agregada: real si existe, demo si no
    const reales = P.map(p => p.d_seg).filter(x => x != null);
    if (reales.length) return {v: reales.reduce((a,b)=>a+b,0)/reales.length, demo:false};
    return DEMO_TR ? {v: demoD('total'+v, 0.02, 0.14), demo:true} : null;
  };
  $('hSub').textContent = `${nf(M.n_personas)} creadores · ${nf(M.n_cuentas)} cuentas · ` +
    (M.n_scouting ? `${nf(M.n_medidos)} con métricas medidas y ${nf(M.n_scouting)} con ficha de ` +
      `scouting · ` : '') + `última carga ${M.generado}`;
  $('hBanner').innerHTML = DEMO_TR
    ? `<span class="demochip">demo</span><span>Las <b>flechas ▲▼</b> que ves en las cifras son
       <b>variaciones de demostración</b>: la base tiene una sola captura (${M.generado}), así que
       todavía no hay con qué comparar. Cuando cargues un segundo export salen de datos reales sin
       tocar nada.</span>
       <button class="pbtn sec" id="hToggle" style="margin-left:auto">Ocultar las flechas</button>`
    : DEMO_TR === false && !M.historia
    ? `<span class="demochip">flechas apagadas</span><span>Las variaciones están ocultas.</span>
       <button class="pbtn sec" id="hToggle" style="margin-left:auto">Mostrar las flechas</button>`
    : `<span>Las flechas comparan la primera y la última captura de la base
       (${M.capturas} capturas).</span>`;

  const todasC = todasCampanas();
  const cAct = todasC.filter(c => estadoCamp(c) === 'activa').length;
  const cFin = todasC.filter(c => estadoCamp(c) === 'fin').length;
  $('hKpis').innerHTML = [
    ['Creadores en la base', nf(M.n_personas), dg('a'), M.n_personas],
    ['Cuentas perfiladas',   nf(M.n_cuentas),  dg('b'), M.n_cuentas],
    ['Campañas activas',     nf(cAct),         null,    cAct],
    ['Campañas finalizadas', nf(cFin),         null,    cFin],
    ['Ya trabajaron con nosotros', nf(T.act),  dg('e'), T.act],
  ].map(([l,v,t,raw],i) => `<div class="hk" style="--i:${i}"><b>${v}</b><div class="lb">${esc(l)}</div>
    ${t && raw ? flecha(t) : `<span class="tr fl">${raw ? '' : 'sin dato aún'}</span>`}</div>`).join('');

  const porSeg = [...P].sort((a,b) => (b.seg||0)-(a.seg||0)).slice(0,6);
  const porEr  = [...P].filter(p => p.erOk && !p.er_decl).sort((a,b) => (b.er||0)-(a.er||0)).slice(0,6);
  const porEmv = [...P].filter(p => p.emv_hist).sort((a,b) => b.emv_hist-a.emv_hist).slice(0,6);
  const porCre = [...P].map(p => ({p, t: tend(p,'seg')})).filter(x => x.t)
    .sort((a,b) => b.t.v - a.t.v).slice(0,6);

  $('hTops').innerHTML = `
    <div class="hcard"><h4>Mayor alcance</h4><div class="de">Suma de seguidores de todas sus redes</div>
      ${porSeg.map((p,i) => fila(p, i, kf(p.seg), flecha(tend(p,'seg')))).join('')}</div>
    <div class="hcard"><h4>Mejor engagement</h4><div class="de">Solo cuentas con engagement confiable</div>
      ${porEr.map((p,i) => fila(p, i, pf(p.er), flecha(tend(p,'er')))).join('')}</div>
    <div class="hcard"><h4>Más EMV con nosotros</h4><div class="de">Generado en campañas reales</div>
      ${porEmv.length ? porEmv.map((p,i) => fila(p, i, clpk(p.emv_hist))).join('')
        : '<div class="vacia">Todavía ninguna campaña cargada con resultados.</div>'}</div>`;

  const porTramo = TR_ORD.map(k => [k, P.filter(p => p.tramo === k).length]);
  const maxT = Math.max(...porTramo.map(x => x[1]), 1);
  const porRed = Object.keys(RED).map(r => [r, P.filter(p => p.redes.includes(r)).length])
    .filter(x => x[1]).sort((a,b) => b[1]-a[1]);
  const maxR = Math.max(...porRed.map(x => x[1]), 1);
  const ciu = Object.entries(P.reduce((a,p) => { const c = p.ciudades?.[0]?.[0];
    if (c) a[c] = (a[c]||0)+1; return a; }, {})).sort((a,b) => b[1]-a[1]).slice(0,6);
  const maxC = Math.max(...ciu.map(x => x[1]), 1);

  // ---- bloque estratégico: dónde está la plata ----
  const EF = (M.eficiencia||[]).slice().sort((a,b) =>
    (b.emv/(b.seguidores||1)) - (a.emv/(a.seguidores||1)));
  const maxEfi = Math.max(...EF.map(x => x.emv/(x.seguidores||1)), 0.0001);
  const noPub = M.sin_publicar || 0;
  const ER2 = M.eficiencia_red || [];
  const maxRed = Math.max(...ER2.map(x => x.emv/(x.piezas||1)), 1);
  // Cuántas veces rinde más la primera categoría que la última. Si la última no generó EMV, el
  // cociente da Infinity, y si su EMV es negativo da negativo: en esos casos no hay comparación
  // que mostrar.
  const efVeces = EF.length >= 2
    ? (EF[0].emv/(EF[0].seguidores||1)) / (EF[EF.length-1].emv/(EF[EF.length-1].seguidores||1))
    : null;
  $('hDist').innerHTML = `
    <div class="hcard"><div class="chead"><h4>Dónde rinde mejor cada seguidor</h4>
      <span class="nfo" data-nfo="emvseg" role="button" tabindex="0" title="Cómo se calcula">?</span></div>
      <div class="de">EMV generado por seguidor, medido en las campañas cargadas</div>
      <div class="hbars">
        ${EF.length ? EF.map(x => { const v = x.emv/(x.seguidores||1); return `<div class="hbar">
          <span class="lb">${esc(TRAMO_LBL[x.tramo]||x.tramo)}</span>
          <span class="via"><i class="${v===maxEfi?'oscuro':''}" style="width:${v/maxEfi*100}%"></i></span>
          <span class="n">$${v.toLocaleString('es-CL',{maximumFractionDigits:2})}</span></div>`;
        }).join('') : '<p class="nota">Sin campañas cargadas todavía.</p>'}
        ${Number.isFinite(efVeces) && efVeces > 0 ? `<p class="nota" style="margin:12px 0 0">
          <b>${esc(TRAMO_LBL[EF[0].tramo]||EF[0].tramo)}</b> rinde
          <b>${efVeces.toLocaleString('es-CL',{maximumFractionDigits:1})}×</b> más EMV por seguidor que
          ${esc(TRAMO_LBL[EF[EF.length-1].tramo]||EF[EF.length-1].tramo)}. Por cada peso de
          audiencia, ahí conviene.</p>` : ''}
        <div style="height:14px"></div>
        <div class="de" style="padding:0 0 6px">EMV por pieza, por red</div>
        ${ER2.map(x => { const v = x.emv/(x.piezas||1); return `<div class="hbar">
          <span class="lb">${logo(x.red)} ${esc(RED[x.red]||x.red)}</span>
          <span class="via"><i style="width:${v/maxRed*100}%"></i></span>
          <span class="n">${clpk(v)}</span></div>`; }).join('')}
      </div></div>
    <div class="hcard noti"><div class="chead"><h4>Noticias de influencers</h4>
      <span class="nfo" data-nfo="noticias" role="button" tabindex="0" title="Para qué sirve">?</span></div>
      <div class="de">Lo que hay que saber antes de proponerle alguien a un cliente</div>
      <div id="hNoti"></div>
      <button class="pbtn sec chico" id="hNotiAdd" style="margin-top:12px">＋ Publicar una noticia</button>
      </div></div>`;
  pintarNoti();

  // ---- abajo: las plantillas, no una tabla ----
  pintarHCards();

  const tg = $('hBanner').querySelector('#hToggle');
  if (tg) tg.onclick = () => { DEMO_TR = !DEMO_TR;
    try { localStorage.setItem('radar_tend', DEMO_TR ? '1' : '0'); } catch(e) {}
    sfx('click'); pintarHome(); render(); };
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
  $('hCards').innerHTML = dest.map((p,i) =>
    `<div class="item" style="--i:${i}">${carta(p)}${badges(p)}</div>`).join('');
};
$('pieHome').innerHTML = `<b>Qué es esta pantalla.</b> El estado de la cartera de creadores en un
  vistazo: tamaño, quién rinde, quién ya trabajó con nosotros y cómo está repartida.
  <br><b>Sobre las flechas.</b> El motor guarda una captura de seguidores y engagement cada vez que
  se carga un export (tabla <code>snapshots_perfil</code>). Con dos capturas separadas en el tiempo,
  cada flecha es una variación medida. Hoy hay una sola, así que lo que ves es una demostración
  marcada como tal — no un dato.
  <br>Clic en cualquier fila abre su plantilla.`;


/* ================= NOTICIAS DE INFLUENCERS ================= */
// Lo que pasa afuera y no sale en ningún export: una funa, un hito, un cambio de agencia.
// Lo escribe el equipo. Se guarda en este navegador; cuando haya backend, se comparte.
const NOTI_TIPOS = {
  funa:  {l:'Funa', c:'bad',  d:'Está en problemas: hay que pensarlo dos veces'},
  hito:  {l:'La está rompiendo', c:'good', d:'Creció, se viralizó o firmó algo grande'},
  ojo:   {l:'Ojo con esto', c:'warn', d:'Algo que conviene revisar antes de proponerlo'},
  dato:  {l:'Dato', c:'', d:'Contexto útil: cambió de agencia, se mudó, cambió de rubro'},
};
const notiLeer = () => { try { return JSON.parse(localStorage.getItem('radar_noti') || '[]'); }
                         catch(e) { return []; } };
const notiGuardar = l => { try { localStorage.setItem('radar_noti', JSON.stringify(l)); } catch(e){} };
// Semilla: tres observaciones que salen de la propia base, para que el espacio no nazca vacío.
const notiAuto = () => {
  const out = [];
  const dudoso = P.filter(p => p.er != null && p.erOk === false)
    .sort((a,b) => (b.er||0)-(a.er||0))[0];
  if (dudoso) out.push({auto:1, tipo:'ojo', quien: dudoso.id, u: dudoso.u,
    tit: `Engagement de ${dudoso.u} fuera de rango`,
    txt: `Marca ${pf(dudoso.er)}, sobre el tope confiable de ${pf(CFG.er_tope,0)}. Suele pasar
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
        ${n.u ? `<button class="lnk" data-id="${esc(n.quien||'')}">@${esc(n.u)}</button>` : ''}
        <span class="fe">${esc(n.fecha || (n.auto ? 'de la base' : ''))}</span>
        ${n.auto ? '' : `<button class="x" data-notiq="${i}" title="Borrar">✕</button>`}
      </div>
      <b>${esc(n.tit)}</b>
      <p>${esc(n.txt)}</p>
    </div>`; }).join('')
    : '<p class="nota" style="margin:0">Todavía no hay noticias. Publica la primera.</p>';
};
const abrirNoti = () => {
  $('cmpbox').innerHTML = `
    <div class="nfotop"><div style="flex:1"><h3>Publicar una noticia</h3>
      <div class="de">Lo que pasa afuera y no sale en ningún export: una funa, un hito, un cambio
        de agencia. Queda visible para quien abra el Home.</div></div>
      <button class="cerrar" id="cmpX" aria-label="Cerrar">✕</button></div>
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
  $('cmpw').classList.add('on'); sfx('abrir');
  $('cmpX').onclick = $('ntCancelar').onclick = cerrarDuelo;
  $('ntGuardar').onclick = () => {
    const tit = $('nt_tit').value.trim();
    if (!tit) { $('ntAviso').innerHTML = '<b style="color:var(--bad)">Falta el titular.</b>'; return; }
    const u = $('nt_u').value.trim().replace(/^@/,'');
    const p = P.find(x => x.u === u);
    const l = notiLeer();
    l.unshift({tipo: $('nt_tipo').value, tit, txt: $('nt_txt').value.trim(),
      u: p ? p.u : (u || null), quien: p ? p.id : null,
      fecha: new Date().toLocaleDateString('es-CL')});
    notiGuardar(l); cerrarDuelo(); sfx('listo'); pintarNoti();
  };
};
document.body.addEventListener('click', e => {
  const q = e.target.closest('[data-notiq]');
  if (q) { const l = notiLeer(); l.splice(+q.dataset.notiq, 1); notiGuardar(l);
    sfx('menos'); pintarNoti(); return; }
  const a = e.target.closest('#hNotiAdd');
  if (a) { sfx('abrir'); abrirNoti(); }
});

/* ================= MATEMÁTICA ================= */
// Las métricas de alcance y engagement son LOG-normales, no normales: sobre los valores crudos
// la asimetría es +2,3 y una campana normal daría límites inferiores negativos. En logaritmos la
// asimetría cae a ~+0,2. Por eso todo se ajusta sobre log(x) y las bandas se multiplican y dividen.
const erf = x => {                       // Abramowitz & Stegun 7.1.26
  const sg = x < 0 ? -1 : 1; x = Math.abs(x);
  const t = 1/(1 + 0.3275911*x);
  const y = 1 - (((((1.061405429*t - 1.453152027)*t) + 1.421413741)*t - 0.284496736)*t
            + 0.254829592)*t*Math.exp(-x*x);
  return sg*y;
};
const Phi = z => 0.5*(1 + erf(z/Math.SQRT2));
const Z = {0.6:0.2533, 0.7:0.5244, 0.75:0.6745, 0.8:0.8416, 0.9:1.2816};  // z exactos
// mediana de un arreglo en cualquier orden (ordena una copia: el de quien llama no se toca);
// con n par promedia los dos del medio
const mediana = arr => {
  if (!arr.length) return null;
  const o = arr.slice().sort((a,b) => a-b), m = o.length/2;
  return o.length % 2 ? o[(o.length-1)/2] : (o[m-1] + o[m])/2;
};
const logStats = vals => {
  const v = vals.filter(x => x != null && x > 0);
  if (v.length < 3) return {n: v.length, corto: true, datos: v};
  const n = v.length;                      // acá n siempre es 3 o más: n-1 nunca es cero
  const lg = v.map(Math.log);
  const mu = lg.reduce((a,b)=>a+b,0)/n;
  const sc = lg.reduce((a,b)=>a+(b-mu)**2,0);
  // σ muestral: se divide por n-1 (corrección de Bessel). Lo que tenemos son muestras —las
  // piezas medidas de las campañas cargadas, pocas por categoría—, no el universo completo:
  // dividir por n subestimaba σ, y con σ chico las bandas quedaban angostas y el tarifario
  // pagaba de más.
  const sg = Math.sqrt(sc/(n-1)) || 1e-6;
  // La asimetría es un coeficiente de momentos y va con la σ poblacional: se lee contra
  // umbrales fijos ("muy sesgada", "acampanada") y no debe cambiar de definición con σ.
  const sgP = Math.sqrt(sc/n) || 1e-6;
  const asim = lg.reduce((a,b)=>a+((b-mu)/sgP)**3,0)/n;
  const cru = v.reduce((a,b)=>a+b,0)/n;
  const scc = v.reduce((a,b)=>a+(b-cru)**2,0);
  const sdc = Math.sqrt(scc/(n-1));
  const sdcP = Math.sqrt(scc/n);
  const asimCru = sdcP ? v.reduce((a,b)=>a+((b-cru)/sdcP)**3,0)/n : 0;
  return {n, mu, sg, gm:Math.exp(mu), gsd:Math.exp(sg), asim, asimCru,
          media:cru, sd:sdc, datos:v.slice().sort((a,b)=>a-b)};
};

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

const VARS = {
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
const TRAMOS_Q = ['Nano','Micro','Macro','Celebrity'];
const COLOR_Q = {Nano:'var(--q1)', Micro:'var(--q2)', Macro:'var(--q4)',
                 Celebrity:'var(--q5)'};
// La fuente ya no se elige: se deduce de la variable. Las de cuenta salen de toda la base;
// el alcance y el EMV solo existen para piezas publicadas, porque solo se reportan
// impresiones de las publicaciones que estuvieron dentro de una campaña nuestra.
const eF = () => VARS.base[$('eVar').value] ? 'base' : 'piezas';
const eV = () => VARS.base[$('eVar').value] || VARS.piezas[$('eVar').value] || VARS.base.er;
const N_BASE = {size: M.n_cuentas};   // cuentas perfiladas en la base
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
$('eCtrl').innerHTML = CTRL_HTML;
$('eTramo').innerHTML = '<option value="">Todas las categorías</option>' +
  TRAMOS_Q.map(t => `<option value="${t}">${TRAMO_LBL[t]}</option>`).join('');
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
$('ePreg').addEventListener('click', e => {
  const b = e.target.closest('[data-modo]'); if (!b) return;
  EST_MODO = b.dataset.modo; aplicarModo(); sfx('tick');
  // cada pregunta arranca con la variable que le sirve
  if (EST_MODO === 'promesa' || EST_MODO === 'precio') $('eVar').value = 'imp_seg';
  else if (!VARS.base[$('eVar').value]) $('eVar').value = 'er';
  pintarEst();
});

/* ================= GRÁFICO: eje FIJO, la montaña se mueve ================= */
// El eje se calcula sobre TODO el universo de la variable y no cambia al filtrar.
// Así, al pasar de Nano a Micro, la curva se desplaza y la diferencia se ve.
const ticksLog = (x0, x1, fmt) => {
  const base = [1e-4,2e-4,5e-4,1e-3,2e-3,5e-3,1e-2,2e-2,5e-2,.1,.25,.5,1,2,5,10,25,50,100,
                250,500,1e3,2500,5e3,1e4,25e3,5e4,1e5,25e4,5e5,1e6,25e5,5e6,1e7];
  const t = base.filter(v => Math.log(v) >= x0 && Math.log(v) <= x1);
  return t.length > 9 ? t.filter((_,i) => i % 2 === 0) : t;
};
let GRAF_N = 0;
const GRAF_PREV = {};   // guarda la curva anterior de cada gráfico para el fantasma
const grafico = ({series, x0, x1, fmt, marcas = [], alto = 300, histo = null, un = ''}) => {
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
const rangoPlot = ({filas, x0, x1, fmt, un = ''}) => {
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
const ajusteLineal = pts => {
  const n = pts.length;
  const mx = pts.reduce((a,p)=>a+p.lx,0)/n, my = pts.reduce((a,p)=>a+p.ly,0)/n;
  const sxy = pts.reduce((a,p)=>a+(p.lx-mx)*(p.ly-my),0);
  const sxx = pts.reduce((a,p)=>a+(p.lx-mx)**2,0) || 1e-9;
  const b = sxy/sxx, a0 = my - b*mx;
  const res = pts.map(p => p.ly - (a0 + b*p.lx));
  const sy = Math.sqrt(pts.reduce((s,p)=>s+(p.ly-my)**2,0)/n) || 1e-9;
  const sr = Math.sqrt(res.reduce((s,r)=>s+r*r,0)/n);
  return {a:a0, b, sr, r2: Math.max(0, 1 - sr*sr/(sy*sy)), n};
};
const dispersion = ({pts, fit, fmtX, fmtY, ticksX, ticksY}) => {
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
const engancharGraficos = cont => {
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

const teoriaHTML = (S, fmt) => `    <div class="teoria">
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

/* ---------- inventario de la cartera: qué tenemos para vender ---------- */
// Responde una pregunta comercial general, no de campaña: a quién podemos ofrecer y en qué estado
// está ese inventario. Una fila por categoría, con el desglose por red.
const inventarioHTML = () => {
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
    ${filas.map((f,i) => `<button class="invfila" data-invtramo="${f.t}" style="--i:${i}"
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
document.body.addEventListener('click', e => {
  const b = e.target.closest('[data-invtramo]');
  if (!b) return;
  F.tramo = new Set([b.dataset.invtramo]);
  document.querySelectorAll('.tag[data-t="tramo"]').forEach(t =>
    t.setAttribute('aria-pressed', String(t.dataset.v === b.dataset.invtramo)));
  PAG = 1; render(); sfx('nav'); irA('busca');
});

/* ================= SCOUTING: LA PROPUESTA PARA EL CLIENTE ================= */
// El brief entra arriba, la plataforma propone gente de la base ordenada por alcance por peso,
// y de ahí sale una propuesta imprimible. Todo el cálculo usa nuestros propios benchmarks.
let SC_SEL = [];            // ids elegidos, en orden
let SC_TRAMOS = new Set();
// El brief con el que se armó SC_SEL. Si el de la pantalla ya no es ese, la nota deja de
// desglosar una selección que no le corresponde y pide volver a proponer.
let SC_BRIEF = null;
const SC_KEY = 'radar_propuestas';
const scLeer = () => { try { return JSON.parse(localStorage.getItem(SC_KEY) || '[]'); }
                       catch(e) { return []; } };
const scGuardar = l => { try { localStorage.setItem(SC_KEY, JSON.stringify(l)); } catch(e){} };

const scBrief = () => ({
  cli: $('scCli').value.trim(), camp: $('scCamp').value.trim(),
  comuna: $('scComuna').value, nicho: $('scNicho').value, red: $('scRed').value,
  min: +$('scMin').value || 0, pres: +$('scPres').value || 0,
  pz: Math.max(1, +$('scPz').value || 1), soloDesp: $('scSoloDesp').checked,
  tramos: [...SC_TRAMOS],
});
// dos briefs son el mismo si piden lo mismo: las categorías son un Set, así que van ordenadas
const scClave = B2 => JSON.stringify({...B2, tramos: [...B2.tramos].sort()});
// lo que se le paga a un creador: su tarifa declarada, o el costo por creador de Ajustes
const scCosto = p => (p.contacto?.tarifa || CFG.costo_creador || 0);
const scAlcance = p => alcEsp(p) || 0;
const scEmv = (p, pz) => scAlcance(p) * pz * CFG.emv_imp;

const scCandidatos = B2 => P.filter(p => {
  if (B2.min && (p.seg || 0) < B2.min) return false;
  if (B2.tramos.length && !B2.tramos.includes(p.tramo)) return false;
  if (B2.comuna && p.comuna !== B2.comuna) return false;
  if (B2.nicho && (p.contacto?.nicho || '') !== B2.nicho) return false;
  if (B2.red && !p.redes.includes(B2.red)) return false;
  if (B2.soloDesp && !p.ficha_envio) return false;
  return true;
});
const SC_TOPE = 40;          // techo de la propuesta
const SC_TOPE_CANJE = 12;    // lista corta y trabajable: el canje nunca pasa de acá
const scProponer = () => {
  const B2 = scBrief();
  const cand = scCandidatos(B2);
  // alcance con la ventaja de siempre: a favor de quien ya se puede despachar y de quien tiene
  // métricas medidas. Alcance y alcance por peso son escalas distintas (miles contra centésimas)
  // y no se pueden ordenar juntas: mezclarlas dejaba a los que cobran siempre al final.
  const puntaje = p => scAlcance(p) * (p.ficha_envio ? 1.15 : 1) * (p.sc ? 1 : 1.1);
  const porPeso = p => puntaje(p) / scCosto(p);
  SC_SEL = [];
  let gasto = 0;
  if (B2.pres > 0) {
    // con presupuesto, el que cobra compite por alcance por peso y se le llena hasta agotarlo
    const pagados = cand.filter(p => scCosto(p) > 0).sort((a,b) => porPeso(b) - porPeso(a));
    for (const p of pagados) {
      const c = scCosto(p) * B2.pz;
      if (gasto + c > B2.pres) continue;
      gasto += c; SC_SEL.push(p.id);
      if (SC_SEL.length >= SC_TOPE) break;
    }
    // el de costo 0 no gasta nada, así que compite por alcance y entra por cupo: sin tope
    // llenaría la propuesta gratis y el presupuesto no se gastaría en nadie.
    const canje = cand.filter(p => scCosto(p) <= 0).sort((a,b) => puntaje(b) - puntaje(a));
    for (const p of canje.slice(0, SC_TOPE_CANJE)) {
      if (SC_SEL.length >= SC_TOPE) break;
      SC_SEL.push(p.id);
    }
  } else {
    // canje puro: todos compiten por alcance y la tarifa declarada no penaliza a nadie
    for (const p of [...cand].sort((a,b) => puntaje(b) - puntaje(a))) {
      SC_SEL.push(p.id);
      if (SC_SEL.length >= SC_TOPE_CANJE) break;
    }
  }
  SC_BRIEF = scClave(B2);
  scNotaDe(B2);
  scPintar(); sfx('listo');
};
// La nota de arriba se arma con el brief que se le pasa y no con el que quedó de la vez
// anterior: al abrir una propuesta guardada los conteos tienen que ser los suyos.
// Cuántos entran y de qué tipo lo escribe scPintar en #scDesglose (ver ahí).
const scNotaDe = B2 => {
  const cand = scCandidatos(B2);
  const sinFicha = cand.filter(p => !p.ficha_envio).length;
  const nPagados = SC_SEL.map(id => PID.get(id))
    .filter(p => p && scCosto(p) > 0).length;
  // con presupuesto y ningún pagado, se dice por qué: o no alcanza, o nadie tiene tarifa
  const porQueNinguno = !cand.some(p => scCosto(p) > 0)
    ? ' Ninguno de los que calzan tiene tarifa cargada.'
    : ' El presupuesto no alcanza para ninguna tarifa.';
  $('scNota').innerHTML = `Calzan <b>${nf(cand.length)}</b> creadores con este brief.
    <span id="scDesglose"></span>${B2.pres > 0 && !nPagados ? porQueNinguno : ''}
    ${sinFicha ? `<br><b>${nf(sinFicha)}</b> de los que calzan no tienen
         ficha de envío: se pueden proponer, pero no despachar hoy.` : ''}`;
};
const scPintar = () => {
  const B2 = scBrief();
  const ps = SC_SEL.map(id => PID.get(id)).filter(Boolean);
  // El desglose de la nota sale de lo elegido ahora y no de lo que se propuso: después de
  // agregar o quitar a mano tiene que seguir diciendo lo mismo que los KPIs. Solo está mientras
  // la nota es la de la última propuesta; guardar o limpiar la reemplazan. Y si el brief de la
  // pantalla ya no es el que armó la selección, no hay nada que desglosar: se pide proponer de
  // nuevo en vez de mezclar los datos de dos momentos.
  const desglose = $('scDesglose');
  if (desglose && SC_BRIEF && scClave(B2) !== SC_BRIEF) {
    desglose.textContent = ' Cambiaste el brief: vuelve a proponer.';
  } else if (desglose) {
    const nPag = ps.filter(p => scCosto(p) > 0).length;
    const gasto = ps.reduce((a,p) => a + scCosto(p)*B2.pz, 0);
    desglose.innerHTML = B2.pres > 0
      ? `Con ${clp(B2.pres)} de presupuesto entran <b>${ps.length}</b>:
         <b>${nPag}</b> ${nPag === 1 ? 'pagado' : 'pagados'}${nPag ? ` por ${clp(gasto)}` : ''}
         y <b>${ps.length - nPag}</b> por canje.`
      : `Sin presupuesto declarado se propone una lista corta de <b>${ps.length}</b>; para
         llenar por plata, pon el presupuesto y la tarifa de cada uno.`;
  }
  $('scKpis').classList.toggle('oculto', !ps.length);
  if (!ps.length) {
    $('scSalida').innerHTML = `<div class="vacia">Llena el brief y aprieta
      <b>Proponer creadores</b>.</div>`;
    return;
  }
  const alc = ps.reduce((a,p) => a + scAlcance(p)*B2.pz, 0);
  const emv = ps.reduce((a,p) => a + scEmv(p, B2.pz), 0);
  const cost = ps.reduce((a,p) => a + scCosto(p)*B2.pz, 0);
  const seg = ps.reduce((a,p) => a + (p.seg||0), 0);
  $('scKpis').innerHTML = [
    [nf(ps.length), 'creadores en la propuesta', ''],
    [kf(seg), 'seguidores sumados', ''],
    [kf(alc), 'alcance esperado', `${B2.pz} ${B2.pz===1?'pieza':'piezas'} por creador`],
    [clpk(emv), 'EMV esperado', ''],
    [cost ? clpk(cost) : 'canje', 'costo', cost ? `${p0(cost/(B2.pres||cost))} del presupuesto` : 'sin tarifas cargadas'],
    [cost ? '×'+(emv/cost).toLocaleString('es-CL',{maximumFractionDigits:1}) : '—', 'retorno en EMV', ''],
  ].map(([v,l,s2],i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>
      ${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`).join('');

  $('scH2').textContent = `${ps.length} elegidos · clic en el nombre para ver su plantilla`;
  $('scSalida').innerHTML = `<div class="tablaw"><table class="lst"><thead><tr>
      <th>Creador</th><th>Categoría</th><th class="r">Seguidores</th>
      <th class="r">Alcance esperado</th><th class="r">EMV esperado</th><th class="r">Costo</th>
      <th>Envío</th><th></th></tr></thead><tbody>
    ${ps.map((p,i) => `<tr style="--i:${Math.min(i,12)}">
      <td><button class="lnk" data-id="${esc(p.id)}"><b>${esc(p.u)}</b></button>
        ${p.nom ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(p.nom)}</span>`:''}</td>
      <td><span class="trchip ${p.tier}">${esc(p.tramo)}</span></td>
      <td class="r">${nf(p.seg)}</td>
      <td class="r">${kf(scAlcance(p)*B2.pz)}</td>
      <td class="r">${clpk(scEmv(p, B2.pz))}</td>
      <td class="r">${scCosto(p) ? clp(scCosto(p)*B2.pz) : '—'}</td>
      <td>${p.ficha_envio ? '<span class="e g">listo</span>' : '<span class="e w">falta ficha</span>'}</td>
      <td><button class="addb quitar" data-scq="${esc(p.id)}" title="Sacar de la propuesta">−</button></td>
    </tr>`).join('')}</tbody></table></div>
    <div class="campos" style="margin:16px 0 0">
      <label style="min-width:280px"><span class="eyebrow">Agregar a mano</span>
        <input id="scAdd" list="scLista" placeholder="@usuario" autocomplete="off">
        <datalist id="scLista"></datalist></label>
    </div>
    <p class="nota" id="scAviso" style="margin:10px 0 0"></p>`;
  const inp = $('scAdd');
  // Dos personas distintas pueden tener el mismo usuario —el alta manual no se funde con la
  // base—, así que cuando eso pasa la opción del datalist se distingue con su red, sus
  // seguidores y, si es el caso, que es un alta manual, y acá se anota a quién corresponde esa
  // etiqueta. Solo entran las etiquetas largas: el usuario pelado se resuelve buscando en P, y
  // así no se confunden. El mapa no se vacía al repintar porque elegir una opción también
  // dispara input, y ahí se perdería la etiqueta recién ofrecida.
  const opciones = new Map();
  const aviso = html => { $('scAviso').innerHTML = html; };
  const pintarLista = ps => {
    // se cuenta con la misma clave con que busca agregar: "ana" y "ANA" son el mismo usuario
    const veces = {};
    ps.forEach(p => { const k = sinAc(p.u); veces[k] = (veces[k] || 0) + 1; });
    $('scLista').innerHTML = ps.map(p => {
      if (veces[sinAc(p.u)] < 2) return `<option value="${esc(p.u)}">`;
      let et = `${p.u} · ${p.redes.map(r => RED[r] || r).join(' + ')} · ${kf(p.seg || 0)}`
        + (p.manual ? ' · alta manual' : '');
      while (opciones.has(et) && opciones.get(et) !== p.id) et += ' ·';
      opciones.set(et, p.id);
      return `<option value="${esc(et)}">`;
    }).join('');
  };
  // mientras se escribe solo se sugiere: "ana" camino a "ana_m" no puede meter a nadie
  inp.addEventListener('input', () => {
    aviso('');
    const t = inp.value.trim();
    if (opciones.has(t)) return;   // acaba de elegir una opción: no se le deshace la lista
    const q = sinAc(t.replace(/^@/,''));
    pintarLista(!q ? [] : P.filter(p => sinAc(p.u).includes(q)).slice(0,20));
  });
  // se agrega al confirmar: con Enter, o con el change que dispara elegir del datalist
  const agregar = () => {
    const t = inp.value.trim();
    if (!t) return;
    const elegido = opciones.has(t) ? PID.get(opciones.get(t)) : null;
    const hall = elegido ? [elegido] : P.filter(x => sinAc(x.u) === sinAc(t.replace(/^@/,'')));
    if (!hall.length) { aviso(`No hay nadie con el usuario <b>${esc(t)}</b>.`); return; }
    if (hall.length > 1) {
      pintarLista(hall);
      aviso(`<b>${esc(hall[0].u)}</b> está <b>repetido</b>: hay ${hall.length} creadores con ese
        usuario. Elige cuál en la lista de sugerencias.`);
      return;
    }
    const p = hall[0];
    inp.value = '';
    if (SC_SEL.includes(p.id)) { aviso(`<b>${esc(p.u)}</b> ya estaba en la propuesta.`); return; }
    SC_SEL.push(p.id); sfx('mas'); scPintar();
  };
  // change también salta al salir del campo, y eso no es confirmar: el clic afuera metería lo
  // que iba escrito, y el repintado se comería el clic en el "−" de una fila. Al elegir del
  // datalist el foco sigue en el campo; al salir, no.
  inp.addEventListener('change', () => { if (document.activeElement === inp) agregar(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } });
};
const scTexto = () => {
  const B2 = scBrief();
  const ps = SC_SEL.map(id => PID.get(id)).filter(Boolean);
  const alc = ps.reduce((a,p) => a + scAlcance(p)*B2.pz, 0);
  const emv = ps.reduce((a,p) => a + scEmv(p, B2.pz), 0);
  return [`PROPUESTA DE INFLUENCERS — ${B2.cli || 'cliente'}${B2.camp ? ' · '+B2.camp : ''}`,
    `${ps.length} creadores · ${kf(alc)} de alcance esperado · ${clp(emv)} de EMV esperado`,
    `Von-Raab · ${new Date().toLocaleDateString('es-CL')}`, '',
    ...ps.map((p,i) => [
      `${i+1}. @${p.u}${p.nom ? ' — '+p.nom : ''}`,
      `   ${TRAMO_LBL[p.tramo]} · ${nf(p.seg)} seguidores · ${p.redes.map(r=>RED[r]).join(' + ')}`,
      `   Engagement ${pf(p.er)}${p.er_decl ? ' (declarado)' : ''}${p.muj != null ? ' · '+p0(p.muj)+' mujeres' : ''}${p.comuna ? ' · '+p.comuna : ''}`,
      `   Alcance esperado ${kf(scAlcance(p)*B2.pz)} · EMV esperado ${clp(scEmv(p, B2.pz))}`,
      p.contacto?.nicho ? `   Contenido: ${p.contacto.nicho}` : '',
      persDe(p.id).length ? `   Personalidad: ${persDe(p.id).join(', ')}` : '',
      p.cuentas.filter(c=>c.link).map(c=>'   '+c.link).join('\n'),
    ].filter(Boolean).join('\n')),
    '', `Alcance y EMV proyectados con los benchmarks medidos por la agencia: ${p0(CFG.imp_seg_INSTA)} de los seguidores por pieza en Instagram, ${p0(CFG.imp_seg_TIK_TOK)} en TikTok, y ${clp(CFG.emv_imp)} de EMV por impresión.`,
  ].join('\n');
};
const scVerPropuesta = () => {
  const B2 = scBrief();
  const ps = SC_SEL.map(id => PID.get(id)).filter(Boolean);
  if (!ps.length) { $('scNota').innerHTML = '<b>Primero arma la lista.</b>'; return; }
  const alc = ps.reduce((a,p) => a + scAlcance(p)*B2.pz, 0);
  const emv = ps.reduce((a,p) => a + scEmv(p, B2.pz), 0);
  $('propBox').innerHTML = `
    <div class="propbarra">
      <button class="pbtn" id="propImp">Imprimir o guardar como PDF</button>
      <button class="pbtn sec" id="propX">Volver</button>
    </div>
    <div class="prop">
      <div class="prophoja portada">
        <div class="propmarca"><span class="vr">VR</span><span>Von-Raab</span></div>
        <h1>Propuesta de influencers</h1>
        <p class="cli">${esc(B2.cli || 'Cliente')}${B2.camp ? ' · '+esc(B2.camp) : ''}</p>
        <div class="proptot">
          <div><b>${nf(ps.length)}</b><span>creadores</span></div>
          <div><b>${kf(ps.reduce((a,p)=>a+(p.seg||0),0))}</b><span>seguidores sumados</span></div>
          <div><b>${kf(alc)}</b><span>alcance esperado</span></div>
          <div><b>${clpk(emv)}</b><span>EMV esperado</span></div>
        </div>
        <p class="propnota">Alcance y EMV proyectados con los números que la agencia midió en sus
          propias campañas: ${p0(CFG.imp_seg_INSTA)} de los seguidores por pieza en Instagram,
          ${p0(CFG.imp_seg_TIK_TOK)} en TikTok, y ${clp(CFG.emv_imp)} de EMV por impresión.
          ${B2.pz} ${B2.pz===1?'pieza':'piezas'} por creador.</p>
        <p class="propfecha">${new Date().toLocaleDateString('es-CL',{day:'numeric',month:'long',year:'numeric'})}</p>
      </div>
      ${ps.map((p,i) => `<div class="prophoja">
        <div class="propcab"><span class="pn">${i+1}</span>
          <div><h2>@${esc(p.u)}</h2>
            ${p.nom ? `<p class="real">${esc(p.nom)}</p>` : ''}</div>
          <span class="trchip ${p.tier}">${esc(TRAMO_LBL[p.tramo]||'')}</span></div>
        <div class="propcuerpo">
          <div class="propfoto">${p.foto ? `<img src="${esc(p.foto)}" alt="">`
            : `<span class="ini">${esc(p.ini)}</span>`}</div>
          <div class="propdatos">
            <div class="pd"><b>${nf(p.seg)}</b><span>seguidores</span></div>
            <div class="pd"><b>${pf(p.er)}${p.er_decl?'*':''}</b><span>engagement</span></div>
            <div class="pd"><b>${p.muj != null ? p0(p.muj) : '—'}</b><span>mujeres</span></div>
            <div class="pd"><b>${p.edad_top ? esc(p.edad_top) : '—'}</b><span>edad principal</span></div>
            <div class="pd"><b>${kf(scAlcance(p)*B2.pz)}</b><span>alcance esperado</span></div>
            <div class="pd"><b>${clpk(scEmv(p, B2.pz))}</b><span>EMV esperado</span></div>
          </div>
        </div>
        <div class="propetq">
          ${p.redes.map(r => `<span class="e">${esc(RED[r]||r)}</span>`).join('')}
          ${p.comuna ? `<span class="e">${esc(p.comuna)}</span>` : ''}
          ${p.contacto?.nicho ? `<span class="e">${esc(p.contacto.nicho)}</span>` : ''}
          ${persDe(p.id).map(x => `<span class="e">${esc(x)}</span>`).join('')}
          ${p.activado ? '<span class="e g">ya trabajó con nosotros</span>' : ''}
        </div>
        ${(p.marcas||[]).length ? `<p class="propmarcas"><b>Ya publicó con:</b>
          ${p.marcas.slice(0,8).map(m => esc(m.marca)).join(' · ')}</p>` : ''}
        <p class="proplinks">${p.cuentas.filter(c=>c.link)
          .map(c => `<a href="${esc(urlSegura(c.link))}">${esc(c.link)}</a>`).join('<br>')}</p>
      </div>`).join('')}
    </div>`;
  $('propw').classList.add('on'); sfx('abrir');
  $('propX').onclick = () => { $('propw').classList.remove('on'); sfx('cerrar'); };
  $('propImp').onclick = () => window.print();
};
const scPintarBrief = () => {
  const cuenta = campo => {
    const t = {};
    P.forEach(p => { const v = campo(p); if (v) t[v] = (t[v]||0)+1; });
    return Object.entries(t).sort((a,b) => b[1]-a[1]);
  };
  if (!$('scComuna').dataset.listo) {
    $('scComuna').innerHTML = '<option value="">Cualquiera</option>' +
      cuenta(p => p.comuna).map(([k,n2]) => `<option value="${esc(k)}">${esc(k)} (${n2})</option>`).join('');
    $('scNicho').innerHTML = '<option value="">Cualquiera</option>' +
      cuenta(p => p.contacto?.nicho).map(([k,n2]) => `<option value="${esc(k)}">${esc(k)} (${n2})</option>`).join('');
    $('scTramos').innerHTML = '<span class="eyebrow" style="align-self:center">Categorías</span>' +
      TRAMO_ORDEN.map(t => `<button class="tag" data-sctramo="${t}" aria-pressed="false"
        >${esc(TRAMO_LBL[t])}</button>`).join('');
    $('scComuna').dataset.listo = '1';
  }
  $('pieScout').innerHTML = `<b>Cómo elige la plataforma.</b> Siempre da una ventaja a quien ya se
    puede despachar y a quien tiene métricas medidas. Si la campaña es <b>canje</b> —sin presupuesto
    declarado— ordena a todos por <b>alcance esperado</b> y propone los ${SC_TOPE_CANJE} primeros;
    tener tarifa cargada no penaliza. Si hay <b>presupuesto</b>, los que cobran se ordenan por
    <b>alcance esperado por peso</b> y se llena hasta agotarlo, y los que salen en canje entran
    aparte, por alcance y hasta ${SC_TOPE_CANJE}: no gastan presupuesto, pero tampoco se quedan con
    toda la propuesta.
    <br>El costo de cada creador es su <b>tarifa declarada</b> si la tiene; si no, el
    <b>costo por creador</b> de Ajustes (${clp(CFG.costo_creador) === '—' ? 'hoy en cero' : clp(CFG.costo_creador)}).
    Por eso vale la pena cargar tarifas: sin ellas la propuesta no puede optimizar por plata.
    <br>La propuesta se imprime a PDF o se copia como texto para pegarla en la plantilla de la
    agencia. Generar el <b>.pptx</b> directamente es lo que sigue.`;
};

/* ================= EL PANEL DEL "?" ================= */
let EST_ST = null;
const zDe = (v, S) => (Math.log(v) - S.mu)/S.sg;
const filasTabla = (cols, filas) => `<div class="filastab"><table>
  <thead><tr>${cols.map(c => `<th${c[1]?' class="r"':''}>${esc(c[0])}</th>`).join('')}</tr></thead>
  <tbody>${filas.map(f => `<tr>${f.map((v,i) =>
    `<td${cols[i][1]?' class="r"':''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

const NFO = {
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
  $('nfobox').innerHTML = `<div class="nfotop">
      <div><h3>${esc(D.tit)}</h3><div class="de">${esc(D.de)}</div></div>
      <button class="cerrar" id="nfoX" aria-label="Cerrar">✕</button></div>
    <div class="nfobody">${D.body}</div>`;
  $('nfow').classList.add('on'); sfx('abrir');
  $('nfobox').scrollTop = 0;
  $('nfobox').querySelector('#nfoX').onclick = cerrarNfo;
  const bc = $('nfobox').querySelector('#nfoCopiar');
  if (bc && D.copiar) bc.onclick = async () => {
    try { await navigator.clipboard.writeText(D.copiar());
      bc.textContent = '✓ Copiadas'; setTimeout(() => bc.textContent = 'Copiar las filas', 1600);
    } catch(e) { bc.textContent = 'No se pudo copiar'; }
  };
};
const cerrarNfo = () => { $('nfow').classList.remove('on'); sfx('cerrar'); };
$('nfow').addEventListener('click', e => { if (e.target.id === 'nfow') cerrarNfo(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('nfow').classList.contains('on')) cerrarNfo(); });
document.body.addEventListener('click', e => {
  const n = e.target.closest('[data-nfo]');
  if (n) { e.stopPropagation(); abrirNfo(n.dataset.nfo); }
});

/* ================= LA VISTA ================= */
const pintarEst = () => {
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
  const porTramo = TRAMOS_Q.map(t => {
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
  const tarifas = TRAMOS_Q.map(t => ({t, r: tarifa(t)}));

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
['eVar','eRed','eTramo','eSeg','ePz','eCosto','eConf'].forEach(id =>
  $(id).addEventListener('input', pintarEstPronto));
pintarVars();
aplicarModo();

/* ================= CAMPAÑAS ================= */
const CPS_KEY = 'radar_campanas';
const cpsLeer = () => { try { return JSON.parse(localStorage.getItem(CPS_KEY) || '[]'); }
                        catch(e) { return []; } };
const cpsGuardar = l => { try { localStorage.setItem(CPS_KEY, JSON.stringify(l)); } catch(e){} };
// La fecha de hoy real: las campañas que se arman en el Radar nacen hoy y pasan a finalizadas
// cuando corresponde. M.generado queda solo para el texto "última carga".
const HOY = hoyISO();
const estadoCamp = c => c.tipo === 'pool_scouting' ? 'pool'
  : (c.hasta && c.hasta < HOY) ? 'fin' : 'activa';
const EST_LBL = {activa:'Activa', fin:'Finalizada', pool:'Pool de scouting'};
let cpsFiltro = '';
const todasCampanas = () => [
  ...M.campanas.map(c => ({...c, origen:'base'})),
  ...cpsLeer().map(c => ({...c, origen:'radar'})),
];
const pintarCamps = () => {
  const todas = todasCampanas();
  const act = todas.filter(c => estadoCamp(c) === 'activa').length;
  const fin = todas.filter(c => estadoCamp(c) === 'fin').length;
  $('cpsSub').textContent = `${act} ${act===1?'activa':'activas'} · ${fin} ${fin===1?'finalizada':'finalizadas'} · ` +
    `${todas.filter(c => estadoCamp(c)==='pool').length} pools · ${todas.length} en total`;
  $('cpsFiltros').innerHTML = [['','Todas'],['activa','Activas'],['fin','Finalizadas'],['pool','Pools']]
    .map(([v,l]) => `<button class="tag" aria-pressed="${cpsFiltro===v}" data-f="${v}">${l}</button>`).join('');
  $('cpsFiltros').querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    cpsFiltro = b.dataset.f; pintarCamps(); });
  const ver = todas.filter(c => !cpsFiltro || estadoCamp(c) === cpsFiltro);
  $('cpsLista').innerHTML = ver.length ? ver.map((c,i) => {
    const e = estadoCamp(c);
    const num = (b,l) => `<div><b>${b}</b><span>${l}</span></div>`;
    return `<div class="cpcard" data-camp="${esc(c.id)}" style="--i:${i}">
      <div class="cpizq">
        <span class="cpest ${e}">${EST_LBL[e]}</span>
        ${c.origen === 'radar' ? '<span class="cpest pool">armada en el Radar</span>' : ''}
        <h3>${esc(c.nombre)}</h3>
        <div class="meta">${c.cliente ? esc(c.cliente)+' · ' : ''}${
          c.desde ? esc(c.desde)+' al '+esc(c.hasta||'—') : 'sin periodo declarado'}${
          c.redes ? ' · '+esc(c.redes) : ''}</div>
      </div>
      <div class="cpnums">
        ${num(nf(c.influencers), 'creadores')}
        ${num(c.activos != null ? nf(c.activos) : '—', 'publicaron')}
        ${num(c.piezas ? nf(c.piezas) : '—', 'piezas')}
        ${num(c.impresiones ? kf(c.impresiones) : '—', 'impresiones')}
        ${num(c.emv ? clpk(c.emv) : '—', 'EMV')}
      </div></div>`;
  }).join('') : '<div class="vacia">No hay campañas con ese filtro.</div>';
  $('cpsLista').querySelectorAll('[data-camp]').forEach(el => el.onclick = () => {
    const c = todas.find(x => x.id === el.dataset.camp);
    if (c && c.tipo === 'campana' && c.piezas) { irA('rep'); setTimeout(() => repCampana(c.id), 60); }
    else irA('busca');
  });
};
$('bNueva').onclick = () => irA('camp');
$('bVolverCamps').onclick = () => irA('camps');

/* ================= REPORTES ================= */
const REPS = [
  ['cli','Reporte de campaña','Totales, activación, top creadores y mejores piezas de una campaña cargada. Es la versión rápida para mandar al cliente.'],
  ['car','Reporte de cartera','Estado de la base: cuántos creadores, qué categorías, quién rinde, qué fichas faltan. Para uso interno.'],
  ['cos','Costos y eficiencia','Dónde rinde mejor cada peso: EMV por seguidor por categoría, activación y lo que se pierde con quien no publica.'],
];
$('repCards').innerHTML = REPS.map(([k,t,d]) => `<div class="repcard">
  <h4>${esc(t)}</h4><p>${esc(d)}</p>
  ${k === 'cli' ? `<select id="repSel" style="margin-bottom:8px">${
      M.campanas.filter(c => c.tipo === 'campana' && c.piezas)
        .map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')
      || '<option value="">sin campañas con resultados</option>'}</select>` : ''}
  <button class="pbtn" data-rep="${k}">Generar</button></div>`).join('');

const docHead = (t, sub) => `<h2>${esc(t)}</h2><div class="sub">${esc(sub)}</div>`;
const docBtns = () => `<div style="display:flex;gap:8px;margin-top:26px;flex-wrap:wrap">
  <button class="pbtn sec" onclick="window.print()">Imprimir / PDF</button></div>`;
const tabla = (cols, filas) => `<div style="overflow-x:auto"><table class="htab">
  <thead><tr>${cols.map(c => `<th${c[1]?' class="r"':''}>${esc(c[0])}</th>`).join('')}</tr></thead>
  <tbody>${filas.map(f => `<tr>${f.map((v,i) => `<td${cols[i][1]?' class="r"':''}>${v}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>`;

const repCampana = id => {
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

const repCartera = () => {
  const T = homeTot();
  const porTramo = TR_ORD.map(k => [k, P.filter(p => p.tramo === k)]);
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

const repCostos = () => {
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
$('repCards').querySelectorAll('[data-rep]').forEach(b => b.onclick = async () => {
  await cargar([['Armando el reporte','con lo que hay en la base'],
                ['Cruzando campañas y creadores','']], () => {
    if (b.dataset.rep === 'cli') repCampana(($('repSel')||{}).value);
    if (b.dataset.rep === 'car') repCartera();
    if (b.dataset.rep === 'cos') repCostos();
  });
  $('repSalida').scrollIntoView({behavior:'smooth', block:'start'});
});

/* ================= FÓRMULAS EDITABLES ================= */
// Las fórmulas se guardan como texto y se evalúan con un intérprete restringido:
// solo números, paréntesis, operadores, las variables declaradas y unas pocas funciones.
// Cualquier otra cosa se rechaza antes de evaluar.
const FORM_DEF = {
  impresiones: {lbl:'Impresiones esperadas de una cuenta',
    expr:'seguidores * alcance * piezas',
    vars:{seguidores:'los seguidores de esa cuenta', alcance:'el alcance por pieza de su red',
          piezas:'piezas comprometidas'},
    ej:{seguidores:50000, alcance:0.23, piezas:1}, fmt:nf, un:'impresiones'},
  emv: {lbl:'EMV bruto',
    expr:'impresiones * emv_imp',
    vars:{impresiones:'las impresiones calculadas arriba', emv_imp:'EMV por impresión (config)'},
    ej:{impresiones:11500, emv_imp:48.4867}, fmt:clp, un:'CLP'},
  emv_esperado: {lbl:'EMV esperado',
    expr:'emv * activacion',
    vars:{emv:'el EMV bruto', activacion:'tasa de activación (config)'},
    ej:{emv:557597, activacion:0.5185}, fmt:clp, un:'CLP'},
  costo_total: {lbl:'Costo total de la campaña',
    expr:'(costo_creador + costo_producto) * creadores',
    vars:{costo_creador:'costo por creador (config)', costo_producto:'costo del producto (config)',
          creadores:'cuántos creadores se invitan'},
    ej:{costo_creador:80000, costo_producto:15000, creadores:10}, fmt:clp, un:'CLP'},
  roi: {lbl:'Retorno en EMV',
    expr:'emv_esperado / costo_total',
    vars:{emv_esperado:'el EMV esperado', costo_total:'el costo total'},
    ej:{emv_esperado:2891832, costo_total:950000},
    fmt:v => v.toLocaleString('es-CL',{maximumFractionDigits:2})+'x', un:'veces'},
  cpm: {lbl:'Costo por mil impresiones',
    expr:'costo_total / impresiones * 1000',
    vars:{costo_total:'el costo total', impresiones:'las impresiones esperadas'},
    ej:{costo_total:950000, impresiones:115000}, fmt:clp, un:'CLP'},
};
const FUNCS = ['min','max','abs','sqrt','pow','log','round','floor','ceil'];
const formLeer = () => { try { return JSON.parse(localStorage.getItem('radar_form') || '{}'); }
                         catch(e) { return {}; } };
let FORM = {};
Object.keys(FORM_DEF).forEach(k => FORM[k] = (formLeer()[k] ?? FORM_DEF[k].expr));
const formGuardar = () => { try { localStorage.setItem('radar_form', JSON.stringify(FORM)); } catch(e){} };

const formEval = (k, vals) => {
  const expr = FORM[k] ?? FORM_DEF[k].expr;
  if (!/^[\sA-Za-z_0-9+\-*/().,%]*$/.test(expr)) throw new Error('hay caracteres no permitidos');
  const ids = [...new Set(expr.match(/[A-Za-z_][A-Za-z_0-9]*/g) || [])];
  const ok = Object.keys(vals).concat(FUNCS);
  const malo = ids.find(i => !ok.includes(i));
  if (malo) throw new Error(`no conozco la variable "${malo}"`);
  const f = new Function(...Object.keys(vals),
    'const {min,max,abs,sqrt,pow,log,round,floor,ceil}=Math; return (' + expr + ');');
  const r = f(...Object.values(vals));
  if (typeof r !== 'number' || !isFinite(r)) throw new Error('el resultado no es un número');
  return r;
};
// evalúa con tolerancia: si la fórmula está mal, usa la original y avisa en consola
const formCalc = (k, vals) => {
  try { return formEval(k, vals); }
  catch(e) { const g = FORM[k]; FORM[k] = FORM_DEF[k].expr;
    try { return formEval(k, vals); } finally { FORM[k] = g; } }
};

/* ================= CONFIGURACIÓN ================= */
const pintarCfg = () => {
  $('cfgSalida').innerHTML = `<div class="cfgrid">
    ${Object.keys(CFG_DEF).map(k => {
      const [lbl, un, de] = CFG_META[k];
      const pct = CFG_PCT.has(k);
      const val = pct ? (CFG[k]*100).toLocaleString('es-CL',{maximumFractionDigits:2})
                      : (CFG[k] ?? 0).toLocaleString('es-CL',{maximumFractionDigits:4});
      const cambiado = Math.abs((CFG[k]??0) - (CFG_DEF[k]??0)) > 1e-9;
      return `<div class="cfitem ${cambiado?'cambiado':''}">
        <label for="cfg_${k}">${esc(lbl)}</label>
        <div class="de">${esc(de)}</div>
        <div class="fila">
          <input id="cfg_${k}" data-cfg="${k}" value="${esc(val)}" inputmode="decimal">
          <span class="un">${pct ? '%' : esc(un)}</span>
        </div>
        <div class="orig">Valor de referencia: <b>${pct
          ? (CFG_DEF[k]*100).toLocaleString('es-CL',{maximumFractionDigits:2})+'%'
          : esc(String(CFG_DEF[k]))}</b>${cambiado ? ' · <b>modificado</b>' : ''}</div>
      </div>`;
    }).join('')}
  </div>
  <div style="display:flex;gap:8px;margin-top:20px;flex-wrap:wrap">
    <button class="pbtn" id="cfgSave">Guardar y aplicar</button>
    <button class="pbtn sec" id="cfgReset">Volver a los valores medidos</button>
  </div>

  <div class="titfila" style="padding:38px 0 14px">
    <div><h2 style="font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:26px;
      margin:0;text-transform:uppercase;letter-spacing:.02em">Fórmulas</h2>
      <p class="tit2">Acá se edita <b>cómo</b> se calcula, no solo con qué números. Escribe la
        fórmula con los nombres de variable que aparecen bajo cada campo.</p></div>
  </div>
  <div class="cfgrid">
    ${Object.entries(FORM_DEF).map(([k,F]) => {
      const expr = FORM[k];
      const cambiada = expr !== F.expr;
      let prev = '', err = '';
      try { prev = F.fmt(formEval(k, F.ej)); }
      catch(e) { err = e.message; }
      return `<div class="cfitem ${cambiada?'cambiado':''} ${err?'malo':''}">
        <label for="f_${k}">${esc(F.lbl)}</label>
        <div class="de">Variables: ${Object.entries(F.vars).map(([v,d]) =>
          `<code class="vchip" title="${esc(d)}">${v}</code>`).join(' ')}</div>
        <div class="fila"><input id="f_${k}" data-form="${k}" value="${esc(expr)}"
          spellcheck="false"></div>
        <div class="orig">${err
          ? `<span class="ferr">✕ ${esc(err)}</span>`
          : `Con el ejemplo ${Object.entries(F.ej).map(([v,n]) =>
              `${v}=${typeof n === 'number' ? n.toLocaleString('es-CL',{maximumFractionDigits:4}) : n}`).join(', ')}
             → <b>${esc(prev)}</b> ${esc(F.un)}`}
          ${cambiada ? ` · <b>modificada</b> (original: <code>${esc(F.expr)}</code>)` : ''}</div>
      </div>`;
    }).join('')}
  </div>
  <div style="display:flex;gap:8px;margin-top:20px;flex-wrap:wrap">
    <button class="pbtn" id="formSave">Guardar fórmulas</button>
    <button class="pbtn sec" id="formReset">Volver a las fórmulas originales</button>
  </div>
  <p class="nota" style="margin:16px 0 0;max-width:70ch">
    <b>Qué se puede escribir.</b> Números, las variables listadas, los operadores
    <code>+ - * / ( )</code> y las funciones <code>min max abs sqrt pow log round floor ceil</code>.
    Cualquier otra cosa se rechaza antes de calcular — no se ejecuta código arbitrario.
    <br><b>Si una fórmula queda mal escrita</b>, el campo se marca en rojo y el sistema sigue usando
    la original hasta que la corrijas. Nunca deja de calcular.</p>`;
  $('cfgSalida').querySelectorAll('[data-form]').forEach(el => {
    el.addEventListener('input', () => { FORM[el.dataset.form] = el.value; });
  });
  $('formSave').onclick = async () => {
    $('cfgSalida').querySelectorAll('[data-form]').forEach(el => FORM[el.dataset.form] = el.value);
    await cargar([['Guardando las fórmulas','se aplican a proyecciones y reportes'],
                  ['Verificando que calculen','']], () => { formGuardar(); pintarCfg(); });
  };
  $('formReset').onclick = () => {
    Object.keys(FORM_DEF).forEach(k => FORM[k] = FORM_DEF[k].expr);
    formGuardar(); sfx('click'); pintarCfg();
  };
  $('cfgSave').onclick = async () => {
    $('cfgSalida').querySelectorAll('[data-cfg]').forEach(el => {
      const k = el.dataset.cfg;
      let v = numCL(el.value);
      if (!isFinite(v)) return;
      v = CFG_PCT.has(k) ? v/100 : v;
      if (!cfgEnRango(k, v)) return;            // un valor absurdo no se guarda
      CFG[k] = v;
    });
    await cargar([['Aplicando los valores nuevos','proyecciones, reportes y estadística'],
                  ['Recalculando','']], () => {
      cfgGuardar(); recalcER(); invalidarCachesER();
      pintarCfg(); render(); pintarHome();
    });
  };
  $('cfgReset').onclick = () => { CFG = Object.assign({}, CFG_DEF); cfgGuardar(); recalcER();
    invalidarCachesER(); pintarCfg(); render(); pintarHome(); };
};
$('pieCfg').innerHTML = `<b>Qué es "valor de referencia".</b> Es el número que sale medido de las
  campañas cargadas — no una suposición. Si lo cambias, el campo queda marcado en amarillo para que
  se sepa que ahí hay una decisión humana y no un dato.
  <br><b>Se guarda en este navegador.</b> No viaja al archivo ni a la base: cada persona del equipo
  puede tener sus propios supuestos sin pisarle los del resto. Si quieren un valor común para todos,
  se fija en <code>datos_web.py</code> y queda en el archivo.
  <br><b>Los porcentajes se escriben como número:</b> 49 para 49%.
  <br><b>El sonido</b> se prende con el altavoz de la barra de arriba. Está sintetizado en el
  navegador — no hay archivos de audio — y también se recuerda acá.`;
$('pieRep').innerHTML = `<b>De dónde sale cada reporte.</b> El de campaña lee la campaña cargada en
  la base. El de cartera lee el estado actual de los ${nf(M.n_personas)} creadores. El de costos usa
  las constantes de Configuración de valores.
  <br><b>Se imprimen a PDF</b> con el botón de abajo de cada reporte: el navegador guarda solo el
  documento, sin el menú ni los formularios.`;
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
$('pieCamps').innerHTML = `<b>Estado.</b> Una campaña está <b>activa</b> si su periodo de tracking
  todavía no terminó, y <b>finalizada</b> si ya pasó. Los <b>pools</b> son exports sin publicaciones:
  listas de candidatos, no campañas ejecutadas.
  <br>Clic en una campaña finalizada con resultados abre su reporte.`;

/* ================= USO, AUDITORÍA, DESPACHO Y SCOUTING ================= */
// Registro de uso local: sin login no hay forma de saber quién es quién, así que se mide el
// uso de ESTE navegador. Cuando haya cuentas, este mismo objeto pasa a guardarse por persona.
const usoLeer = () => { try { return JSON.parse(localStorage.getItem('radar_uso') || 'null'); }
                        catch(e) { return null; } };
const USO = usoLeer() || {desde: hoyISO(), sesiones: 0,
  vistas: {}, fichas: 0, busquedas: 0, duelos: 0, campanas: 0, altas: 0, seg: 0};
USO.sesiones = (USO.sesiones || 0) + 1;
USO.ultima = hoyISO();
const usoGuardar = () => { try { localStorage.setItem('radar_uso', JSON.stringify(USO)); } catch(e){} };
// Solo cuenta si la pestaña está a la vista: una dejada abierta de fondo no es tiempo de uso.
const sumarTiempoDeUso = () => {
  if (document.visibilityState !== 'visible') return;
  USO.seg = (USO.seg || 0) + 30; usoGuardar();
};
setInterval(sumarTiempoDeUso, 30000);
usoGuardar();

const bar = (lbl, v, tot, flojo) => `<div class="barfila">
  <span>${esc(lbl)}</span>
  <span class="via"><i class="${flojo ? 'flojo' : ''}" style="--w:${Math.min(100, tot ? v/tot*100 : 0)}%"></i></span>
  <span class="n">${nf(v)} · ${tot ? Math.round(v/tot*100) : 0}%</span></div>`;

/* ---------------- despacho ---------------- */
const DESP = M.despachos || {filas: [], n: 0};
const pintarDesp = () => {
  const D = DESP;
  $('despKpis').innerHTML = [
    [nf(D.n), 'envíos cargados', ''],
    [nf(D.bultos), 'bultos', ''],
    [nf(D.cruzados), 'cruzados con la base', D.n ? Math.round(D.cruzados/D.n*100)+'% del total' : ''],
    [nf((D.por_comuna||[]).length), 'comunas distintas', (D.por_comuna||[])[0] ? 'la que más: '+D.por_comuna[0][0] : ''],
  ].map(([v,l,s2],i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>
      ${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`).join('');

  const maxC = Math.max(...(D.por_comuna||[]).map(x=>x[1]), 1);
  const maxP = Math.max(...(D.por_producto||[]).map(x=>x[1]), 1);
  $('despCols').innerHTML = `
    <div class="hcard"><h4>A qué comunas despachamos</h4>
      <div class="de">Concentración logística: dónde vive la gente a la que le mandamos producto</div>
      ${(D.por_comuna||[]).map(([c,n2]) => bar(c, n2, maxC)).join('')}</div>
    <div class="hcard"><h4>Qué producto sale</h4>
      <div class="de">Tal como viene escrito en la planilla del courier</div>
      ${(D.por_producto||[]).map(([c,n2]) => bar(c.length>34 ? c.slice(0,33)+'…' : c, n2, maxP)).join('')}</div>`;

  const hojas = [...new Set(D.filas.map(f => f.hoja))];
  const comunas = [...new Set(D.filas.map(f => f.comuna).filter(Boolean))].sort();
  if (!$('despHoja').dataset.listo) {
    $('despHoja').innerHTML = '<option value="">Todas</option>' +
      hojas.map(h => `<option>${esc(h)}</option>`).join('');
    $('despComuna').innerHTML = '<option value="">Todas</option>' +
      comunas.map(h => `<option>${esc(h)}</option>`).join('');
    $('despHoja').dataset.listo = '1';
    ['despQ','despHoja','despComuna'].forEach(id => $(id).addEventListener('input', despTabla));
  }
  $('despDe').innerHTML = `${nf(D.n)} filas de ${ (D.archivos||[]).length } planillas ·
    <b>${nf(D.cruzados)}</b> personas reconocidas en la base
    ${D.rut_malos ? `· <b>${D.rut_malos}</b> con RUT que no valida` : ''}`;
  despTabla();
  $('pieDesp').innerHTML = `<b>De dónde sale esto.</b> Son las planillas de despacho que la
    agencia le entrega al courier: ${(D.archivos||[]).map(esc).join(' · ')}.
    <br>El cruce con la base se hace por <b>RUT</b> y, si no hay, por nombre exacto. Por eso
    ${nf(D.n - D.cruzados)} filas todavía figuran como personas sueltas: o no tienen RUT en la
    planilla, o su nombre está escrito distinto que en la base.
    <br><b>Lo que falta para que esto sea seguimiento de verdad:</b> el estado del envío, la fecha
    de entrega y el número de seguimiento del courier. Con eso la plataforma puede cerrar el
    círculo y avisar quién recibió producto y no publicó.`;
};
const despTabla = () => {
  const q = sinAc($('despQ').value.trim()), h = $('despHoja').value, c = $('despComuna').value;
  const r = DESP.filas.filter(f =>
    (!h || f.hoja === h) && (!c || f.comuna === c) &&
    (!q || sinAc([f.nombre, f.comuna, f.producto, f.lote].join(' ')).includes(q)));
  $('despBody').innerHTML = r.slice(0, 120).map((f,i) => `<tr style="--i:${Math.min(i,12)}">
    <td><b>${esc(f.nombre||'—')}</b>${f.lote ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(f.lote)}</span>`:''}</td>
    <td>${esc(f.comuna||'—')}</td>
    <td style="font-size:12px;color:var(--ink2)">${esc(f.producto||'—')}</td>
    <td class="r">${nf(f.bultos)}</td>
    <td style="font-size:12px;color:var(--ink3)">${esc(f.hoja||'')}</td>
    <td>${f.metaid || f.handle
      ? `<span class="e g">${esc(f.handle || 'sí')}</span>`
      : '<span class="e">no reconocida</span>'}</td></tr>`).join('');
  $('despDe').dataset.n = r.length;
  const cab = $('despDe');
  // El encabezado se reemplaza mientras hay filtro, así que la primera vez se guarda el texto
  // de pintarDesp para poder devolverlo cuando el filtro se limpia.
  if (cab) {
    if (cab.dataset.orig === undefined) cab.dataset.orig = cab.innerHTML;
    cab.innerHTML = (q || h || c)
      ? `${nf(r.length)} filas con este filtro
         ${r.length > 120 ? '· mostrando las primeras 120' : ''}`
      : cab.dataset.orig;
  }
};

/* ---------------- auditoría ---------------- */
const EQUIPO_DEF = [
  {n:'Dirección', rol:'Dueño de la cuenta', acceso:'Total'},
  {n:'Equipo de campañas', rol:'Arma campañas y reportes', acceso:'Total menos ajustes'},
  {n:'Scouting', rol:'Carga y completa fichas', acceso:'Creadores y despacho'},
];
const equipoLeer = () => { try { return JSON.parse(localStorage.getItem('radar_equipo')) || EQUIPO_DEF; }
                           catch(e) { return EQUIPO_DEF; } };
let EQUIPO = equipoLeer();
const pintarAudit = () => {
  const conFicha = P.filter(p => p.ficha_envio).length;
  const conTel = P.filter(p => p.contacto?.telefono).length;
  const conMet = M.n_medidos || 0;
  const act = P.filter(p => p.activado).length;
  $('audKpis').innerHTML = [
    [nf(P.length), 'creadores en la base', `${nf(conMet)} con métricas medidas`],
    [nf(conFicha), 'listos para despachar', `${Math.round(conFicha/P.length*100)}% de la base`],
    [nf(EQUIPO.length), 'perfiles con acceso', 'definidos a mano'],
    [nf(USO.sesiones), 'sesiones en este equipo', `desde ${esc(USO.desde)}`],
  ].map(([v,l,s2],i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>
      ${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`).join('');

  $('audCols').innerHTML = `
    <div class="hcard"><h4>Quién tiene acceso</h4>
      <div class="de">Hasta que haya login por persona, esta lista se mantiene a mano</div>
      <table class="lst" style="margin-top:6px"><thead><tr><th>Perfil</th><th>Qué hace</th>
        <th>Alcance</th><th></th></tr></thead><tbody>
      ${EQUIPO.map((e,i) => `<tr><td><b>${esc(e.n)}</b></td>
        <td style="font-size:12.5px;color:var(--ink2)">${esc(e.rol)}</td>
        <td><span class="e">${esc(e.acceso)}</span></td>
        <td><button class="pbtn sec chico" data-quitaeq="${i}">Quitar</button></td></tr>`).join('')}
      </tbody></table>
      <div class="campos" style="margin-top:10px">
        <label><span class="eyebrow">Perfil</span><input id="eqN" placeholder="Nombre o rol"></label>
        <label><span class="eyebrow">Qué hace</span><input id="eqR" placeholder="Arma campañas"></label>
        <label><span class="eyebrow">Alcance</span><input id="eqA" placeholder="Total"></label>
      </div>
      <button class="pbtn" id="eqAdd" style="margin-top:10px">Agregar acceso</button></div>
    <div class="hcard"><h4>De dónde vienen los datos</h4>
      <div class="de">Cada archivo que entró a la base, con lo que aportó</div>
      <table class="lst" style="margin-top:6px"><thead><tr><th>Archivo</th><th>Tipo</th>
        <th>Cargado</th></tr></thead><tbody>
      ${(M.fuentes||[]).map(f => `<tr><td style="font-size:12.5px"><b>${esc(f.archivo)}</b></td>
        <td style="font-size:12px;color:var(--ink2)">${esc(f.tipo||'')}</td>
        <td style="font-size:12px;color:var(--ink3)">${esc(f.fecha_carga||'')}</td></tr>`).join('')}
      </tbody></table></div>`;

  const T = P.length || 1;
  $('audSalud').innerHTML =
    bar('Con métricas medidas', conMet, T, conMet/T < .3) +
    bar('Con teléfono', conTel, T, conTel/T < .3) +
    bar('Con RUT', P.filter(p => p.contacto?.rut).length, T, true) +
    bar('Con dirección', P.filter(p => p.contacto?.direccion).length, T, true) +
    bar('Ficha de envío completa', conFicha, T, conFicha/T < .3) +
    bar('Ya trabajó con nosotros', act, T) +
    bar('Con nicho declarado', P.filter(p => p.contacto?.nicho).length, T) +
    `<p class="nota" style="margin:14px 0 0"><b>Lo que hay que atacar.</b> La base tiene
     ${nf(P.length)} creadores pero solo <b>${nf(conFicha)}</b> se pueden despachar hoy. Completar
     RUT, teléfono y dirección de los que ya trabajaron con nosotros es el trabajo con mejor
     retorno: son gente que ya dijo que sí.</p>`;

  const mins = Math.round((USO.seg||0)/60);
  const vistas = Object.entries(USO.vistas||{}).sort((a,b)=>b[1]-a[1]);
  const maxV = Math.max(...vistas.map(x=>x[1]), 1);
  $('audUso').innerHTML = `
    <div class="cifras3" style="margin-bottom:14px">
      <div class="cf"><b>${nf(USO.sesiones)}</b><span>sesiones</span></div>
      <div class="cf"><b>${mins < 60 ? mins+' min' : (mins/60).toFixed(1)+' h'}</b><span>tiempo de uso</span></div>
      <div class="cf"><b>${nf(USO.fichas)}</b><span>plantillas abiertas</span></div>
      <div class="cf"><b>${nf(USO.busquedas)}</b><span>búsquedas</span></div>
      <div class="cf"><b>${nf(USO.duelos)}</b><span>duelos comparados</span></div>
      <div class="cf"><b>${nf(USO.campanas)}</b><span>campañas creadas</span></div>
      <div class="cf"><b>${nf(USO.altas)}</b><span>creadores agregados a mano</span></div>
    </div>
    ${vistas.length ? vistas.map(([k,n2]) => bar(VISTA_LBL[k] || k, n2, maxV)).join('')
      : '<p class="nota">Todavía no hay navegación registrada en esta sesión.</p>'}`;
  $('pieAudit').innerHTML = `<b>Para qué sirve esta zona.</b> Dos cosas distintas: medir la
    <b>salud de la base</b> —qué está completo y qué falta, que es trabajo de equipo— y medir el
    <b>uso de la plataforma</b> —si la herramienta se usa o se abandonó.
    <br>El uso se registra en este navegador. No hay login todavía, así que no distingue personas:
    cuando lo haya, cada quien tendrá su propio registro y esta tabla se llena sola.`;
  $('eqAdd').onclick = () => {
    const n = $('eqN').value.trim(); if (!n) return;
    EQUIPO = [...EQUIPO, {n, rol: $('eqR').value.trim() || '—', acceso: $('eqA').value.trim() || 'Total'}];
    try { localStorage.setItem('radar_equipo', JSON.stringify(EQUIPO)); } catch(e){}
    sfx('mas'); pintarAudit();
  };
};
const VISTA_LBL = {home:'Home', busca:'Creadores', camps:'Campañas', camp:'Armar campaña',
  aud:'Audiencia', rep:'Reportes', est:'Estadística', cfg:'Ajustes', scout:'Scouting',
  desp:'Despacho', audit:'Auditoría'};
document.body.addEventListener('click', e => {
  const pb = e.target.closest('[data-pers]');
  if (pb) { persToggle(pb.dataset.pers, pb.dataset.v);
    const on = persDe(pb.dataset.pers).includes(pb.dataset.v);
    pb.classList.toggle('on', on); pb.setAttribute('aria-pressed', String(on));
    sfx('tick'); render(); return; }
  const b = e.target.closest('[data-quitaeq]');
  if (!b) return;
  EQUIPO = EQUIPO.filter((_,i) => i !== +b.dataset.quitaeq);
  try { localStorage.setItem('radar_equipo', JSON.stringify(EQUIPO)); } catch(err){}
  sfx('menos'); pintarAudit();
});

/* ---------------- scouting ---------------- */
const pintarScout = () => { scPintarBrief(); scPintar(); };

/* Las poses de Kal.AI (KAL) viven en src/ui/kal.js. */

/* ---------- los números grandes suben en vez de aparecer ---------- */
// Medio segundo, una sola vez por render. Solo si el valor es numérico y no hay reduced-motion.
const CUENTA_RE = /^([^\d-]*)(-?[\d.,]+)([^\d]*)$/;
const animarNumeros = cont => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  cont.querySelectorAll('.kpi b, .cf b, .st b').forEach(el => {
    const m = CUENTA_RE.exec(el.textContent.trim());
    if (!m) return;
    const crudo = m[2].replace(/\./g,'').replace(',','.');
    const fin = parseFloat(crudo);
    if (!isFinite(fin) || Math.abs(fin) < 2) return;
    const dec = (m[2].split(',')[1] || '').length;
    const t0 = performance.now(), dur = 480;
    const paso = t => {
      const k = Math.min(1, (t - t0)/dur);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = m[1] + (fin*e).toLocaleString('es-CL',
        {minimumFractionDigits:dec, maximumFractionDigits:dec}) + m[3];
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
};

/* ================= GLOSARIO DE MÉTRICAS ================= */
// Una entrada por número que la plataforma muestra: qué es, cómo se calcula, de dónde sale el
// dato y qué cuidado hay que tener. Si alguien discute una cifra, se abre acá y se termina.
const GLOSARIO = [
  {n:'Seguidores totales', g:'tamaño',
   f:'Suma de los seguidores de <b>todas</b> las cuentas de la persona.',
   d:'De la medición de cada cuenta, o de la columna Followers de la planilla.',
   ojo:'No es alcance. Es cuánta gente lo sigue, no cuánta ve una publicación.'},
  {n:'Categoría', g:'tamaño',
   f:'Se decide por los seguidores totales: <b>Nano</b> hasta 10 mil · <b>Micro</b> 10 mil a 100 mil · <b>Macro</b> 100 mil a 1 millón · <b>Celebrity</b> sobre 1 millón.',
   d:'Los cortes son los de la agencia, verificados contra la planilla maestra.',
   ojo:'Una persona con dos cuentas puede subir de categoría por la suma, aunque ninguna cuenta sola llegue.'},
  {n:'Engagement rate medido', g:'rendimiento',
   f:'<code>(likes + comentarios) ÷ alcance</code> de cada publicación, promediado y ponderado por seguidores cuando hay varias cuentas.',
   d:'De las publicaciones que estuvieron bajo seguimiento nuestro.',
   ojo:'Es un <i>blended rate</i>: cuando una pieza se viraliza el alcance supera a los seguidores y el número se dispara. Sobre {TOPE} se marca y no encabeza rankings.'},
  {n:'Engagement declarado', g:'rendimiento',
   f:'Se toma tal cual viene en la columna Engagement de la planilla de scouting.',
   d:'Lo declara quien armó la lista, no lo medimos nosotros.',
   ojo:'No entra en ninguna estadística. Hay valores imposibles en la fuente, así que se lee como referencia y nada más.'},
  {n:'Likes y comentarios promedio', g:'rendimiento',
   f:'Promedio por publicación de la cuenta, ponderado por seguidores si hay varias.',
   d:'De la medición de cada cuenta.',
   ojo:'En la plantilla también aparecen por cada mil seguidores, que es la forma justa de comparar tamaños distintos.'},
  {n:'Audiencia femenina y Chile', g:'audiencia',
   f:'Porcentaje de la audiencia, ponderado por seguidores entre las cuentas de la persona.',
   d:'De la composición de audiencia medida.',
   ojo:'Solo existe para los perfiles medidos. Los de scouting van en blanco.'},
  {n:'Alcance esperado por pieza', g:'proyección',
   f:'<code>seguidores de cada red × alcance por pieza de esa red</code>, sumado.',
   d:'El alcance por pieza sale de nuestras campañas: {IG} de los seguidores en Instagram y {TT} en TikTok.',
   ojo:'Es una expectativa, no una promesa. Se puede cambiar arriba y todo se recalcula.'},
  {n:'EMV', g:'plata',
   f:'<code>impresiones × {EMVIMP}</code>.',
   d:'Ese valor por impresión salió constante en las {NP} piezas que tenemos medidas.',
   ojo:'EMV es valor equivalente en publicidad, no plata que entra a la caja. Sirve para comparar, no para facturar.'},
  {n:'EMV por seguidor', g:'plata',
   f:'<code>EMV generado ÷ seguidores de quienes participaron</code>, por categoría.',
   d:'De las campañas cargadas.',
   ojo:'Responde "cuánto rinde cada seguidor que contrato". Por eso un nano le gana a un celebrity aunque genere menos EMV total.'},
  {n:'Impresiones por seguidor', g:'proyección',
   f:'<code>impresiones de la pieza ÷ seguidores de la cuenta</code>.',
   d:'Una fila por publicación medida.',
   ojo:'Es la variable con la que se arma la campana: es lo único incierto, porque el EMV por impresión es constante.'},
  {n:'Tasa de activación', g:'operación',
   f:'<code>perfiles que publicaron ÷ perfiles invitados</code>.',
   d:'De las campañas cargadas: hoy {ACT}.',
   ojo:'Es la palanca más barata que tiene la agencia: subirla no cuesta plata, cuesta elegir mejor y hacer seguimiento.'},
  {n:'Rinde vs lo esperado para su tamaño', g:'rendimiento',
   f:'Se ajusta una recta entre <code>ln(seguidores)</code> y <code>ln(engagement)</code> de toda la base medida, y se divide el engagement real por el que esa recta predice.',
   d:'Las cuentas medidas con engagement confiable.',
   ojo:'×1 es "rinde lo normal para su tamaño". Es el indicador que decide el duelo, porque no premia al más grande.'},
  {n:'Centro y factor de dispersión', g:'estadística',
   f:'Se toma el <b>logaritmo</b> de los datos, se calculan su media (μ) y su desviación (σ), y se vuelve: centro = <code>e^μ</code>, factor = <code>e^σ</code>.',
   d:'El corte de datos que estés mirando en Estadística.',
   ojo:'Se usa el logaritmo porque los datos están torcidos a la derecha: una media normal daría un límite inferior negativo, que es imposible.'},
  {n:'68% del universo', g:'estadística',
   f:'<code>centro ÷ factor</code> hasta <code>centro × factor</code>. En logaritmos es μ±1σ.',
   d:'El mismo corte.',
   ojo:'En escala logarítmica las bandas se multiplican y se dividen, no se suman y se restan.'},
  {n:'Tarifario sugerido', g:'plata',
   f:'Se invierte la distribución: <code>alcance = e^(μ − z·σ)</code> con la z de la confianza elegida, y ese alcance se pasa a pesos con el EMV por impresión.',
   d:'Las piezas medidas de esa categoría.',
   ojo:'Subir la confianza baja el precio máximo. Eso es el precio de la certeza, no un error.'},
  {n:'Punto de equilibrio', g:'plata',
   f:'<code>costo ÷ (seguidores × piezas × {EMVIMP})</code>: el alcance mínimo, sobre los seguidores, para que el EMV cubra lo pagado.',
   d:'Lo que escribas como costo, más el benchmark.',
   ojo:'El percentil que aparece al lado es, directamente, la probabilidad de no recuperar el costo.'},
  {n:'Retorno esperado (ROI en EMV)', g:'plata',
   f:'<code>EMV esperado ÷ costo</code>.',
   d:'Proyección con el benchmark y el costo que escribas.',
   ojo:'Está en EMV, no en ventas. Un ×3 en EMV no es un ×3 en facturación.'},
  {n:'Ficha de envío lista', g:'operación',
   f:'Tiene <b>RUT y dirección</b> cargados.',
   d:'De la planilla de scouting o de lo que complete el equipo.',
   ojo:'Es el número que decide si podemos despachar sin escribirle a la persona. Hoy es el cuello de botella real.'},
];
const gloPintar = () => {
  const q = sinAc(($('gloQ')?.value || '').trim());
  const T = {tope: pf(CFG.er_tope,0), ig: p0(CFG.imp_seg_INSTA), tt: p0(CFG.imp_seg_TIK_TOK),
    emvimp: clp(CFG.emv_imp), np: B.n_posts, act: p0(CFG.activacion)};
  const rell = t => t.replace('{TOPE}', T.tope).replace('{IG}', T.ig).replace('{TT}', T.tt)
    .replace(/\{EMVIMP\}/g, T.emvimp).replace('{NP}', T.np).replace('{ACT}', T.act);
  const ver = GLOSARIO.filter(g => !q ||
    sinAc([g.n, g.g, g.f, g.d, g.ojo].join(' ')).includes(q));
  $('gloSalida').innerHTML = ver.length ? `<div class="glo">
    ${ver.map((g,i) => `<div class="gloit" style="--i:${Math.min(i,10)}">
      <div class="glocab"><b>${esc(g.n)}</b><span class="e">${esc(g.g)}</span></div>
      <div class="glof">${rell(g.f)}</div>
      <div class="glod"><span>De dónde sale</span>${rell(g.d)}</div>
      <div class="gloojo"><span>Ojo</span>${rell(g.ojo)}</div>
    </div>`).join('')}</div>`
    : '<p class="nota" style="margin:8px 0 0">Ninguna métrica calza con eso.</p>';
};

/* ================= NAVEGACIÓN ================= */
let navegando = false;
const irA = async (v, quien) => {
  if (navegando) return;
  navegando = true;
  try {
  // Cambiar de pestaña no carga nada: el dato ya está en memoria. Antes había un loader de 0,9 a
  // 1,5 s por cambio, y con cinco personas navegando todo el día eran minutos de espera diarios.
  const VISTAS = [['home','navHome','vHome'],['camps','navCamps','vCamps'],
    ['camp','navCamps','vCamp'],['busca','navBusca','vBusca'],['aud','navAud','vAud'],
    ['rep','navRep','vRep'],['est','navEst','vEst'],['cfg','navMas','vCfg'],
    ['scout','navScout','vScout'],['desp','navMas','vDesp'],['audit','navMas','vAudit']];
  VISTAS.forEach(([k,,vw]) => $(vw).classList.toggle('oculto', k !== v));
  ['navHome','navCamps','navBusca','navScout','navAud','navRep','navEst','navMas'].forEach(nb => {
    const mio = VISTAS.filter(x => x[1] === nb).some(x => x[0] === v);
    $(nb).setAttribute('aria-selected', String(mio));
  });

  $('bLista').classList.toggle('oculto', v !== 'busca');
  $('masw').classList.toggle('oculto', v !== 'busca');
  window.scrollTo({top:0, behavior:'instant'});
  if (v === 'home')  pintarHome();
  if (v === 'camps') pintarCamps();
  if (v === 'camp')  { pintarSug(); pintarSel(); }
  if (v === 'est')   pintarEst();
  if (v === 'cfg')   { pintarCfg(); gloPintar(); }
  if (v === 'desp')  pintarDesp();
  if (v === 'audit') pintarAudit();
  if (v === 'scout') pintarScout();
  USO.vistas = USO.vistas || {}; USO.vistas[v] = (USO.vistas[v] || 0) + 1; usoGuardar();
  const cont = document.querySelector('#vHome:not(.oculto), #vDesp:not(.oculto), #vAudit:not(.oculto), #vEst:not(.oculto), #vCamp:not(.oculto)');
  if (cont) setTimeout(() => animarNumeros(cont), 60);
  if (v === 'aud') {
    if (quien) { A_ID = quien.id; aRellenarRedes(quien); }
    pkPintarBtn(); aInforme(); pintarPieAud();
  }
  } catch (err) { console.error('Error al abrir la vista', v, err); }
  finally { navegando = false; }
};
const navSfx = f => () => { sfx('nav'); f(); };
$('navHome').onclick  = navSfx(() => irA('home'));
$('navCamps').onclick = navSfx(() => irA('camps'));
$('navBusca').onclick = navSfx(() => irA('busca'));

$('navRep').onclick   = navSfx(() => irA('rep'));
$('navEst').onclick   = navSfx(() => irA('est'));
$('navScout').onclick = navSfx(() => irA('scout'));
$('navAud').onclick   = navSfx(() => irA('aud'));
// el menú "Más" agrupa lo secundario y las preferencias
const cerrarMas = () => { $('menuMas').classList.remove('on');
  $('navMas').setAttribute('aria-expanded','false'); };
$('navMas').onclick = e => { e.stopPropagation();
  const on = !$('menuMas').classList.contains('on');
  $('menuMas').classList.toggle('on', on);
  $('navMas').setAttribute('aria-expanded', String(on));
  sfx(on ? 'nav' : 'click'); };
document.addEventListener('click', e => {
  if (!e.target.closest('#menuMas') && !e.target.closest('#navMas')) cerrarMas(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarMas(); });
$('menuMas').addEventListener('click', e => {
  const b = e.target.closest('[data-ir]');
  if (!b) return;
  cerrarMas(); sfx('nav'); irA(b.dataset.ir);
});

/* ================= EXPORTAR MIS DATOS =================
   Todo lo que el equipo trabaja —ediciones de la plantilla, altas a mano, campañas, propuestas de
   scouting, análisis de audiencia— vive en el localStorage del navegador, y el localStorage está
   atado al dominio desde el que se abre el Radar. El día que el Radar cambie de dirección ese
   trabajo no viaja solo: acá sale en un JSON versionado para volver a entrarlo del otro lado. */
const EXP_FORMATO = 'radar-datos-locales';
const EXP_VERSION = 1;
// Lo único que no viaja: las preferencias de este aparato. El tema, el sonido y la entrada son de
// quien está sentado acá, no del trabajo, y cada navegador las vuelve a elegir.
const EXP_DISPOSITIVO = ['radar_tema', 'radar_son', 'radar_intro', 'radar_intro_modo'];

// Las claves de trabajo que hay guardadas ahora mismo. La regla es el prefijo y no una lista
// escrita a mano: así entran solas las dinámicas (radar_aud_<id>|<red>) y las que se agreguen
// después, que es justo lo que no hay que olvidarse de exportar.
const expClaves = () => {
  try { return Object.keys(localStorage)
    .filter(k => k.startsWith('radar_') && !EXP_DISPOSITIVO.includes(k)).sort(); }
  catch(e) { return []; }
};

// El valor va crudo, el string tal cual como está guardado: nada de JSON.parse acá. Si una clave
// quedó corrupta se exporta corrupta igual —perderla sería peor— y del otro lado se decide.
const expPaquete = () => {
  const claves = {};
  expClaves().forEach(k => {
    try { const v = localStorage.getItem(k); if (v !== null) claves[k] = v; } catch(e) {}
  });
  return {formato: EXP_FORMATO, version: EXP_VERSION, exportado: new Date().toISOString(), claves};
};
const expTexto = () => JSON.stringify(expPaquete(), null, 2);
const expArchivo = () => `radar-mis-datos-${hoyISO()}.json`;

// Cuántas cosas hay de cada tipo, para mostrarlo antes de exportar. Lo que no se puede leer cuenta
// cero —el resumen es orientativo—, pero igual viaja entero en el paquete.
const expCuenta = (k, vacio) => {
  try { const v = JSON.parse(localStorage.getItem(k) || vacio);
        return v && typeof v === 'object' ? Object.keys(v).length : 0; }
  catch(e) { return 0; }
};
const expResumen = () => ({
  ediciones:  expCuenta('radar_edits', '{}'),
  altas:      expCuenta('radar_manuales', '[]'),
  campanas:   expCuenta('radar_campanas', '[]'),
  propuestas: expCuenta('radar_propuestas', '[]'),
  audiencias: expClaves().filter(k => k.startsWith('radar_aud_')).length,
  claves:     expClaves().length,
});

// Las cuatro cifras que cuentan el trabajo. Son cuatro y no cinco a propósito: la grilla las
// acomoda en una fila o en dos pares, y una quinta dejaría siempre un hueco. Los análisis de
// audiencia se cuentan igual, pero en la línea de abajo.
const EXP_FILAS = [
  ['ediciones',  'Ediciones a la plantilla'],
  ['altas',      'Creadores dados de alta a mano'],
  ['campanas',   'Campañas armadas acá'],
  ['propuestas', 'Propuestas de scouting'],
];

const abrirExportar = () => {
  const R = expResumen();
  $('cmpbox').innerHTML = `<div class="nfotop">
      <div><h3>Exportar mis datos</h3>
        <div class="de">Lo que guardaste en este navegador, en un archivo</div></div>
      <button class="cerrar" id="cmpX" aria-label="Cerrar">✕</button></div>
    <div class="nfobody">
      <p class="nota">Tu trabajo se guarda en este navegador y en esta dirección: no está en un
        servidor. Si el Radar cambia de dirección, o si cambias de computador, no viaja solo.
        Bájalo acá y lo volvemos a entrar del otro lado.</p>
      ${R.claves === 0
        ? `<p class="nota" style="margin-top:14px"><b>No hay nada guardado en este navegador
             todavía.</b> El archivo se genera igual, pero sale vacío.</p>`
        : `<div class="params">${EXP_FILAS.map(([k, lbl]) =>
             `<div class="pr"><b>${nf(R[k])}</b><span>${esc(lbl)}</span></div>`).join('')}</div>
           <p class="nota" id="expMas" style="margin-top:10px">Van también los
             <b>${nf(R.audiencias)} análisis de audiencia</b> que cargaste y todo lo demás que
             ajustaste acá: <b>${nf(R.claves)} claves</b> en total.</p>`}
      <p class="nota" style="margin-top:14px"><b>El archivo puede incluir datos de contacto que
        editaste: guárdalo en un lugar seguro y no lo compartas.</b></p>
      <div class="fbtns" style="margin-top:16px;margin-bottom:0">
        <button class="pbtn" id="expBajar">Descargar el archivo</button>
        <button class="pbtn sec" id="expCopiar">Copiar al portapapeles</button>
      </div>
      <p class="nota" style="margin-top:10px">Si la descarga no llega —hay lugares donde está
        bloqueada— copia el contenido y pégalo en un archivo de texto con ese mismo nombre.</p>
    </div>`;
  $('cmpw').classList.add('on'); sfx('abrir');
  $('cmpbox').scrollTop = 0;
  $('cmpX').onclick = cerrarDuelo;
  $('expBajar').onclick = ev => {
    const b = ev.target;
    try {
      const url = URL.createObjectURL(new Blob([expTexto()], {type: 'application/json'}));
      const a = document.createElement('a');
      a.href = url; a.download = expArchivo();
      document.body.appendChild(a); a.click(); a.remove();
      // soltar el objeto en el mismo tic cancela la descarga en algunos navegadores
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      b.textContent = '✓ Descargado'; sfx('listo');
      setTimeout(() => b.textContent = 'Descargar el archivo', 1600);
    } catch(e) { b.textContent = 'No se pudo descargar'; }
  };
  $('expCopiar').onclick = async ev => {
    const b = ev.target;
    // sin sonido, como el resto de los botones de copiar del Radar
    try { await navigator.clipboard.writeText(expTexto());
      b.textContent = '✓ Copiado';
      setTimeout(() => b.textContent = 'Copiar al portapapeles', 1600);
    } catch(e) { b.textContent = 'No se pudo copiar'; }
  };
};
$('bExportar').onclick = e => { e.stopPropagation(); cerrarMas(); abrirExportar(); };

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
  USO.busquedas = (USO.busquedas || 0) + 1; usoGuardar();
};
// Pintar en cada tecla es filtrar, ordenar y dibujar la cartera entera cinco veces para
// escribir "maria". Se pinta cuando la persona deja de escribir; el que aprieta Enter o el
// botón no espera esa quinta de segundo: renderYa cancela lo pendiente y pinta al tiro.
let qPintar;
const renderPronto = () => { clearTimeout(qPintar); qPintar = setTimeout(render, 200); };
const renderYa = () => { clearTimeout(qPintar); render(); };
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
$('masw').addEventListener('click', e => {
  const b = e.target.closest('[data-pg]'); if (!b || b.disabled) return;
  PAG = +b.dataset.pg; sfx('click'); render();
  const r = $('rtit').getBoundingClientRect();
  if (r.top < 0 || r.top > innerHeight*0.5)
    $('rtit').scrollIntoView({block:'start', behavior:'smooth'});
});
$('gloQ').addEventListener('input', gloPintar);
$('scProponer').onclick = scProponer;
$('scLimpiar').onclick = () => { SC_SEL = []; SC_TRAMOS.clear(); SC_BRIEF = null;
  document.querySelectorAll('[data-sctramo]').forEach(b => b.setAttribute('aria-pressed','false'));
  $('scNota').innerHTML = ''; scPintar(); sfx('menos'); };
$('scVer').onclick = scVerPropuesta;
$('scCopiar').onclick = async e => {
  if (!SC_SEL.length) { $('scNota').innerHTML = '<b>Primero arma la lista.</b>'; return; }
  try { await navigator.clipboard.writeText(scTexto());
    e.target.textContent = '✓ Copiado'; setTimeout(() => e.target.textContent = 'Copiar para PPT', 1800);
  } catch(err) { e.target.textContent = 'No se pudo copiar'; }
};
$('scSalvar').onclick = () => {
  if (!SC_SEL.length) { $('scNota').innerHTML = '<b>Primero arma la lista.</b>'; return; }
  const B2 = scBrief();
  const l = scLeer();
  l.unshift({...B2, ids: SC_SEL, fecha: new Date().toLocaleDateString('es-CL')});
  scGuardar(l); sfx('listo');
  $('scNota').innerHTML = `<b>Guardada.</b> Quedan ${l.length}
    ${l.length === 1 ? 'propuesta' : 'propuestas'} en este navegador.`;
};
$('scGuardadas').onclick = () => {
  const l = scLeer();
  $('cmpbox').innerHTML = `
    <div class="nfotop"><div style="flex:1"><h3>Propuestas guardadas</h3>
      <div class="de">Quedan en este navegador. Al abrir una se vuelve a cargar el brief.</div></div>
      <button class="cerrar" id="cmpX" aria-label="Cerrar">✕</button></div>
    <div class="nfobody">${l.length ? l.map((x,i) => `<div class="hfila" data-scabrir="${i}">
        <span class="nm"><b>${esc(x.cli || 'Sin cliente')}${x.camp ? ' · '+esc(x.camp) : ''}</b>
          <span>${x.ids.length} creadores · ${esc(x.fecha)}</span></span>
        <span class="val"><b>${clpk(x.pres)}</b></span></div>`).join('')
      : '<p class="nota">Todavía no hay ninguna guardada.</p>'}</div>`;
  $('cmpw').classList.add('on'); sfx('abrir');
  $('cmpX').onclick = cerrarDuelo;
};
document.body.addEventListener('click', e => {
  const t = e.target.closest('[data-sctramo]');
  if (t) { const v = t.dataset.sctramo;
    SC_TRAMOS.has(v) ? SC_TRAMOS.delete(v) : SC_TRAMOS.add(v);
    t.setAttribute('aria-pressed', String(SC_TRAMOS.has(v))); sfx('tick'); return; }
  const q = e.target.closest('[data-scq]');
  if (q) { SC_SEL = SC_SEL.filter(x => x !== q.dataset.scq); sfx('menos'); scPintar(); return; }
  const a = e.target.closest('[data-scabrir]');
  if (a) { const x = scLeer()[+a.dataset.scabrir]; if (!x) return;
    $('scCli').value = x.cli || ''; $('scCamp').value = x.camp || '';
    $('scPres').value = x.pres || 0; $('scPz').value = x.pz || 1;
    $('scMin').value = x.min || 0; $('scComuna').value = x.comuna || '';
    $('scNicho').value = x.nicho || ''; $('scRed').value = x.red || '';
    $('scSoloDesp').checked = !!x.soloDesp;
    SC_TRAMOS = new Set(x.tramos || []);
    document.querySelectorAll('[data-sctramo]').forEach(b =>
      b.setAttribute('aria-pressed', String(SC_TRAMOS.has(b.dataset.sctramo))));
    SC_SEL = x.ids;
    // la nota se vuelve a armar con el brief de esta propuesta: la de la anterior no aplica
    const B2 = scBrief(); SC_BRIEF = scClave(B2); scNotaDe(B2);
    cerrarDuelo(); scPintar(); sfx('listo'); }
});
$('bLista').onclick = e => {
  const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true';
  b.setAttribute('aria-pressed', String(on));
  b.textContent = on ? 'Vista plantillas' : 'Vista lista';
  render();
};
document.querySelectorAll('table.lst th[data-s]').forEach(th => th.onclick = () => {
  F.orden = th.dataset.s; $('orden').value = F.orden; PAG = 1; render(); });
// Tema con tres estados: sigue al sistema, o se fija claro/oscuro. Se recuerda.
const TEMAS = ['auto','light','dark'];
const TEMA_LBL = {auto:'Automático', light:'Claro', dark:'Oscuro'};
let TEMA = (() => { try { return localStorage.getItem('radar_tema') || 'auto'; }
                    catch(e) { return 'auto'; } })();
const pintarTema = () => {
  const r = document.documentElement;
  if (TEMA === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', TEMA);
  const e = $('temaVal'); if (e) e.textContent = TEMA_LBL[TEMA];
};
$('bTema').onclick = e => {
  e.stopPropagation();
  TEMA = TEMAS[(TEMAS.indexOf(TEMA) + 1) % 3];
  try { localStorage.setItem('radar_tema', TEMA); } catch(err) {}
  pintarTema(); sfx('tick');
};
pintarTema();
/* La preferencia de la entrada se declara antes del tutorial porque el menú la usa. */
const INTRO_MODOS = ['siempre','dia','nunca'];
const INTRO_LBL = {siempre:'Siempre', dia:'Una vez al día', nunca:'Nunca'};
let INTRO_MODO = (() => { try { return localStorage.getItem('radar_intro_modo') || 'dia'; }
                          catch(e) { return 'dia'; } })();
const pintarIntroModo = () => { const e = $('introVal');
  if (e) e.textContent = INTRO_LBL[INTRO_MODO] || INTRO_LBL.dia; };

/* ================= TUTORIAL CON KAL.AI: RECORRIDO GUIADO ================= */
// Kal habla en primera persona y va SEÑALANDO: cada paso ilumina el elemento del que habla y
// oscurece el resto. La tarjeta se acomoda al lado, nunca encima.
/* ---------- Kal.AI también responde preguntas ---------- */
// No es un chat: son las preguntas que el equipo hace de verdad, respondidas con los datos que
// hay cargados en este momento. Cada respuesta se calcula al abrirla, así que nunca queda vieja.
const PREG = [

  // ---------- cómo se usa la plataforma ----------
  {q:'¿Dónde veo mis campañas?', t:'uso', pose:'senala', ir:'camps',
   r: () => { const n = (M.campanas||[]).length;
     return `En <b>Campañas</b>, en la barra de arriba. Ahí está todo lo que la agencia ya midió:
       ${n ? `<b>${nf(n)}</b> ${n===1?'campaña cargada':'campañas cargadas'}` : 'por ahora está vacío'},
       con cliente, fechas, cuántos creadores participaron, cuántas piezas salieron y el EMV que
       generó cada una.
       <br><br>Al abrir una campaña ves el detalle por creador: sus publicaciones, el engagement
       que tuvo <b>en esa campaña</b> —no el de su perfil— y quién rindió sobre y bajo lo esperado.
       <br><br>Si una campaña no aparece, es que su export de Lefty todavía no se cargó a la base.`; }},

  {q:'¿Cómo creo una campaña?', t:'uso', pose:'pantalla', ir:'camps',
   r: () => `En <b>Campañas</b> → <b>+ Crear campaña</b>. Son cuatro pasos y te los voy mostrando:
     <br><br><b>1 · El brief.</b> Nombre, cliente, red y cuántas piezas por creador. Si tienes el
     costo por creador, ponlo: con eso puedo calcularte el CPM y decirte si el precio conviene.
     <br><b>2 · A quién invitamos.</b> Filtras por categoría, comuna, tipo de contenido y si tiene
     ficha de envío, y vas eligiendo. Te sugiero candidatos según el brief.
     <br><b>3 · La campaña armada.</b> Aprieto <b>Calcular proyección</b> y te devuelvo alcance,
     impresiones, EMV estimado y el costo por mil.
     <br><b>4 · Poner en marcha.</b> Queda guardada con su lista de invitados y su proyección.
     <br><br>Ojo con una cosa: acá <b>proyectas</b>. Los resultados reales entran después, cuando se
     carga el export de Lefty de esa campaña a la base.`},

  {q:'¿Cómo busco un creador?', t:'uso', pose:'lupa', ir:'busca',
   r: () => `En <b>Creadores</b>. El buscador de arriba encuentra por <b>@usuario o nombre</b>, sin
     importar los acentos ni las mayúsculas, y responde mientras escribes.
     <br><br>Debajo están las <b>etiquetas</b> —red, categoría, si ya trabajó con nosotros, si tiene
     ficha de envío— y dos selectores para <b>comuna</b> y <b>tipo de contenido</b>. Se combinan:
     puedes pedir micro de TikTok en Providencia con dirección cargada.
     <br><br>Muestro <b>40 plantillas por página</b> para que no se te ponga lento el computador. El
     orden lo cambias arriba a la derecha, y con <b>Ver como lista</b> pasas a tabla si prefieres
     comparar en columnas.`},

  {q:'¿Cómo comparo dos creadores?', t:'uso', pose:'idea', ir:'busca',
   r: () => `En cada plantilla hay un botón <b>Comparar</b>. Aprietas el de uno, después el del
     otro, y abajo se arma el <b>duelo</b>: seguidores, engagement, alcance por publicación,
     impresiones, EMV proyectado, costo por mil y si tienen ficha de envío, lado a lado.
     <br><br>Marco quién gana cada fila. Al final te digo quién rinde mejor <b>por peso</b>, que no
     siempre es el más grande: un micro con buen engagement suele dejar más EMV por peso que un
     macro caro.
     <br><br>Para salir del duelo, aprieta la ✕ del panel de abajo.`},

  {q:'¿Cómo saco un reporte para el cliente?', t:'uso', pose:'pantalla', ir:'rep',
   r: () => `En <b>Reportes</b>. Eliges el tipo y lo armo con lo que hay en la base <b>en ese
     momento</b>.
     <br><br>Sale en pantalla listo para <b>copiar y pegar</b> en un correo o una presentación, o
     para <b>imprimir a PDF</b> desde el navegador (Ctrl+P / Cmd+P). No hay que maquetar nada.
     <br><br>Un aviso: los reportes de cartera traen nombres y cifras internas. Antes de mandarlo,
     revisa que no vaya nada que el cliente no deba ver —tarifas de otros, contactos, notas del
     equipo.`},

  {q:'¿Dónde está el seguimiento de los despachos?', t:'uso', pose:'dato', ir:'desp',
   r: () => { const d = M.despachos || {};
     const nc = (d.por_comuna || []).length;
     return `En el menú <b>Más</b> → <b>Seguimiento de despacho</b>. Ahí cargué las planillas que le
       pasamos al courier: <b>${nf(d.n||0)}</b> envíos, ${nf(d.bultos||0)} bultos, repartidos en
       ${nf(nc)} comunas.
       <br><br>Cruzo cada envío contra la base por <b>RUT</b> y, si no hay, por nombre exacto:
       <b>${nf(d.cruzados||0)}</b> quedaron reconocidos como creadores nuestros. El resto no lo puedo
       amarrar porque las planillas no traen el <b>@usuario</b> — si se agrega esa columna, el cruce
       sube de golpe.
       <br><br>Lo que todavía no tengo es el <b>estado</b> del envío ni el número de seguimiento. Eso
       lo tiene el courier; cuando llegue en la planilla, lo muestro acá.`; }},

  {q:'¿Cómo veo la audiencia de alguien?', t:'uso', pose:'explica', ir:'aud',
   r: () => `En <b>Audiencia</b>, en la barra de arriba. Buscas la persona y te muestro lo que
     tenemos de <b>su público</b>: reparto por género, por edad y las ciudades donde está.
     <br><br>Es el dato que decide si calza con el brief. Un creador de 300K con audiencia fuera de
     Chile sirve menos que uno de 40K con el 80% en Santiago, si la campaña es de retail local.
     <br><br>Esto solo existe para quien tenga un <b>informe de audiencia cargado</b>. Si no
     aparece, es que todavía no lo tenemos: hay que pedírselo o sacarlo de Lefty.`},

  {q:'¿Dónde veo qué datos nos faltan?', t:'uso', pose:'alerta', ir:'audit',
   r: () => `En el menú <b>Más</b> → <b>Auditoría</b>. Te muestro campo por campo qué porcentaje de
     la base está completo: email, teléfono, RUT, dirección, comuna, tarifa, informe de audiencia.
     <br><br>Sirve para saber en qué vale la pena que el equipo invierta media hora. Hoy lo más
     urgente es el <b>contacto</b>: sin RUT ni dirección no se puede despachar, y eso frena
     campañas de verdad.
     <br><br>En la misma pantalla está el <b>uso de la plataforma</b> —sesiones, búsquedas,
     plantillas abiertas— y la lista de quién tiene acceso.`},

  {q:'¿Se guarda lo que hago acá?', t:'uso', pose:'piensa', ir:'cfg',
   r: () => `Depende de qué. Los <b>datos de la base</b> —creadores, campañas, despachos— vienen
     dentro de esta página: son fijos hasta que se regenere con una carga nueva.
     <br><br>Lo que <b>tú</b> agregas —fotos, datos editados, creadores nuevos, propuestas de
     scouting, noticias, cambios de fórmulas— se guarda en <b>este navegador</b>, en este computador.
     No viaja: si tu compañera abre el mismo link, no ve tus ediciones.
     <br><br>Por eso conviene que una sola persona haga la limpieza de datos, o que cada uno
     complete su parte y después se consolide. Cuando exista login, esto se comparte de verdad.`},

  {q:'¿Cómo cambio a modo claro u oscuro?', t:'uso', pose:'pulgar',
   r: () => `En el menú <b>Más</b>, arriba a la derecha. Ahí está <b>Tema</b> —claro, oscuro o el
     del sistema—, el <b>sonido</b> de la interfaz, este <b>tutorial</b> y la <b>animación de
     entrada</b>, por si quieres verla otra vez o apagarla.
     <br><br>Si lo dejas en "del sistema", sigo lo que tenga configurado tu computador y cambio solo
     cuando anochece.
     <br><br>Tu elección queda guardada en este navegador, así que la próxima vez abre como la
     dejaste.`},

  {q:'¿Qué significan Nano, Micro, Macro y Celebrity?', t:'uso', pose:'dato', ir:'cfg',
   r: () => { const c = {};
     // Las claves son las de corteTramo tal cual: Nano, Micro, Macro, Celebrity.
     P.forEach(p => { c[p.tramo] = (c[p.tramo]||0)+1; });
     return `Son los cuatro tramos con los que trabaja la agencia, por seguidores:
       <br><br><b>Nano</b> — menos de 10K · ${nf(c.Nano||0)} creadores
       <br><b>Micro</b> — 10K a 100K · ${nf(c.Micro||0)}
       <br><b>Macro</b> — 100K a 1M · ${nf(c.Macro||0)}
       <br><b>Celebrity</b> — 1M o más · ${nf(c.Celebrity||0)}
       <br><br>El corte importa porque el <b>engagement baja con el tamaño</b>: un 6% en un nano es
       normal y en un macro es excelente. Cada vez que comparo, comparo dentro del tramo.
       <br><br>Están definidos en <b>Ajustes y fórmulas</b>, junto al glosario con el cálculo de
       cada métrica.`; }},

  {q:'¿A quién le puedo mandar producto hoy?', pose:'pantalla', ir:'busca', accion:'ficha',
   r: () => { const l = P.filter(p => p.ficha_envio);
     return `Hoy puedes despachar a <b>${nf(l.length)}</b> de ${nf(P.length)} creadores: son los
       que tienen RUT, dirección y teléfono cargados. El resto hay que contactarlos primero.
       <br><br>Los primeros por alcance:
       ${l.sort((a,b)=>(b.seg||0)-(a.seg||0)).slice(0,5).map(p => `<b>@${esc(p.u)}</b> (${kf(p.seg)})`).join(' · ')}.
       <br><br>Te dejo el filtro puesto en Creadores.`; }},

  {q:'¿Quién rinde más de lo que su tamaño anticipa?', pose:'idea', ir:'est',
   r: () => { const f = fitER();
     if (!f) return 'Todavía no hay suficientes cuentas medidas para trazar la comparación.';
     const l = [];
     P.filter(p => !p.sc).forEach(p => { const e = erEsperado(p);
       if (e && p.er && p.erOk) l.push({p, r: p.er/e}); });
     l.sort((a,b) => b.r - a.r);
     return `El tamaño explica poco: la recta que ajusté sobre la base medida solo da cuenta del
       <b>${pf(f.r2,0)}</b> de la variación del engagement. O sea que <b>ser grande no predice
       rendir</b>.
       <br><br>Los que más rinden sobre lo esperado para su tamaño:
       ${l.slice(0,5).map(x => `<b>@${esc(x.p.u)}</b> ×${x.r.toFixed(1)}`).join(' · ')}.
       <br><br>Los que menos:
       ${l.slice(-3).reverse().map(x => `<b>@${esc(x.p.u)}</b> ×${x.r.toFixed(2)}`).join(' · ')} —
       a esos hay que mirarlos con lupa antes de proponerlos.`; }},

  {q:'¿Cuánto puedo pagarle a un micro?', pose:'lupa', ir:'est',
   r: () => { const st = logStats(VARS.piezas.imp_seg.f().filter(x => x.tramo === 'Micro').map(x => x.v));
     if (st.corto) return `No tengo suficientes piezas medidas de micro-influencers para darte un
       número honesto. Con las que hay, cualquier precio sería una apuesta.`;
     const z = Z[0.75] ?? 0.6745, alc = Math.exp(st.mu - z*st.sg);
     return `Con las <b>${st.n} piezas de micro</b> que tenemos medidas: el alcance típico es
       <b>${pf(st.gm)}</b> de sus seguidores por pieza, y en el <b>75% de los casos</b> alcanza al
       menos ${pf(alc)}.
       <br><br>A ${clp(CFG.emv_imp)} de EMV por impresión, eso significa que puedes pagar hasta
       <b>${clp(1000*alc*CFG.emv_imp)} por cada mil seguidores</b> y el EMV cubre el costo tres de
       cada cuatro veces.
       <br><br>Para 30 mil seguidores serían <b>${clp(30000*alc*CFG.emv_imp)}</b>. Subir la
       exigencia de certeza baja ese techo: eso es el precio de estar seguro.`; }},

  {q:'¿Por qué un perfil dice 3.000% de engagement?', pose:'alerta',
   r: () => { // El texto habla del engagement declarado, así que el conteo deja fuera a los
     // medidos por nosotros que se viralizaron.
     const mal = P.filter(p => p.er && p.er > 0.5 && p.er_decl).length;
     return `Porque ese dato lo <b>declaró quien armó la planilla</b>, no lo medimos nosotros. Hay
       <b>${nf(mal)}</b> perfiles con engagement declarado sobre 50%, y algunos llegan a cuatro
       cifras: son errores de la fuente, no de la plataforma.
       <br><br>Por eso los perfiles de scouting <b>no entran en ninguna estadística</b> y su
       engagement aparece marcado como declarado. El que sí medimos nosotros lleva un asterisco
       cuando pasa de ${pf(CFG.er_tope,0)}, que es el punto donde una viralización lo distorsiona.
       <br><br>Si ves uno absurdo, edita la plantilla y corrígelo: queda marcado como dato del
       equipo.`; }},

  {q:'¿Qué es exactamente el EMV?', t:'uso', pose:'explica', ir:'cfg',
   r: () => `<b>Earned Media Value</b>: cuánto habría costado comprar en publicidad el alcance que
     un creador consiguió gratis. Se calcula <code>impresiones × ${clp(CFG.emv_imp)}</code>.
     <br><br>Ese valor por impresión no lo inventé: salió <b>constante</b> en las ${B.n_posts}
     piezas que tenemos medidas, y se puede cambiar en Ajustes si la agencia decide otra tarifa.
     <br><br><b>Cuidado con una cosa:</b> el EMV no es plata que entra a la caja. Sirve para
     comparar creadores y campañas entre sí, y para justificarle a un cliente el valor de lo que
     recibió. No para facturar.`},

  {q:'¿Cuántos creadores tenemos y de qué tipo?', pose:'dato', ir:'est',
   r: () => `Tengo <b>${nf(P.length)}</b> personas en la base:
     ${TRAMO_ORDEN.map(t => `<b>${nf(P.filter(p => p.tramo === t).length)}</b> ${esc(TRAMO_LBL[t].toLowerCase())}`).join(' · ')}.
     <br><br>De todos ellos, solo <b>${nf(M.n_medidos)}</b> tienen métricas medidas por nosotros;
     los otros <b>${nf(M.n_scouting)}</b> tienen ficha de scouting con datos declarados. Sirven
     para buscar y para despachar, pero no para calcular.
     <br><br>La audiencia sumada de toda la cartera es
     <b>${kf(P.reduce((a,p)=>a+(p.seg||0),0))}</b> de seguidores.`},

  {q:'¿A quién le mandamos producto y no publicó?', pose:'alerta', ir:'rep',
   r: () => `De las campañas cargadas, <b>${nf(M.sin_publicar||0)}</b> personas fueron invitadas y
     no publicaron. La tasa de activación real es <b>${p0(CFG.activacion)}</b>: de cada diez
     invitados, ${Math.round((1-CFG.activacion)*10)} no publican.
     <br><br>Si a cada uno se le mandó producto, esa plata salió y no volvió. Pon el
     <b>costo del producto</b> en Ajustes y te lo muestro en pesos.
     <br><br>Subir la activación no cuesta plata: cuesta elegir mejor a quién invitar y hacer
     seguimiento. Es la palanca más barata que tiene la agencia.`},

  {q:'¿Qué me falta para poder despachar?', pose:'piensa', ir:'audit',
   r: () => { const T = P.length || 1;
     const c = k => P.filter(p => p.contacto?.[k]).length;
     return `Sobre ${nf(T)} creadores: <b>${nf(c('telefono'))}</b> con teléfono,
       <b>${nf(c('rut'))}</b> con RUT y <b>${nf(c('direccion'))}</b> con dirección. Con los tres
       juntos quedan <b>${nf(P.filter(p=>p.ficha_envio).length)}</b> despachables.
       <br><br>El trabajo con mejor retorno son los <b>${nf(P.filter(p=>p.activado).length)}</b>
       que ya trabajaron con nosotros: gente que ya dijo que sí y a la que hoy no le podemos
       enviar sin escribirle otra vez.
       <br><br>Cada plantilla dice exactamente qué le falta, y se completa desde
       <b>✎ Editar plantilla</b>.`; }},

  {q:'¿De dónde salen todos estos números?', t:'uso', pose:'lupa', ir:'audit',
   r: () => `De <b>${(M.fuentes||[]).length} archivos</b> cargados a la base, ninguno escrito a
     mano:<br><br>${(M.fuentes||[]).map(f => `· ${esc(f.archivo)}`).join('<br>')}
     <br><br>Los benchmarks con los que proyecto —alcance por pieza, EMV por impresión, tasa de
     activación— salen de <b>${B.n_posts} publicaciones medidas</b> en ${esc(B.campana_base)}.
     Es poco, y lo digo en pantalla: con más campañas cargadas se afinan solos.
     <br><br>Cada gráfico tiene un <b>?</b> que muestra la fórmula y las filas exactas que hay
     detrás.`},

  {q:'¿Cómo agrego un creador que no está?', t:'uso', pose:'senala', ir:'busca',
   r: () => `En <b>Creadores</b>, arriba a la derecha, está <b>＋ Agregar creador</b>. Con el usuario
     y los seguidores basta para que exista; el resto se completa después.
     <br><br>Queda guardado en este navegador y aparece marcado como <b>solo ficha</b>, igual que
     los de scouting: sirve para buscarlo, proponerlo y despacharle, pero no entra en la
     estadística hasta que tengamos una medición suya.
     <br><br>Si la persona ya existe, no la dupliques: búscala y usa
     <b>✎ Editar plantilla</b> para completarle lo que falte.`},

  {q:'¿Cómo armo una propuesta para un cliente?', t:'uso', pose:'pantalla', ir:'scout',
   r: () => `En <b>Scouting</b>. Llenas el brief —cliente, categoría, comuna, tipo de contenido,
     presupuesto— y aprieto <b>Proponer creadores</b>: ordeno a los que calzan por alcance por peso
     y lleno hasta agotar la plata.
     <br><br>Después puedes agregar y quitar a mano, y de ahí sale la propuesta lista para
     <b>imprimir a PDF</b> o copiar y pegar en la plantilla de PowerPoint.
     <br><br>Un consejo: carga las <b>tarifas</b> de los creadores que uses seguido. Sin tarifa no
     puedo optimizar por presupuesto, solo por alcance.`},

  {q:'¿Quién ya trabajó con nosotros y rindió?', pose:'pulgar', ir:'home',
   r: () => { const l = P.filter(p => p.emv_hist).sort((a,b)=>b.emv_hist-a.emv_hist);
     if (!l.length) return 'Todavía no hay campañas cargadas con resultados.';
     return `<b>${nf(l.length)}</b> creadores tienen historial medido con la agencia. Los que más
       EMV generaron:<br><br>
       ${l.slice(0,6).map((p,i) => `${i+1}. <b>@${esc(p.u)}</b> — ${clp(p.emv_hist)} en
         ${p.n_camp} ${p.n_camp===1?'campaña':'campañas'}`).join('<br>')}
       <br><br>Son los primeros nombres que hay que poner sobre la mesa cuando el brief calza con
       su audiencia: ya sabemos que responden.`; }},

  {q:'¿Puedo cambiar las fórmulas?', t:'uso', pose:'explica', ir:'cfg',
   r: () => `Sí, en <b>Ajustes y fórmulas</b>. Ahí viven las constantes con las que calculo todo:
     el EMV por impresión, el alcance por pieza de cada red, la tasa de activación, el costo por
     creador y el tope de engagement confiable.
     <br><br>Cambiar una recalcula al instante las proyecciones, el tarifario, los reportes y la
     estadística. Siempre te muestro al lado el <b>valor medido</b>, para que sepas cuánto te
     estás alejando de lo que dicen los datos.
     <br><br>En la misma pantalla dejé un <b>glosario</b> con cómo se calcula cada métrica de la
     plataforma. Si alguien discute una cifra, se abre ahí y se termina la discusión.`},

  {q:'¿Cómo le cambio la foto o los datos a alguien?', t:'uso', pose:'sorpresa', ir:'busca',
   r: () => `Abre su plantilla y aprieta <b>✎ Editar plantilla</b>. Puedes subirle una foto —la
     recorto y la comprimo sola—, corregirle el nombre, los seguidores, el engagement, la comuna,
     el tipo de contenido, la tarifa y todo el contacto.
     <br><br>Lo que escriba el equipo <b>manda sobre lo que trae la base</b>, y queda marcado en la
     plantilla como dato del equipo, para que después se sepa qué es medido y qué es de la casa.
     <br><br>El RUT lo valido en el momento: si el dígito verificador no calza, no te dejo
     guardarlo.`},
];
let PREG_I = -1;

const TUT = [
  {pose:'saluda', ir:'home', tit:'Hola, soy Kal.AI',
   txt:`Vivo acá adentro y me sé esta plataforma de memoria. Dame un minuto: te voy a ir
        <b>iluminando</b> cada parte mientras te la explico.`},
  {pose:'explica', ir:'home', sel:'#hKpis', tit:'La foto del día',
   txt:`Estos seis números son el estado de la agencia hoy: cuánta gente hay en la base, cuántos ya
        trabajaron con nosotros y cuántos tienen la ficha lista para despachar.`},
  {pose:'pulgar', ir:'home', sel:'.hcard.noti', tit:'Y esto lo escriben ustedes',
   txt:`Acá van las <b>noticias</b>: que a alguien lo están funando, que se le viralizó algo, que
        cambió de agencia. Cosas que deciden una campaña y no salen en ningún dato. Las tres
        primeras las saco yo de la base.`},
  {pose:'pantalla', ir:'busca', sel:'#vBusca .sbox', tit:'El buscador',
   txt:`Escribe un nombre, un @usuario, una comuna o un tipo de contenido. Tengo
        <b>{N}</b> creadores y te los filtro mientras escribes.`},
  {pose:'senala', ir:'busca', sel:'#tags', tit:'O usa las etiquetas',
   txt:`Red, categoría y si ya trabajó con nosotros. Dejamos solo las diez que se usan de verdad;
        comuna y tipo de contenido están en los selectores de más abajo, porque son cientos.`},
  {pose:'dato', ir:'busca', sel:'#grid .item', tit:'Esta es una plantilla',
   txt:`Una por <b>persona</b>, no por cuenta: si tiene Instagram y TikTok, los dos logos van
        arriba y el número grande es la suma. Haz clic y se abre expandida, con su contacto,
        su personalidad y sus publicaciones. <b>Ojo:</b> ahí adentro hay RUT y dirección, datos
        personales de verdad.`},
  {pose:'idea', ir:'busca', sel:'#bCmp', tit:'Mi truco favorito: el duelo',
   txt:`Marca dos creadores con su chip <b>⇄ comparar</b> y te los pongo frente a frente. El
        veredicto lo decido con los indicadores <b>por seguidor</b>: tener más audiencia no es
        rendir mejor.`},
  {pose:'lupa', ir:'est', sel:'#ePreg', tit:'La estadística, en tres preguntas',
   txt:`Cómo se reparte la cartera, cuánto alcance puedes prometer y si te conviene un precio.
        Eliges una y yo escondo todos los controles que no aplican.`},
  {pose:'piensa', ir:'est', sel:'#estSalida .nfo', tit:'Si algo no se entiende, aprieta el "?"',
   txt:`Ahí te muestro la fórmula, de dónde salió cada número y <b>las filas exactas</b> que están
        detrás. Nada de creerme porque sí.`},
  {pose:'celebra', ir:'home', sel:'#navMas', tit:'Lo demás vive acá, y listo',
   txt:`Scouting, despacho, auditoría, ajustes, el tema claro/oscuro y los sonidos. Vuelve a
        abrirme cuando quieras con el botón <b>Tutorial</b>. ¡A trabajar!`},
];
let TUT_I = 0, TUT_MODO = 'recorrido';
const tutTabs = () => `<div class="tuttabs">
  <button class="ttab${TUT_MODO==='recorrido'?' on':''}" data-tutmodo="recorrido">Tutorial</button>
  <button class="ttab${TUT_MODO==='pregunta'?' on':''}" data-tutmodo="pregunta">Pregúntame</button>
  <button class="tutcerrar" id="tutX" aria-label="Cerrar">✕</button></div>`;
const tutPintar = () => {
  if (TUT_MODO === 'pregunta') return pregPintar();
  const p = TUT[TUT_I];
  $('tutCard').innerHTML = `
    <div class="tutprog"><i style="width:${(TUT_I+1)/TUT.length*100}%"></i></div>
    <div class="tutin">
      <div class="tutkal"><img src="${KAL[p.pose] || KAL.saluda}" alt="Kal.AI" class="kalimg"></div>
      <div class="tutcont">
        ${tutTabs()}
        <span class="eyebrow" style="display:block;margin:2px 0 6px">Paso ${TUT_I+1} de ${TUT.length}</span>
        <h3>${p.tit}</h3>
        <p>${p.txt.replace('{N}', nf(P.length))}</p>
        <div class="tutpies">
          <div class="tutpts">${TUT.map((_,i) =>
            `<button class="pt${i===TUT_I?' on':''}${i<TUT_I?' hecho':''}" data-tutir="${i}"
              aria-label="Paso ${i+1}"></button>`).join('')}</div>
          <div class="tutbtns">
            ${TUT_I > 0 ? '<button class="pbtn sec" id="tutAtras">Atrás</button>' : ''}
            <button class="pbtn" id="tutSig">${TUT_I === TUT.length-1 ? 'Listo' : 'Siguiente'}</button>
          </div>
        </div>
      </div>
    </div>`;
  $('tutX').onclick = tutCerrar;
  $('tutSig').onclick = () => { if (TUT_I === TUT.length-1) { tutCerrar(); sfx('listo'); }
                                else tutIr(TUT_I+1); };
  const a = $('tutAtras'); if (a) a.onclick = () => tutIr(TUT_I-1);
};
// ---------- modo asistente ----------
// La lista de preguntas filtrada, sola: se vuelve a pintar en cada tecla sin tocar el <input>.
// Antes se repintaba el panel completo y el cursor volvía al inicio: "campa" quedaba "apmac".
const pregListaHTML = (filtro = '') => {
  const q = sinAc(String(filtro).trim());
  const lista = PREG.map((x,i) => ({...x, i}))
    .filter(x => !q || sinAc(x.q).includes(q));
  return lista.length ? `<div class="preglw">${
    [['uso','Cómo se usa la plataforma'],['datos','Preguntas sobre los datos']]
    .map(([k,tit]) => { const g = lista.filter(x => (x.t||'datos') === k);
      return g.length ? `<div class="pregg">${esc(tit)}</div>
        <div class="pregl">${g.map(x =>
          `<button class="pregq" data-preg="${x.i}">${esc(x.q)}</button>`).join('')}</div>` : ''; }).join('')
    }</div>`
    : '<p class="nota" style="margin:0">No tengo una respuesta armada para eso. Prueba con otras palabras, o mira el glosario en Ajustes.</p>';
};
const pregPintar = (filtro = '') => {
  const el = PREG_I >= 0 ? PREG[PREG_I] : null;
  $('tutCard').innerHTML = `
    <div class="tutprog"><i style="width:100%"></i></div>
    <div class="tutin ancho">
      <div class="tutkal"><img src="${KAL[el ? el.pose : 'piensa']}" alt="Kal.AI" class="kalimg"></div>
      <div class="tutcont">
        ${tutTabs()}
        ${el ? `
          <h3>${esc(el.q)}</h3>
          <div class="pregr">${el.r()}</div>
          <div class="tutpies">
            <button class="pbtn sec" id="pregVolver">← Otras preguntas</button>
            ${el.ir ? `<button class="pbtn" id="pregIr">Llévame ahí</button>` : ''}
          </div>`
        : `<h3>¿Qué quieres saber?</h3>
          <p>Las de <b>plataforma</b> te explico cómo funciona y te llevo ahí. Las de <b>datos</b>
            las calculo en el momento, con lo que hay cargado ahora.</p>
          <input id="pregQ" placeholder="Buscar entre las preguntas…" value="${esc(filtro)}"
            aria-label="Buscar entre las preguntas" autocomplete="off"
            style="width:100%;margin:12px 0 10px">
          <div id="pregRes">${pregListaHTML(filtro)}</div>`}
      </div>
    </div>`;
  $('tutX').onclick = tutCerrar;
  const v = $('pregVolver'); if (v) v.onclick = () => { PREG_I = -1; pregPintar(); sfx('click'); };
  const ir = $('pregIr');
  if (ir) ir.onclick = async () => {
    const x = PREG[PREG_I]; tutCerrar();
    if (x.accion === 'ficha') { F.flag = new Set(['ficha']); PAG = 1; sincronizarTags(); render(); }
    await irA(x.ir); sfx('nav');
  };
  const bq = $('pregQ');
  if (bq) { bq.oninput = () => { const r = $('pregRes'); if (r) r.innerHTML = pregListaHTML(bq.value); }; }
  // el asistente no ilumina nada: la tarjeta va al centro
  $('tutDim').classList.add('full'); $('tutRing').style.opacity = '0';
  const c = $('tutCard');
  c.style.left = '50%'; c.style.top = '50%'; c.style.transform = 'translate(-50%,-50%)';
};
// coloca el foco y la tarjeta: la tarjeta va debajo del elemento y, si no cabe, arriba
const tutUbicar = () => {
  const p = TUT[TUT_I], dim = $('tutDim'), ring = $('tutRing'), card = $('tutCard');
  const el = p.sel ? document.querySelector(p.sel) : null;
  if (!el || !el.getClientRects().length) {
    dim.classList.add('full'); ring.style.opacity = '0';
    card.style.left = '50%'; card.style.top = '50%'; card.style.transform = 'translate(-50%,-50%)';
    return;
  }
  const r = el.getBoundingClientRect(), pad = 8;
  const W = innerWidth, H = innerHeight, cw = card.offsetWidth, ch = card.offsetHeight;
  dim.classList.remove('full');
  const caja = {left: r.left-pad, top: r.top-pad, w: r.width+pad*2, h: r.height+pad*2};
  [dim, ring].forEach(e => {
    e.style.left = caja.left + 'px'; e.style.top = caja.top + 'px';
    e.style.width = caja.w + 'px'; e.style.height = caja.h + 'px';
  });
  ring.style.opacity = '1';
  // Primero se intenta debajo, después arriba; si el elemento es alto y no cabe en ninguna,
  // la tarjeta se va al costado con más espacio para no taparlo nunca.
  const cabeAbajo = r.bottom + 16 + ch <= H - 12;
  const cabeArriba = r.top - 16 - ch >= 12;
  let top, left;
  if (cabeAbajo || cabeArriba) {
    top = cabeAbajo ? r.bottom + 16 : r.top - ch - 16;
    left = Math.max(12, Math.min(W - cw - 12, r.left + r.width/2 - cw/2));
  } else {
    const derecha = W - r.right, izquierda = r.left;
    left = derecha >= izquierda ? Math.min(W - cw - 12, r.right + 16)
                                : Math.max(12, r.left - cw - 16);
    top = Math.max(12, Math.min(H - ch - 12, r.top + r.height/2 - ch/2));
  }
  card.style.transform = 'none';
  card.style.left = left + 'px'; card.style.top = top + 'px';
};
const tutIr = async i => {
  TUT_I = Math.max(0, Math.min(TUT.length-1, i));
  const p = TUT[TUT_I];
  tutPintar(); sfx('tick');
  if (p.ir) {
    const yaEsta = !document.getElementById('v' + p.ir[0].toUpperCase() + p.ir.slice(1))
      ?.classList.contains('oculto');
    if (!yaEsta) { $('tutw').classList.add('esperando'); await irA(p.ir);
                   $('tutw').classList.remove('esperando'); }
  }
  const el = p.sel ? document.querySelector(p.sel) : null;
  if (el) { el.scrollIntoView({block:'center', behavior:'smooth'});
            await new Promise(r => setTimeout(r, 340)); }
  tutUbicar();
};
const tutAbrir = async (modo) => {
  TUT_MODO = modo || 'pregunta'; PREG_I = -1;
  $('tutw').classList.add('on'); sfx('abrir');
  if (TUT_MODO === 'recorrido') { TUT_I = -1; await tutIr(0); } else pregPintar();
  try { localStorage.setItem('radar_tut', '1'); } catch(e){} };
const tutCerrar = () => { $('tutw').classList.remove('on'); sfx('cerrar'); };
$('tutw').addEventListener('click', e => {
  const m = e.target.closest('[data-tutmodo]');
  if (m) { TUT_MODO = m.dataset.tutmodo; PREG_I = -1; sfx('tick');
    if (TUT_MODO === 'recorrido') tutIr(TUT_I); else pregPintar();
    return; }
  const p = e.target.closest('[data-preg]');
  if (p) { PREG_I = +p.dataset.preg; sfx('abrir'); pregPintar(); return; }
  const b = e.target.closest('[data-tutir]');
  if (b) { tutIr(+b.dataset.tutir); return; }
  if (e.target.id === 'tutDim') tutCerrar();
});
addEventListener('resize', () => { if ($('tutw').classList.contains('on')) tutUbicar(); });
addEventListener('scroll', () => { if ($('tutw').classList.contains('on')) tutUbicar(); }, true);
document.addEventListener('keydown', e => {
  if (!$('tutw').classList.contains('on')) return;
  if (e.key === 'Escape') { tutCerrar(); return; }
  // las flechas mueven el recorrido, nunca el cursor de un campo de texto
  if (TUT_MODO !== 'recorrido') return;
  if (e.target && e.target.matches && e.target.matches('input, textarea, select')) return;
  if (e.key === 'ArrowRight') tutIr(TUT_I+1);
  if (e.key === 'ArrowLeft') tutIr(TUT_I-1);
});
$('bTut').onclick = () => tutAbrir('pregunta');
$('bTutM').onclick = e => { e.stopPropagation(); cerrarMas(); tutAbrir('recorrido'); };
$('bIntro').onclick = e => { e.stopPropagation(); cerrarMas(); repetirIntro(); };
$('bIntroModo').onclick = e => {
  e.stopPropagation();
  INTRO_MODO = INTRO_MODOS[(INTRO_MODOS.indexOf(INTRO_MODO) + 1) % 3];
  try { localStorage.setItem('radar_intro_modo', INTRO_MODO); } catch(err) {}
  pintarIntroModo(); sfx('tick');
};
pintarIntroModo();
// la carita de Kal en el botón del header
$('bTut').querySelector('.pt').style.backgroundImage = `url("${KAL.cara}")`;
$('bTut').querySelector('.pt').style.backgroundPosition = '50% 46%';
$('bTut').querySelector('.pt').style.backgroundSize = '100%';

const MSGS_BOOT = [
  ['Conectando con la base',     'influencers.db'],
  ['Cargando creadores',         `${nf(M.n_personas)} personas · ${nf(M.n_cuentas)} cuentas`],
  ['Leyendo campañas y piezas',  `${M.bench.n_posts} publicaciones registradas`],
  ['Calculando benchmarks',      `medidos en ${M.bench.campana_base}`],
  ['Preparando las plantillas',  'una por creador'],
];
$('fuentes').innerHTML = '<br><b>Base:</b> ' + nf(M.n_personas) + ' creadores · ' +
  nf(M.n_cuentas) + ' cuentas' +
  (M.n_scouting ? ' — ' + nf(M.n_medidos) + ' con métricas medidas y ' +
    nf(M.n_scouting) + ' que por ahora solo tienen ficha de scouting' : '') +
  ' · fuentes: ' + M.fuentes.map(f => esc(f.archivo)).join(' · ') +
  '. Última carga ' + esc(M.generado) + '.';
// Se repinta al entrar a Audiencia (irA): la cantidad de cuentas depende del tope de engagement,
// que se cambia en Configuración, y pintada una sola vez al cargar quedaba atrasada.
const pintarPieAud = () => { $('pieAud').innerHTML = `<b>Qué está medido y qué se completa a mano.</b> De la carga histórica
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
pintarPieAud();
$('pieCamp').innerHTML = `<b>Esto es un ejemplo funcional, no una maqueta.</b> Los creadores que
  sugiere salen de la base real y la proyección usa los números medidos en
  ${esc(B.campana_base)}: ${B.n_posts} publicaciones, alcance por pieza de
  ${p0(B.imp_seg_INSTA)} de los seguidores en Instagram y ${p0(B.imp_seg_TIK_TOK)} en TikTok,
  ${clp(B.emv_imp)} de EMV por impresión y una tasa de activación de ${p0(B.activacion)}.
  <br>Con más campañas cargadas, estos benchmarks se afinan solos: cada medición que
  entre a la base recalcula las medianas.`;
render();

/* ================= LA ENTRADA ================= */
// Secuencia tipo keynote: la marca entra desenfocada y se enfoca, el nombre cierra su tracking,
// y las líneas suben una tras otra. Las cifras son las de la base, no adorno.
const introTexto = () => {
  $('iL1').innerHTML = `Bienvenido a <b>Von-Radar</b>, la plataforma oficial de Von-Raab para el
    seguimiento de influencers.`;
  $('iL1').style.animationDelay = '2.05s';
  $('iL2').innerHTML = `Una plantilla por creador, con sus números reales. Nada estimado a ojo:
    todo lo que ves acá sale de la base.`;
  $('iL2').style.animationDelay = '2.75s';
  const cif = [
    [nf(M.n_personas), 'creadores'],
    [nf(M.n_cuentas), 'cuentas'],
    [nf(B.n_posts), 'piezas medidas'],
    [(M.campanas || []).filter(c => c.tipo === 'campana').length, 'campañas'],
  ];
  $('iCif').innerHTML = cif.map(([v, l], i) =>
    `<div style="animation-delay:${3.35 + i*0.13}s"><b>${esc(String(v))}</b>
      <span>${esc(l)}</span></div>`).join('');
};
const INTRO_HTML = `  <div class="ibox">
    <div class="imarca">VR</div>
    <div class="iwm">Von<em>·</em>Radar</div>
    <div class="irule"></div>
    <p class="ilin" id="iL1"></p>
    <p class="ilin dos" id="iL2"></p>
    <div class="icifras" id="iCif"></div>
  </div>
  <button class="isaltar" id="iSaltar">Entrar ahora</button>`;
const repetirIntro = () => {
  const vieja = $('intro'); if (vieja) vieja.remove();
  const d = document.createElement('div');
  d.className = 'intro'; d.id = 'intro'; d.setAttribute('role','dialog');
  d.innerHTML = INTRO_HTML;
  document.body.appendChild(d);
  introTexto();
  const cerrar = () => { d.classList.add('fuera'); setTimeout(() => d.remove(), 1000); };
  $('iSaltar').onclick = cerrar;
  d.addEventListener('click', cerrar);
  if (SON) [523,659,784].forEach((f,k) => nota(f, k*0.13, 1.1, 0.035, 'sine'));
  setTimeout(cerrar, 4300);
};
// La intro ya no detiene nada: el Home se pinta detrás desde el primer momento, así que salir
// de ella es solo sacar el telón. Cualquier tecla o cualquier clic la cierra — quien ya la vio
// no tiene por qué buscar el botón.
const salirIntro = (() => { let hecho = false; return () => {
  if (hecho) return; hecho = true;
  document.removeEventListener('keydown', salirIntro);
  const i = $('intro'); if (!i) return;
  i.classList.add('fuera');
  setTimeout(() => i.remove(), 1000);
}; })();

(() => {
  // Por defecto la entrada se ve una vez al día: es la primera impresión, pero verla en cada
  // recarga cansa. Quien la quiera siempre, o no quiera verla nunca, lo elige desde el menú.
  const hoy = hoyISO();
  const vistoHoy = (() => { try { return localStorage.getItem('radar_intro') === hoy; }
                            catch(e) { return false; } })();
  const vistoYa = INTRO_MODO === 'nunca' || (INTRO_MODO === 'dia' && vistoHoy);
  if (vistoYa) { const i = $('intro'); if (i) { i.style.transition = 'none'; i.remove(); } }
  else {
    introTexto();
    try { localStorage.setItem('radar_intro', hoy); } catch(e) {}
    if (SON) { [523,659,784].forEach((f,k) => nota(f, k*0.13, 1.1, 0.035, 'sine')); }
    $('iSaltar').onclick = salirIntro;
    $('intro').addEventListener('click', salirIntro);
    document.addEventListener('keydown', salirIntro);
    setTimeout(salirIntro, 4300);          // se va sola cuando termina la animación
  }
  // El Home se pinta YA, detrás de la intro: cuando se levanta el telón la plataforma está
  // lista. Antes el arranque esperaba los 4,3 s de la intro y recién después pintaba.
  cargar(MSGS_BOOT, () => { $('vHome').dataset.visto = '1'; pintarHome(); });
})();

// Puente de pruebas: solo existe en el build de test (vite build --mode test). Es un eval
// directo, así que ve las variables de este módulo (P, tramoDe, CFG…); con minify: false el
// bundler no las renombra. En producción la condición es falsa en tiempo de build y la línea
// desaparece: un test revisa que dist/index.html no traiga __radar ni eval(. Ver "Cómo probar"
// en CLAUDE.md.
if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);
