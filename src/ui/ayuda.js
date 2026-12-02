// "Atajos y ayuda" (S66, solo en B): el botón "?" de la barra, o la tecla ? fuera de un campo, abre un <dialog> modal
// con los atajos del teclado, el enlace al manual (/manual.html, desde S75) y "Ver el tutorial guiado".
// Es un <dialog> como la paleta: atrapa el foco, Escape lo cierra y el foco vuelve adonde estaba. En A no se abre.
import { esB } from './version.js';
import { nombreMenu } from './permisos.js';

/** El manual del Radar, dentro del Radar (S75): el build lo arma desde docs/manual-del-radar.md. */
export const MANUAL_URL = '/manual.html';

const esMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
// Táctil y sin mouse: el celular (y un iPad, con o sin teclado; por eso la lista de atajos no se esconde).
const esTactil = () => typeof matchMedia === 'function' && matchMedia('(hover:none) and (pointer:coarse)').matches;
const escribiendo = t => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"]');

/**
 * @param {{abrirTutorial: () => unknown}} o qué hace "Ver el tutorial guiado" (main.js abre Kal.AI en recorrido)
 * @returns {() => void} abre la ayuda (en B); la usa "Atajos y ayuda" del menú Más (S75)
 */
export const montarAyuda = ({ abrirTutorial }) => {
  const dlg = /** @type {HTMLDialogElement | null} */ (document.getElementById('ayuda'));
  if (!dlg) return () => {};
  const mod = esMac() ? '⌘' : 'Ctrl';
  dlg.querySelectorAll('[data-atajo-mod]').forEach(k => { k.textContent = mod; });
  dlg.querySelectorAll('[data-manual]').forEach(a => a.setAttribute('href', MANUAL_URL));

  // Auditoría 2026-11-17 (hueco-rol-equipo-y-celular-6): en táctil, arriba de los atajos, una línea que dice que son
  // del teclado y adónde ir en el celular. Se decide al abrir (el menú se llama "Más" o "Mi cuenta" según quién entró).
  const notaTactil = () => {
    const lista = dlg.querySelector('.ay-atajos');
    let nota = dlg.querySelector('[data-nota-tactil]');
    if (!esTactil()) { nota?.remove(); return; }
    if (!lista) return;
    if (!nota) {
      nota = document.createElement('p');
      nota.className = 'ay-nota';
      /** @type {HTMLElement} */ (nota).dataset.notaTactil = '';
      lista.before(nota);
    }
    nota.textContent = `Los atajos son para el teclado; en el celular usa la lupa de arriba y el menú ${nombreMenu()}.`;
  };

  /** @type {Element | null} */ let volver = null;
  const abrir = () => {
    if (!esB() || dlg.open) return;
    volver = document.activeElement;
    notaTactil();
    dlg.showModal();
  };
  const cerrar = () => { if (dlg.open) dlg.close(); };
  dlg.addEventListener('close', () => {
    if (volver instanceof HTMLElement && volver.isConnected) volver.focus();
    volver = null;
  });
  document.getElementById('bAyuda')?.addEventListener('click', e => { e.stopPropagation(); abrir(); });
  document.getElementById('ayudaX')?.addEventListener('click', cerrar);
  // el contenido va en una caja interna: un clic con el dialog de destino es el velo
  dlg.addEventListener('click', e => { if (e.target === dlg) cerrar(); });
  document.getElementById('ayudaTutorial')?.addEventListener('click', () => { cerrar(); abrirTutorial(); });
  document.addEventListener('keydown', e => {
    if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || !esB() || escribiendo(e.target)) return;
    // con otra cosa encima (la paleta, Kal.AI, una ficha) la tecla no abre nada
    if (document.querySelector('dialog[open]') || document.getElementById('tutw')?.classList.contains('on')) return;
    e.preventDefault();
    abrir();
  });
  document.addEventListener('radar:diseno', () => { if (!esB()) cerrar(); });
  return abrir;
};
