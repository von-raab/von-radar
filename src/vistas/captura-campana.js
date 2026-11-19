// S102 · La captura automática en la vista de una campaña, solo para un admin (en B): "Captura: US$1,20 de US$6 este
// mes" y "Tope propio para esta campaña", que guarda `campanas.extra.tope_captura_usd` con editarCampana (la versión
// leída; la base deja cambiarlo solo a un admin: trigger campanas_tope_captura). La función `captura` lo respeta
// (supabase/functions/captura/topes.js, topeDeCampana). Vacío = sin tope propio: vale el general de Ajustes.
//
// Solo con la captura configurada (hay token): si no, nada, ni se lee la base. vistas/publicaciones.js pinta el bloque
// (#cvCapCampana) junto a "Actualizar cifras"; lo puro está en calculo/captura.js y el CSS en estilos/b/admin.css.
import { $ } from '../ui/dom.js';
import { esc } from '../ui/formato.js';
import { esB } from '../ui/version.js';
import { avisar } from '../ui/avisos.js';
import { acciones } from '../ui/acciones.js';
import { guardando } from '../ui/guardado.js';
import { prepararCamposNum, leerCampoNum, revisarCampoNum } from '../ui/campos-num.js';
import { esAdmin, cpsCambiar, todasCampanas } from '../estado.js';
import { editarCampana } from '../datos/trabajo.js';
import { estadoCapturaGuardado, leerConfigCaptura, gastoCampana } from '../datos/captura.js';
import { textoGastoCampana, validarTopePropio, textoMonto, configPlana } from '../calculo/captura.js';
import { textoAviso } from '../calculo/avisos.js';

/** Por campaña: lo gastado este mes ('leyendo' mientras llega, null si no se pudo). */
const GASTO = new Map();
/** El tope general por campaña (captura_config.tope_campana_usd), leído una vez por sesión. */
let general = /** @type {number | null} */ (null);
let leyendoGeneral = false;
/** La campaña con el formulario abierto. */
let abierta = /** @type {string | null} */ (null);
const GUARDANDO = new Set();

/** @type {{campana: () => any}} */
let CTX = { campana: () => null };

/** El tope propio de la campaña, o null. @param {any} c */
const propioDe = c => (typeof c?.tope_captura_usd === 'number' && Number.isFinite(c.tope_captura_usd) ? c.tope_captura_usd : null);

const visible = () => esB() && esAdmin() && !!estadoCapturaGuardado()?.configurado;

const leer = async (/** @type {string} */ cid) => {
  GASTO.set(cid, 'leyendo');
  const pedidos = [gastoCampana(cid).then(g => GASTO.set(cid, g), () => GASTO.set(cid, null))];
  if (general == null && !leyendoGeneral) {
    leyendoGeneral = true;
    pedidos.push(leerConfigCaptura().then(e => { general = configPlana(e)?.tope_campana_usd ?? null; }, () => {})
      .finally(() => { leyendoGeneral = false; }));
  }
  await Promise.all(pedidos);
  repintarCapturaCampana();
};

/**
 * El bloque de la campaña (lo de adentro de #cvCapCampana), o '' si no corresponde.
 * @param {any} c la campaña a la vista
 */
export const capturaCampanaHTML = c => {
  if (!c || !visible()) return '';
  if (!GASTO.has(c.id)) { leer(c.id); return ''; }
  const gasto = GASTO.get(c.id);
  if (gasto === 'leyendo') return '';
  const propio = propioDe(c);
  const tope = propio ?? general;
  const linea = gasto == null || tope == null ? 'Captura: no se pudo leer el gasto de este mes'
    : textoGastoCampana({ gastado: gasto, tope, propio: propio != null });
  const abre = abierta === c.id;
  const dis = GUARDANDO.has(c.id) ? ' disabled' : '';
  return `<p class="cvcap-linea"><b id="cvCapGasto">${esc(linea)}</b>
      <button type="button" class="pbtn sec chico" id="cvCapTopeBtn" data-accion="cv-cap-tope" aria-expanded="${abre}"
        aria-controls="cvCapTopeForm">Tope propio para esta campaña</button></p>
    <form id="cvCapTopeForm" novalidate${abre ? '' : ' hidden'}>
      <label for="cvCapTope">Tope del mes de esta campaña
        <span class="cvcap-campo"><input id="cvCapTope" data-num="monto" autocomplete="off" aria-describedby="cvCapTopeDe cvCapTopeMsg"
          value="${propio == null ? '' : esc(String(propio).replace('.', ','))}"
          placeholder="${general == null ? '' : esc(String(general).replace('.', ','))}"><span>US$</span></span></label>
      <button class="pbtn chico" type="submit"${dis}>Guardar</button>
      <button class="pbtn sec chico" type="button" data-accion="cv-cap-cerrar">Cancelar</button>
      <p class="de" id="cvCapTopeDe">Vacío, usa el general${general == null ? '' : ` (${esc(textoMonto(general))})`} de Ajustes → Captura automática.</p>
      <p class="cvcap-msg" id="cvCapTopeMsg" role="alert"></p>
    </form>`;
};

