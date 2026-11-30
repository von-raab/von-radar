// La vista de una campaña (vistas/campana.js): "Armando tu campaña…", la tarjeta que se ve mientras Crear campaña
// guarda de verdad la campaña, sus invitados y sus tareas (vistas/campanas/).
import { esc } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';

/* ---------- "Armando tu campaña…" ----------
   Mientras se guarda de verdad (la campaña, sus invitados, sus tareas) una tarjeta al centro: el nombre, las
   iniciales de los invitados que van entrando y tres líneas que se marcan a medida que cada guardado termina.
   Dura lo que dure el guardado y al menos ARMANDO_MS (un clic acorta ese mínimo, no el guardado). Con
   prefers-reduced-motion no se mueve nada y no se espera ningún mínimo. Sin librerías: CSS
   (pantallas/campanas-campana-y-reportes.css). */
const ARMANDO_MS = 1400;
/**
 * @template T
 * @param {{nombre: string, gente: any[], lineas: string[]}} que
 * @param {(marcar: (i: number) => void) => Promise<T>} trabajo
 * @returns {Promise<T>}
 */
export const ponerEnMarcha = async ({ nombre, gente, lineas }, trabajo) => {
  const el = $('armando');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ver = gente.slice(0, 8);
  el.innerHTML = `<div class="arm-caja" role="dialog" aria-modal="true" aria-label="Armando tu campaña" tabindex="-1">
      <p class="arm-tit">Armando tu campaña…</p>
      <p class="arm-nom">${esc(nombre)}</p>
      <div class="arm-gente" aria-hidden="true">${ver.map((p, i) =>
        `<span class="av trchip ${esc(p.tier || '')}" style="--i:${i}">${esc(p.ini || '')}</span>`).join('')}${
        gente.length > ver.length ? `<span class="arm-mas" style="--i:${ver.length}">+${gente.length - ver.length}</span>` : ''}</div>
      <ul class="arm-lineas">${lineas.map((l, i) => `<li data-i="${i}" style="--i:${i}">${esc(l)}</li>`).join('')}</ul>
    </div>`;
  el.hidden = false;
  // mientras está abierta, el foco queda en la tarjeta (Tab no se va a la página de atrás) y al cerrar vuelve
  // a donde estaba (el botón Crear campaña); si después se abre la campaña, esa vista lo lleva a su título
  const caja = /** @type {HTMLElement} */ (el.querySelector('.arm-caja'));
  const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const atrapar = (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Tab') { e.preventDefault(); caja.focus(); } };
  const retener = (/** @type {FocusEvent} */ e) => { if (!el.contains(/** @type {Node} */ (e.target))) caja.focus(); };
  document.addEventListener('keydown', atrapar, true);
  document.addEventListener('focusin', retener);
  caja.focus({ preventScroll: true });
  let saltar = () => {};
  const minimo = new Promise(r => { saltar = r; setTimeout(r, quieto ? 0 : ARMANDO_MS); });
  el.onclick = () => saltar();
  const marcar = i => el.querySelector(`[data-i="${i}"]`)?.classList.add('ok');
  try {
    const [res] = await Promise.all([trabajo(marcar), minimo]);
    return res;
  } finally {
    document.removeEventListener('keydown', atrapar, true);
    document.removeEventListener('focusin', retener);
    el.hidden = true; el.innerHTML = ''; el.onclick = null;
    if (antes?.isConnected) antes.focus({ preventScroll: true });
  }
};
