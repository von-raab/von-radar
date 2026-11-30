// S100 · "Historias capturadas" en la vista de una campaña (solo B): las historias de Instagram de sus creadores que la
// captura automática (supabase/functions/captura) guardó porque coinciden con la campaña. Miniaturas (URL firmada de
// Storage, 1 h) con el creador, la fecha y hora de Chile y qué coincidió ("Menciona @marca", "#hashtag", "Enlace",
// "Colaboración pagada"); sin imagen, el recuadro con la fecha. Arriba, que pueden faltar: es una ayuda, no la prueba.
//
// Solo si la captura está configurada (APIFY_TOKEN) y encendida y hay alguna: si no, la sección no existe (queda
// `hidden` y vacía) y ni siquiera se lee la base. Lo puro está en calculo/historias-capturadas.js; la lectura, en
// datos/historias-capturadas.js; el CSS, en estilos/pantallas/campanas-publicaciones-y-lote.css (bloque S100).
// La pinta la vista de la campaña (vistas/campana/pintar.js).
import { esc } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { acciones } from '../ui/acciones.js';
import { sfx } from '../ui/sonido.js';
import { estadoCaptura, estadoCapturaGuardado } from '../datos/captura.js';
import { leerHistorias, urlsFirmadas } from '../datos/historias-capturadas.js';
import { seccionHistoriasVisible, coincidenciasTxt, fechaHoraHistoria, ordenarHistorias, NOTA_HISTORIAS }
  from '../calculo/historias-capturadas.js';

/** Las que se ven de entrada; "Ver las N" muestra todas. */
const DE_ENTRADA = 12;
/** Por campaña: {estado: 'leyendo' | 'ok' | 'error', filas, urls, todas}. */
const HC = new Map();

/** @type {{campana: () => any, creadores: () => {p: any}[]}} */
let CTX;

const arroba = (/** @type {unknown} */ u) => { const x = String(u ?? '').trim().replace(/^@+/, ''); return x ? '@' + x : 'Un creador'; };
const quienDe = (/** @type {string} */ pid) => arroba(CTX.creadores().find(f => f.p?.id === pid)?.p?.u);

const leer = async (/** @type {string} */ cid) => {
  const antes = HC.get(cid);
  HC.set(cid, { estado: 'leyendo', filas: antes?.filas || [], urls: antes?.urls || new Map(), todas: !!antes?.todas });
  try {
    const filas = ordenarHistorias(await leerHistorias(cid));
    const urls = await urlsFirmadas(filas.map(f => f.imagen).filter(Boolean));
    HC.set(cid, { estado: 'ok', filas, urls, todas: !!antes?.todas });
  } catch {
    HC.set(cid, { estado: 'error', filas: [], urls: new Map(), todas: false });
  }
  repintar(cid);
};

/** Una historia: la miniatura (o el recuadro con la fecha), el creador, cuándo y qué coincidió. */
const itemHTML = (/** @type {any} */ h, /** @type {Map<string, string>} */ urls, /** @type {any} */ c) => {
  const quien = quienDe(h.persona_id);
  const cuando = fechaHoraHistoria(h.publicada_en || h.creada);
  const url = h.imagen ? urls.get(h.imagen) : null;
  const chips = coincidenciasTxt(h, c);
  return `<li class="hc-item">
    <figure class="hc-fig">
      ${url ? `<img class="hc-img" src="${esc(url)}" alt="Historia de ${esc(quien)}, ${esc(cuando)}" loading="lazy" width="108" height="192">`
        : `<div class="hc-img hc-sinimg" role="img" aria-label="Historia de ${esc(quien)}, ${esc(cuando)}, sin imagen guardada"><span>${esc(cuando)}</span></div>`}
      <figcaption><b>${esc(quien)}</b><time datetime="${esc(h.publicada_en || h.creada || '')}">${esc(cuando)}</time>${
        h.tipo === 'video' ? '<span class="hc-tipo">Video</span>' : ''}</figcaption>
    </figure>
    ${chips.length ? `<ul class="hc-chips" aria-label="Qué coincidió con la campaña">${chips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
  </li>`;
};

/** Lo de adentro de la sección, o '' si no se muestra. */
const contenidoHTML = (/** @type {any} */ c) => {
  const x = HC.get(c.id);
  if (!x || x.estado !== 'ok' || !seccionHistoriasVisible(estadoCapturaGuardado(), x.filas.length)) return '';
  const n = x.filas.length;
  const vistas = x.todas ? x.filas : x.filas.slice(0, DE_ENTRADA);
  return `<div class="cv-bcab"><h2 id="cvHisTit">Historias capturadas</h2><span>${n} ${n === 1 ? 'historia' : 'historias'}</span></div>
    <p class="hc-nota">${esc(NOTA_HISTORIAS)}</p>
    <ul class="hc-lista">${vistas.map(h => itemHTML(h, x.urls, c)).join('')}</ul>
    ${n > vistas.length ? `<button type="button" class="pbtn sec chico" data-accion="cv-his-todas">Ver las ${n}</button>` : ''}`;
};

/** Pinta la sección si esa campaña sigue a la vista; sin nada que mostrar, la deja escondida y vacía. */
const repintar = (/** @type {string} */ cid) => {
  const c = CTX?.campana();
  if (!c || c.id !== cid) return;
  const el = $('cvHistorias'); if (!el) return;
  const html = contenidoHTML(c);
  el.innerHTML = html;
  el.hidden = !html;
};

/**
 * Lo de adentro de la sección (vistas/campana.js lo pone en #cvHistorias, escondida si viene vacío). La primera vez
 * por campaña pregunta el estado de la captura y, solo si está configurada y encendida, lee las historias.
 */
export const historiasCapturadasHTML = () => {
  const c = CTX?.campana();
  if (!c) return '';
  if (!HC.has(c.id)) {
    HC.set(c.id, { estado: 'esperando', filas: [], urls: new Map(), todas: false });
    estadoCaptura().then(e => {
      if (seccionHistoriasVisible(e, 1)) void leer(c.id);
      else HC.delete(c.id);   // apagada: la próxima vez que se abra, vuelve a preguntar
    }, () => { HC.delete(c.id); });
  }
  return contenidoHTML(c);
};

/** Al volver a abrir una campaña: otra corrida pudo traer historias nuevas (y las URLs firmadas vencen a la hora). */
export const releerHistorias = (/** @type {string} */ cid) => {
  if (HC.get(cid)?.estado === 'ok' || HC.get(cid)?.estado === 'error') void leer(cid);
};

/** vistas/campana.js lo llama en su montarCampana(). @param {typeof CTX} ctx */
export const montarHistoriasCapturadas = ctx => {
  CTX = ctx;
  acciones({
    'cv-his-todas': () => {
      const c = CTX.campana(); const x = c && HC.get(c.id); if (!x) return;
      sfx('tick');
      x.todas = true;
      repintar(c.id);
    },
  });
};
