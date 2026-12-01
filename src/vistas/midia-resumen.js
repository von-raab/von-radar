// S88 · Lo de "Mi día" que se ve fuera de su vista: el número de vencidos en la barra (#navMiDia) y la
// línea "Mi día: 3 vencidos · 2 para hoy →" al final del banner de alertas del Home. Viene al entrar (la vista,
// vistas/midia.js, carga aparte): arma lo de cada persona con lo que ya hay en memoria (itemsDe), sin pedir nada a la
// base. Los vencidos son pasos y piezas comprometidas: no dependen de esperando_cliente, que pide solo la vista.
// Se pone al día con los cambios en vivo (`radar:datos`), las tareas (`radar:pasos`), las fechas de las piezas
// (`radar:plan`), los recordatorios (`radar:recordatorios`, S89) y al volver a la pestaña (puede haber cambiado el día).
import { esc } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { hoyISO } from '../ui/fechas.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { irA } from '../ui/navegacion.js';
import { T, P, D, YO, CFG, todasCampanas } from '../app/estado.js';
import { estadoDe } from '../calculo/seguimiento.js';
import { itemsMiDia, contarVencidos, resumenMiDia, vencidosTxt } from '../calculo/midia.js';
import { revisionDe } from '../calculo/cruce.js';
import { pasosLeidos } from './alertas.js';
import { recordatoriosParaMiDia } from './recordatorios.js';

/**
 * Los creadores de cada campaña (de `hist`, con su estado y su responsable de S84) y las piezas publicadas que hay en
 * memoria (`top_posts` con su campaña), con la forma que pide itemsMiDia.
 */
export const creadoresEnMemoria = () => {
  const porId = new Map(todasCampanas().map(c => [c.id, c]));
  const campanaDe = id => porId.get(id) || null;
  /** @type {any[]} */ const creadores = [];
  /** @type {any[]} */ const piezas = [];
  for (const p of P) {
    const ids = Array.isArray(p.ids) && p.ids.length ? p.ids.map(String) : null;
    for (const h of p.hist || []) {
      if (h?.cid == null) continue;
      creadores.push({ campana_id: h.cid, persona_id: String(p.id), ids, usuario: p.u ?? null, estado: estadoDe(h),
        responsable: typeof h.resp === 'string' ? h.resp : null });
    }
    // S94: con lo que le falta según el cruce con el export (con el brief y los Ajustes de ahora)
    for (const t of p.top_posts || []) if (t?.cid) piezas.push({ campana_id: t.cid, persona_id: String(p.id), link: t.link ?? null,
      chequeo: revisionDe(t, campanaDe(t.cid), CFG) });
  }
  return { creadores, piezas };
};

/**
 * Lo de "Mi día" de una persona (por defecto, quien entró) con lo que hay en memoria. `esperando`: las filas de la RPC
 * esperando_cliente, si ya se leyeron. Los despachos solo están si la carga los trajo (un admin, en B).
 * @param {string | null | undefined} [yo] @param {any[]} [esperando]
 */
export const itemsDe = (yo = YO.id, esperando = []) => itemsMiDia({
  yo, hoy: hoyISO(), campanas: todasCampanas(), responsables: T.responsables, ...creadoresEnMemoria(),
  pasos: pasosLeidos(), plan: T.plan, propuestas: T.propuestas, esperando,
  // S89: los recordatorios son de cada uno: en el día de otra persona (un admin que mira) no hay
  despachos: D.meta?.despachos?.filas || [], recordatorios: yo && yo === YO.id ? recordatoriosParaMiDia() : [], cfg: CFG,
});

/**
 * La línea del banner del Home: un botón que lleva a Mi día, o nada si no hay vencidos ni algo para hoy.
 * @param {import('../calculo/midia.js').ItemsMiDia} [items] lo de Mi día, si ya se armó
 */
export const lineaMiDia = (items) => {
  if (!YO.id) return '';
  const t = resumenMiDia(items || itemsDe());
  return t ? `<button type="button" class="hal-midia" data-accion="midia-ir"><span class="hal-midia-txt">${esc(t)}</span><span
    class="hal-midia-ir" aria-hidden="true">→</span></button>` : '';
};

/**
 * El número de vencidos en la entrada de la barra (y la línea del Home, si está a la vista). Lo de Mi día se arma una
 * sola vez por llamada (recorre todo lo que hay en memoria) y solo si algo de eso está a la vista.
 */
export const pintarCuentaMiDia = () => {
  /** @type {import('../calculo/midia.js').ItemsMiDia | undefined} */ let items;
  const losItems = () => (items ??= itemsDe());
  const c = $('navMiDia')?.querySelector('.cuenta');
  if (c) {
    const n = YO.id ? contarVencidos(losItems()) : 0;
    c.hidden = !n;
    c.innerHTML = n ? `<span aria-hidden="true">${n}</span><span class="md-sr">${esc(vencidosTxt(n))}</span>` : '';
  }
  // la línea del Home: se cambia solo su texto (si tiene el foco, no lo pierde). Si no estaba, va al final del banner,
  // debajo de la cabecera (como la pinta pintarAlertas): la que llega con los pasos no corre la cabecera (S44)
  const banner = $('hAlertas');
  if (!banner) return;
  const linea = banner.querySelector('.hal-midia'), html = YO.id ? lineaMiDia(losItems()) : '';
  if (!html) { linea?.remove(); return; }
  const t = /** @type {HTMLElement | null} */ (linea?.querySelector('.hal-midia-txt'));
  if (t) { t.textContent = resumenMiDia(losItems()) || ''; return; }
  banner.insertAdjacentHTML('beforeend', html);
};

/** Se llama una vez, al arrancar (main.js). */
export const montarResumenMiDia = () => {
  acciones({ 'midia-ir': () => { sfx('nav'); void irA('midia'); } });
  ['radar:datos', 'radar:pasos', 'radar:plan', 'radar:recordatorios'].forEach(ev => document.addEventListener(ev, pintarCuentaMiDia));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pintarCuentaMiDia(); });
  pintarCuentaMiDia();
};
