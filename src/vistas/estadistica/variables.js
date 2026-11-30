// Estadística (vistas/estadistica.js): las variables. El catálogo (VARS) de lo que se puede mirar, de toda la base o
// solo de las piezas publicadas, con su formato, y el universo de cada una (universo), guardado hasta que cambian las
// personas o el tope.
import { esc, kf, clpk } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { erConfiable } from '../../calculo/engagement.js';
import { tramoDe } from '../../calculo/personas.js';
import { porSeguidor } from '../../calculo/estadistica.js';
import { M, P, CFG, versionP } from '../../app/estado.js';

/* ================= MATEMÁTICA ================= */
// La normal (erf, Phi), la mediana y logStats (el ajuste log-normal) viven en calculo/estadistica.js.
export const Z = {0.6:0.2533, 0.7:0.5244, 0.75:0.6745, 0.8:0.8416, 0.9:1.2816};  // z exactos

/* ================= CATÁLOGO DE VARIABLES ================= */
const fmtPct = v => (v*100).toLocaleString('es-CL',
  {maximumFractionDigits: v < 0.01 ? 2 : v < 0.1 ? 1 : 0}) + '%';
export const fmtRazon = v => v >= 1.2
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
export const eF = () => VARS.base[$('eVar').value] ? 'base' : 'piezas';
export const eV = () => VARS.base[$('eVar').value] || VARS.piezas[$('eVar').value] || VARS.base.er;
export const N_BASE = {size: M.n_cuentas};   // cuentas perfiladas en la base
export const pintarVars = () => {
  const actual = $('eVar').value;
  $('eVar').innerHTML =
    `<optgroup label="De toda la base · ${N_BASE.size} cuentas">` +
    Object.entries(VARS.base).map(([id,v]) => `<option value="${id}">${esc(v.lbl)}</option>`).join('') +
    `</optgroup><optgroup label="Solo de las piezas publicadas · ${(M.universo||[]).length} piezas">` +
    Object.entries(VARS.piezas).map(([id,v]) => `<option value="${id}">${esc(v.lbl)}</option>`).join('') +
    `</optgroup>`;
  if (actual && (VARS.base[actual] || VARS.piezas[actual])) $('eVar').value = actual;
};
