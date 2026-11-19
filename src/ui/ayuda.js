// "Atajos y ayuda" (S66, solo en B): el botón "?" de la barra, la tecla ? fuera de un campo, "Atajos de teclado" en ⌘K
// o "Atajos y ayuda" del menú abren un <dialog> modal con los atajos del teclado, el enlace al manual (/manual.html,
// desde S75) y "Ver el tutorial guiado".
// Es un <dialog> como la paleta: atrapa el foco, Escape lo cierra y el foco vuelve adonde estaba. En A no se abre.
// S90: la lista ya no va escrita a mano en index.html: se arma desde el registro (calculo/atajos.js), agrupada por
// "En todo el Radar", "En una lista" y "En una ficha", y trae el interruptor "Atajos de una sola tecla" (WCAG 2.1.4).
// La tecla ? va por el keydown único de ui/atajos.js.
import { esB } from './version.js';
import { esc } from './formato.js';
import { nombreMenu } from './permisos.js';
import { ATAJOS, agruparAtajos } from '../calculo/atajos.js';
import { esMac, unaTeclaActiva, fijarUnaTecla, registrarAtajos } from './atajos.js';

/** El manual del Radar, dentro del Radar (S75): el build lo arma desde docs/manual-del-radar.md. */
export const MANUAL_URL = '/manual.html';

// Táctil y sin mouse: el celular (y un iPad, con o sin teclado; por eso la lista de atajos no se esconde).
const esTactil = () => typeof matchMedia === 'function' && matchMedia('(hover:none) and (pointer:coarse)').matches;

const NOTA_GRUPO = {
  lista: 'En Creadores, Scouting y los creadores de una campaña.',
  ficha: 'Con un creador, una campaña o una propuesta abierta.',
};

/** Las teclas de un atajo en <kbd>: "⌘ K", "G luego D", "Shift + clic". @param {string[]} teclas @param {boolean} mac */
const teclasHTML = (teclas, mac) => teclas.map(paso => {
  const p = paso.split('+');
  const raton = p[p.length - 1] === 'clic';
  return p.map(x => x === 'clic' ? 'clic' : `<kbd>${esc(x === 'Mod' ? (mac ? '⌘' : 'Ctrl') : x)}</kbd>`).join(raton ? ' + ' : ' ');
}).join(' luego ');

/**
 * La hoja de atajos (lo de adentro de `.ay-atajos`), desde el registro. Con los de una tecla apagados, esos quedan
 * marcados "Apagado".
 * @param {{esMac: boolean, unaTecla: boolean}} o
 */
export const hojaAtajos = ({ esMac: mac, unaTecla }) => agruparAtajos(ATAJOS).map(g => `<section class="ay-grupo" aria-labelledby="ayG-${g.ambito}">
    <h3 id="ayG-${g.ambito}">${esc(g.titulo)}</h3>${NOTA_GRUPO[g.ambito] ? `<p class="ay-donde">${esc(NOTA_GRUPO[g.ambito])}</p>` : ''}
    <dl>${g.atajos.map(a => {
      const off = a.unaTecla && !unaTecla;
      return `<div${off ? ' class="ay-off"' : ''}><dt>${teclasHTML(a.teclas, mac)}</dt><dd>${esc(a.texto)}${
        off ? ' <span class="ay-apagado">Apagado</span>' : ''}</dd></div>`;
    }).join('')}</dl>
  </section>`).join('');

/**
 * @param {{abrirTutorial: () => unknown}} o qué hace "Ver el tutorial guiado" (main.js abre Kal.AI en recorrido)
 * @returns {() => void} abre la ayuda (en B); la usan "Atajos y ayuda" del menú Más (S75) y ⌘K (S90)
 */
export const montarAyuda = ({ abrirTutorial }) => {
  const dlg = /** @type {HTMLDialogElement | null} */ (document.getElementById('ayuda'));
  if (!dlg) return () => {};
  dlg.querySelectorAll('[data-manual]').forEach(a => a.setAttribute('href', MANUAL_URL));
  const interruptor = /** @type {HTMLInputElement | null} */ (document.getElementById('ayUnaTecla'));

  const pintar = () => {
    const lista = dlg.querySelector('.ay-atajos');
    const on = unaTeclaActiva();
    if (lista) lista.innerHTML = hojaAtajos({ esMac: esMac(), unaTecla: on });
    if (interruptor) interruptor.checked = on;
  };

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
    pintar();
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
  // S90: "Atajos de una sola tecla" (preferencia de este aparato): la hoja marca al tiro cuáles quedan apagados
  interruptor?.addEventListener('change', () => { fijarUnaTecla(interruptor.checked); pintar(); });
  // la tecla ?: con algo encima (la paleta, Kal.AI) o con el interruptor apagado no llega (ui/atajos.js)
  registrarAtajos({ ayuda: () => abrir() });
  document.addEventListener('radar:diseno', () => { if (!esB()) cerrar(); });
  return abrir;
};
