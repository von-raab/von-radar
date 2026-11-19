// S55 · "Enviar formulario" de un creador, en la vista de la campaña (solo en B; campana.js pone el botón por fila).
//
// Un <dialog> modal (fuera de #cvCuerpo: si la vista se repinta por un cambio en vivo, el enlace recién creado no se
// pierde) con:
//   * el componente "Copiar enlace" de S53 (ui/enlace-publico.js) para un enlace tipo 'formulario' de ese creador
//     en esa campaña, que vence con el fin de la campaña (o a los 30 días) y sirve para 3 envíos;
//   * la última respuesta del creador: si aceptó, sus datos de envío (respuestas_formulario, que la RLS deja leer a
//     los miembros, como contactos). Se leen al abrir: no viajan con la carga ni a la copia local.
import { esc, fechaHora } from '../ui/formato.js';
import { acciones } from '../ui/acciones.js';
import { esB } from '../ui/version.js';
import { montarEnlacePublico } from '../ui/enlace-publico.js';
import { venceFormulario, datosEnvio } from '../calculo/formulario.js';
import { leerRespuestas } from '../datos/formularios.js';
import { leerCampanaCreadores } from '../datos/trabajo.js';
import { barra, esqueleto, errorBloque } from '../ui/esqueleto.js';

/** Los usos de un enlace de formulario: puede corregir lo que mandó hasta dos veces. */
export const MAX_ENVIOS = 3;

let dlg = /** @type {HTMLDialogElement | null} */ (null);
let volver = /** @type {Element | null} */ (null);
let ABIERTO = /** @type {{campana: any, p: any} | null} */ (null);

const fechaLarga = iso => new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });

const dialogo = () => {
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.className = 'cv-fdlg';
  dlg.id = 'cvFormDlg';
  dlg.setAttribute('aria-labelledby', 'cvFormTit');
  document.body.append(dlg);
  dlg.addEventListener('close', () => {
    ABIERTO = null;
    if (dlg) dlg.innerHTML = '';
    if (volver instanceof HTMLElement && volver.isConnected) volver.focus({ preventScroll: true });
    volver = null;
  });
  // clic en el velo (fuera de la caja): cierra
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg?.close(); });
  return dlg;
};

/**
 * La última respuesta del creador (S95: la dirección completa con comuna y región, la variante, la referencia y, si
 * la campaña lo pedía, que aceptó no publicar sin aprobación).
 * @param {any[]} filas las respuestas, la más nueva primero @returns {string}
 */
export const respuestaHTML = filas => {
  const r = filas[0];
  if (!r) return '<p class="cv-fvacia" id="cvFormResp">Todavía no responde. Cuando lo haga, lo verás acá y en la fila del creador.</p>';
  const otras = filas.length > 1 ? `<p class="cv-fnota">Envió ${filas.length} veces; esta es la última.</p>` : '';
  if (!r.acepta) return `<div id="cvFormResp"><p class="cv-fest no">No acepta · ${esc(fechaHora(r.created_at))}</p>${otras}</div>`;
  return `<div id="cvFormResp">
    <p class="cv-fest si">Acepta · ${esc(fechaHora(r.created_at))}</p>
    <dl class="cv-fdatos">
      ${datosEnvio(r).map(([lbl, v]) => `<div><dt>${esc(lbl)}</dt><dd>${esc(v)}</dd></div>`).join('')}
    </dl>
    ${r.acepta_aprobacion ? '<p class="cv-fest si cv-faprob">Aceptó no publicar sin aprobación de la marca.</p>' : ''}
    <p class="cv-fnota">Con consentimiento para usarlos en el envío de esta campaña.</p>${otras}
  </div>`;
};

const pintarRespuesta = async (sec, campanaId, ids) => {
  sec.innerHTML = esqueleto('Leyendo la respuesta…', `<div class="cv-fdatos">${[140, 220, 120].map(a => barra(a, 14)).join('')}</div>`);
  try {
    const filas = await leerRespuestas(campanaId, ids);
    if (ABIERTO?.campana.id !== campanaId) return;
    sec.innerHTML = respuestaHTML(filas);
  } catch {
    sec.innerHTML = errorBloque({ que: 'la respuesta', clave: 'formulario', accion: 'cv-form-releer' });
  }
};

/**
 * Abre "Enviar formulario" para un creador de una campaña. Solo en B.
 * @param {{id: string, hasta?: string|null, nombre?: string}} campana
 * @param {{id: string, ids?: string[], u?: string}} p la persona
 */
export const abrirFormularioCreador = async (campana, p) => {
  if (!esB()) return;
  const d = dialogo();
  volver = document.activeElement;
  ABIERTO = { campana, p };
  const ids = p.ids?.length ? p.ids : [p.id];
  const vence = venceFormulario(campana.hasta ?? null, new Date());
  d.innerHTML = `<div class="cv-fcaja">
      <div class="cv-fcab">
        <h2 id="cvFormTit">Formulario para @${esc(p.u || '')}</h2>
        <button type="button" class="cv-fcerrar" data-accion="cv-form-cerrar" aria-label="Cerrar"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg></button>
      </div>
      <p class="cv-fintro">Ve la marca, la campaña, las fechas y el brief, y responde si acepta. Si acepta, deja sus
        datos de envío. Sirve para ${MAX_ENVIOS} envíos y vence el ${esc(fechaLarga(vence))}.</p>
      <div id="cvFormEnlace"></div>
      <section class="cv-fresp" aria-labelledby="cvFormRespTit">
        <h3 id="cvFormRespTit">Respuesta</h3>
        <div id="cvFormRespCont"></div>
      </section>
    </div>`;
  if (!d.open) d.showModal();
  /** @type {HTMLElement} */ (d.querySelector('#cvFormTit')).setAttribute('tabindex', '-1');
  /** @type {HTMLElement} */ (d.querySelector('#cvFormTit')).focus();
  const resp = /** @type {HTMLElement} */ (d.querySelector('#cvFormRespCont'));
  void pintarRespuesta(resp, campana.id, ids);
  // el enlace va a la fila de campana_creadores (en una persona fundida, el id que está en la campaña)
  let personaId = ids[0];
  try {
    const enCamp = await leerCampanaCreadores(campana.id);
    personaId = ids.find(x => enCamp.includes(x)) || personaId;
  } catch { /* si no se pudo leer, el primero: crear el enlace dirá si falla */ }
  if (ABIERTO?.p !== p) return;
  await montarEnlacePublico(/** @type {HTMLElement} */ (d.querySelector('#cvFormEnlace')), {
    tipo: 'formulario', campanaId: campana.id, personaId, expiraEn: vence, maxUsos: MAX_ENVIOS,
  });
};

let montado = false;
/** Los clics del diálogo. campana.js lo llama en su montar. */
export const montarFormularioCreador = () => {
  if (montado) return;
  montado = true;
  acciones({
    'cv-form-cerrar': () => dlg?.close(),
    'cv-form-releer': () => {
      const sec = dlg?.querySelector('#cvFormRespCont');
      if (ABIERTO && sec instanceof HTMLElement) {
        void pintarRespuesta(sec, ABIERTO.campana.id, ABIERTO.p.ids?.length ? ABIERTO.p.ids : [ABIERTO.p.id]);
      }
    },
  });
};

/** Cierra el diálogo (al pasar a A o salir de la campaña). */
export const cerrarFormularioCreador = () => { if (dlg?.open) dlg.close(); };