/** Repinta el bloque si esa campaña sigue a la vista. */
export const repintarCapturaCampana = () => {
  const el = $('cvCapCampana'); if (!el) return;
  const c = CTX.campana();
  el.innerHTML = capturaCampanaHTML(c);
  prepararCamposNum(el);
};

/**
 * Pone (o quita, con null) el tope propio de una campaña. Devuelve si se guardó.
 * @param {string} cid @param {number | null} valor
 */
const ponerTope = async (cid, valor) => {
  const c = todasCampanas().find(x => x.id === cid);
  if (!c || GUARDANDO.has(cid)) return false;
  if (propioDe(c) === valor) return true;
  GUARDANDO.add(cid);
  const r = await guardando(editarCampana(cid, { extra: { tope_captura_usd: valor } }, c.version), 'la campaña', { id: cid })
    .finally(() => GUARDANDO.delete(cid));
  if (!r.ok) { repintarCapturaCampana(); return false; }
  cpsCambiar(r.valor);
  repintarCapturaCampana();
  return true;
};

const guardar = async (/** @type {Event} */ ev) => {
  ev.preventDefault();
  const c = CTX.campana(); if (!c) return;
  const input = /** @type {HTMLInputElement} */ ($('cvCapTope'));
  const msg = /** @type {HTMLElement} */ ($('cvCapTopeMsg'));
  if (!revisarCampoNum(input)) return input.focus();
  const v = validarTopePropio(leerCampoNum(input));
  if (!v.ok) { input.setAttribute('aria-invalid', 'true'); msg.textContent = v.mensaje; return input.focus(); }
  const antes = propioDe(c);
  if (antes === v.valor) { abierta = null; return repintarCapturaCampana(); }
  abierta = null;
  if (!await ponerTope(c.id, v.valor)) { abierta = c.id; repintarCapturaCampana(); return; }
  $('cvCapTopeBtn')?.focus();
  const nombre = c.nombre || 'la campaña';
  avisar(textoAviso('tope-captura-campana', v.valor == null ? 'el general' : textoMonto(v.valor)),
    { que: `tope de captura de ${nombre}`, deshacer: () => ponerTope(c.id, antes) });
};

/**
 * Engancha los clics y el formulario (vistas/campana.js lo llama una vez).
 * @param {{campana: () => any}} ctx
 */
export const montarCapturaCampana = ctx => {
  CTX = ctx;
  acciones({
    'cv-cap-tope': () => {
      const c = CTX.campana(); if (!c) return;
      abierta = abierta === c.id ? null : c.id;
      repintarCapturaCampana();
      if (abierta) /** @type {HTMLElement | null} */ ($('cvCapTope'))?.focus();
    },
    'cv-cap-cerrar': () => { abierta = null; repintarCapturaCampana(); $('cvCapTopeBtn')?.focus(); },
  });
  document.addEventListener('submit', e => { if (/** @type {HTMLElement} */ (e.target).id === 'cvCapTopeForm') guardar(e); });
};

/** El tope general cambió en Ajustes: se vuelve a leer la próxima vez. */
export const olvidarTopeGeneral = () => { general = null; };

/** Al volver a abrir una campaña, el gasto se lee de nuevo. @param {string} cid */
export const releerGastoCampana = cid => { GASTO.delete(cid); };
