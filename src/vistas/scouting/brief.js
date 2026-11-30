// Scouting (vistas/scouting.js): el brief y lo elegido. Lo que pide el cliente (scBrief), quiénes calzan (scCandidatos,
// con calzanConBrief de calculo/scouting.js), los ids elegidos (SC_SEL) y sus totales, y lo fijo del formulario del
// brief. SC_SEL, SC_TRAMOS y SC_BRIEF viven acá; las otras partes los leen tal cual y los cambian con ponerSel,
// ponerTramos y ponerBriefPropuesto (un módulo no puede reasignar la variable de otro). Los E2E también los leen y
// asignan por el puente de pruebas: no se renombran.
import { esc, clp } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { leerCampoNum } from '../../ui/campos-num.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../../calculo/personas.js';
import { costoDe, calzanConBrief, SC_TOPE_CANJE } from '../../calculo/scouting.js';
import { P, PID, CFG, alcEsp } from '../../app/estado.js';

// El brief entra arriba, la plataforma propone gente de la base ordenada por alcance por peso,
// y de ahí sale una propuesta imprimible. Todo el cálculo usa nuestros propios benchmarks.
export let SC_SEL = [];            // ids elegidos, en orden
export let SC_TRAMOS = new Set();
// El brief con el que se armó SC_SEL. Si el de la pantalla ya no es ese, la nota deja de
// desglosar una selección que no le corresponde y pide volver a proponer.
export let SC_BRIEF = null;
/** @param {string[]} l */
export const ponerSel = l => { SC_SEL = l; };
/** @param {Set<string>} s */
export const ponerTramos = s => { SC_TRAMOS = s; };
/** @param {string | null} c la clave (scClave) del brief que armó SC_SEL, o null */
export const ponerBriefPropuesto = c => { SC_BRIEF = c; };
export const scNombre = B2 => [B2.cli || 'Sin cliente', B2.camp].filter(Boolean).join(' · ');
export const scNombreActual = x => x?.nombre || scNombre(scBrief());

export const scBrief = () => ({
  cli: $('scCli').value.trim(), camp: $('scCamp').value.trim(),
  comuna: $('scComuna').value, nicho: $('scNicho').value, red: $('scRed').value,
  min: leerCampoNum($('scMin')) || 0, pres: leerCampoNum($('scPres')) || 0,
  pz: Math.max(1, +$('scPz').value || 1), soloDesp: $('scSoloDesp').checked,
  tramos: [...SC_TRAMOS],
});
// dos briefs son el mismo si piden lo mismo: las categorías son un Set, así que van ordenadas
export const scClave = B2 => JSON.stringify({...B2, tramos: [...B2.tramos].sort()});
// lo que se le paga a un creador: su tarifa declarada, o el costo por creador de Ajustes
export const scCosto = p => costoDe(p, CFG);
export const scAlcance = p => alcEsp(p) || 0;
export const scEmv = (p, pz) => scAlcance(p) * pz * CFG.emv_imp;

export const scCandidatos = B2 => calzanConBrief(P, B2);
// Lo elegido con el brief de la pantalla, y su alcance y EMV esperados (los KPIs, el texto y la vista de la propuesta).
export const scTotales = () => {
  const B2 = scBrief(), ps = SC_SEL.map(id => PID.get(id)).filter(Boolean);
  return { B2, ps, alc: ps.reduce((a,p) => a + scAlcance(p)*B2.pz, 0), emv: ps.reduce((a,p) => a + scEmv(p, B2.pz), 0) };
};
/**
 * Las opciones de un selector (Comuna, Contenido) con cuántos creadores tiene cada valor: primero la vacía (`cero`) y
 * después el que más tiene; los empates, en el orden de P o como diga `desempate` (Creadores, por nombre).
 */
export const opcionesConConteo = (campo, cero, desempate = () => 0) => {
  const t = {};
  P.forEach(p => { const v = campo(p); if (v) t[v] = (t[v]||0)+1; });
  return `<option value="">${cero}</option>` + Object.entries(t).sort((a,b) => b[1]-a[1] || desempate(a[0], b[0]))
    .map(([k,n2]) => `<option value="${esc(k)}">${esc(k)} (${n2})</option>`).join('');
};
export const scPintarBrief = () => {
  if (!$('scComuna').dataset.listo) {
    $('scComuna').innerHTML = opcionesConConteo(p => p.comuna, 'Cualquiera');
    $('scNicho').innerHTML = opcionesConConteo(p => p.contacto?.nicho, 'Cualquiera');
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
    agencia.`;
};
