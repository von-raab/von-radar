// El cruce con el export en la vista de una campaña (S94, solo en B): debajo de las cifras, de qué fecha son ("Cifras
// del export al 12 nov · a mano el 15 nov · Apify hoy"), lo que dejó el cruce ("El export del 12 nov marcó 6 piezas
// como publicadas; 3 vencieron sin post; 2 sin #ad", cada parte lleva a su grupo) y "Revisar publicaciones", que corre
// el cruce de la base para esta campaña (datos/cruce.js) con Deshacer de lo que asignó.
// Todo sale de lo que hay en memoria (las publicaciones leídas de la campaña, T.plan, CFG): calculo/cruce.js y
// calculo/frescura.js. vistas/campana.js lo pinta (cruceHTML) y lo repinta con las cifras (repintarCruce).
import { esc } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { hoyISO } from '../ui/fechas.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { resumenCruce, textoResumenCruce, textoRevision } from '../calculo/cruce.js';
import { lineaCifras, fechaExport } from '../calculo/frescura.js';
import { CFG, T, todasCampanas } from '../estado.js';
import { cruzarPublicaciones, soltarAsignadas } from '../datos/cruce.js';
import { piezasDeCampana, releerPiezas, resaltarPiezas } from './publicaciones.js';
import { releerPlan } from './plan.js';

/** Lo que la vista de la campaña le pasa a esta parte. @type {{campana: () => any} | null} */
let CTX = null;
const REVISANDO = new Set();   // las campañas con "Revisar publicaciones" en curso

/** La fecha más nueva de una lista (AAAA-MM-DD), o null. @param {unknown[]} l */
const masNueva = l => l.filter(x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x)).map(x => String(x).slice(0, 10)).sort().pop() ?? null;

/** De qué fecha son las cifras de la campaña: la carga del export, lo registrado a mano y lo que trajo Apify. */
const fechasDe = c => {
  const piezas = piezasDeCampana(c.id);
  return {
    export: c.origen === 'radar' ? (piezas.some(x => x.extra?.origen !== 'radar') ? fechaExport(todasCampanas()) : null)
      : c.carga || fechaExport(todasCampanas()),
    mano: masNueva(piezas.filter(x => x.extra?.origen === 'radar').map(x => x.fecha)),
    captura: masNueva(piezas.map(x => x.extra?.captura?.fecha)),
  };
};

/** Lo que dejó el cruce en la campaña, con lo que hay en memoria. */
const resumenDe = c => resumenCruce({ campanaId: c.id, piezas: piezasDeCampana(c.id), plan: T.plan, cfg: CFG,
  hoy: hoyISO(), campana: c });

const ARIA_GRUPO = {
  publicadas: 'Ver las piezas comprometidas', vencidas: 'Ver las piezas comprometidas',
  sinDivulgacion: 'Ver las publicaciones sin #ad', sinHashtag: 'Ver las publicaciones sin el hashtag de la campaña',
  sinMencion: 'Ver las publicaciones sin la mención de la marca',
};

const interiorHTML = c => {
  const hoy = hoyISO();
  const linea = lineaCifras({ ...fechasDe(c), hoy });
  const f = fechasDe(c);
  const partes = textoResumenCruce(resumenDe(c), f.export || hoy);
  const revisando = REVISANDO.has(c.id);
  return `${linea ? `<p class="cv-fresca${linea.viejo ? ' vieja' : ''}" id="cvFresca">${esc(linea.texto)}</p>` : ''}
    ${partes.length ? `<p class="cv-cruce-res" id="cvCruceRes">${partes.map(x =>
      `<button type="button" class="lnk" data-accion="cv-cruce-ir" data-grupo="${x.grupo}"
        aria-label="${esc(x.texto)}. ${esc(ARIA_GRUPO[x.grupo])}">${esc(x.texto)}</button>`).join('<span aria-hidden="true">; </span>')}</p>` : ''}
    <button type="button" class="pbtn sec chico" id="cvRevisar" data-accion="cv-revisar"${revisando ? ' disabled aria-busy="true"' : ''}>${
      revisando ? 'Revisando…' : 'Revisar publicaciones'}</button>`;
};

/** El bloque entero (lo pinta vistas/campana.js debajo de las cifras). @param {any} c */
export const cruceHTML = c => `<div class="cv-cruce" id="cvCruce" role="group" aria-label="De qué fecha son las cifras">${interiorHTML(c)}</div>`;

/** Lo repinta con lo que hay en memoria (las cifras cambiaron, se leyeron las publicaciones o el plan). */
export const repintarCruce = () => {
  const c = CTX?.campana(); const el = $('cvCruce');
  if (!c || !el) return;
  const foco = document.activeElement?.id === 'cvRevisar';
  el.innerHTML = interiorHTML(c);
  if (foco) $('cvRevisar')?.focus({ preventScroll: true });
};

/** Lleva al grupo: las piezas comprometidas, o las publicaciones a las que les falta algo (resaltadas). */
const irAGrupo = grupo => {
  const c = CTX?.campana(); if (!c) return;
  sfx('nav');
  if (grupo === 'publicadas' || grupo === 'vencidas') {
    $('cvPlan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('cvPlanTit')?.focus?.({ preventScroll: true });
    return;
  }
  const r = resumenDe(c);
  resaltarPiezas(c.id, r.ids[grupo] || []);
  $('cvPubs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('cvPubTit')?.focus?.({ preventScroll: true });
};

const queRevisar = c => `revisar publicaciones de «${c.nombre}»`;

const revisar = async () => {
  const c = CTX?.campana(); if (!c || REVISANDO.has(c.id)) return;
  REVISANDO.add(c.id); repintarCruce();
  const r = await guardando(cruzarPublicaciones(c.id), 'la revisión de las publicaciones', { id: c.id });
  REVISANDO.delete(c.id);
  if (!r.ok) { repintarCruce(); sfx('nada'); return; }
  const res = r.valor?.campanas?.[c.id] || {};
  const ids = Array.isArray(res.asignadas_ids) ? res.asignadas_ids.map(Number) : [];
  // lo que cambió en la base: las publicaciones (asignadas y revisadas) y las piezas comprometidas que quedaron publicadas
  releerPiezas(c.id);
  await releerPlan(c.id);
  repintarCruce();
  sfx(ids.length ? 'listo' : 'click');
  avisar(textoRevision(res), ids.length ? {
    que: queRevisar(c),
    deshacer: async () => {
      const g = await guardando(soltarAsignadas(ids, c.id), 'las publicaciones de la campaña', { id: c.id });
      if (!g.ok) return false;
      releerPiezas(c.id);
      await releerPlan(c.id);
      repintarCruce();
      return true;
    },
  } : {});
};

/**
 * Se llama una vez, al montar la vista de la campaña.
 * @param {{campana: () => any}} ctx
 */
export const montarCruce = ctx => {
  CTX = ctx;
  // las piezas comprometidas cambiaron (publicada, vencida, otra fecha): el resumen también
  document.addEventListener('radar:plan', repintarCruce);
  acciones({
    'cv-revisar': () => { void revisar(); },
    'cv-cruce-ir': el => irAGrupo(/** @type {HTMLElement} */ (el).dataset.grupo || ''),
  });
};
