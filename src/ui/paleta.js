// El buscador global de B (S41): Ctrl o ⌘ + K, o el botón "Buscar…" de la barra lateral, abre una paleta
// que flota sobre cualquier vista: un campo y los resultados agrupados (creadores, campañas, propuestas y
// vistas o acciones). En A el atajo no hace nada y el botón no se ve.
//
// Accesibilidad, según el patrón combobox de WAI-ARIA: el input lleva role="combobox", aria-controls y
// aria-activedescendant; la lista es un role="listbox" con grupos (role="group") y role="option". El foco
// se queda en el campo (Tab no sale de la paleta: es un <dialog> modal) y vuelve adonde estaba al cerrar
// sin elegir. Flechas para moverse (dan la vuelta), Enter abre, Escape cierra.
//
// Lo puro (el índice y la búsqueda) está en calculo/paleta.js. Acá se arma el índice al abrir —la entrada
// de cada creador se guarda y solo se rehace si cambió su usuario, nombre, seguidores o cuentas— y en cada
// tecla solo se busca en él. Qué hace cada resultado lo decide main.js (`alElegir`).
import { esc, sinAc, kf } from './formato.js';
import { esB } from './version.js';
import { moverActivo } from './combobox.js';
import { indicePaleta, buscarPaleta, palabrasDe, resaltar, marcarFichas } from '../calculo/paleta.js';
import { conAtajo, kbdAtajo, registrarAtajos } from './atajos.js';

/** @typedef {import('../calculo/paleta.js').EntradaPaleta} EntradaPaleta */
/**
 * @typedef {object} OpcionesPaleta
 * @property {() => Parameters<typeof indicePaleta>[0] & {favoritos?: {tipo: string, ref: string, orden?: number}[],
 *   recientes?: {tipo: string, ref: string}[]}} fuentes lo que se busca, leído al abrir (S91: con los favoritos y los recientes)
 * @property {(e: EntradaPaleta) => unknown} alElegir qué hacer con el resultado elegido
 */

const QUE_HACE = { creador: 'Abrir ficha', campana: 'Abrir campaña', propuesta: 'Abrir propuesta', vista: 'Ir' };
const CACHE = new WeakMap();   // persona -> {raw, e}: su entrada del índice ya normalizada

/** El índice con los creadores reusados de la vez anterior: normalizar 6.500 en cada apertura no hace falta. */
const armarIndice = ({ creadores = [], favoritos = [], recientes = [], ...resto }) => marcarFichas(armarSinMarcas({ creadores, ...resto }),
  { favoritos, recientes });   // S91: los favoritos y los recientes, marcados en copias (la caché queda igual)
/** @param {Parameters<typeof indicePaleta>[0]} f */
const armarSinMarcas = ({ creadores = [], ...resto }) => {
  const cre = creadores.map(p => {
    const raw = [p.u, p.nom, p.seg, ...(p.cuentas || []).map(c => c.u)].join('\u0001');
    const c = CACHE.get(p);
    if (c && c.raw === raw) return c.e;
    const e = indicePaleta({ creadores: [p] }, sinAc)[0];
    CACHE.set(p, { raw, e });
    return e;
  });
  return [...cre, ...indicePaleta(resto, sinAc)];
};

/**
 * @param {OpcionesPaleta} o
 * @returns {() => void} abre la paleta (S91: "Ver todos" de los favoritos de la barra)
 */
export const montarPaleta = o => {
  const dlg = /** @type {HTMLDialogElement | null} */ (document.getElementById('paleta'));
  const input = /** @type {HTMLInputElement | null} */ (document.getElementById('palQ'));
  const lista = document.getElementById('palLista');
  const estado = document.getElementById('palEstado');
  const boton = document.getElementById('bPaleta');
  if (!dlg || !input || !lista || !estado) return () => {};
  // S90: el atajo sale del registro (calculo/atajos.js): "⌘ K" en un Mac, "Ctrl K" en lo demás
  const atajo = kbdAtajo('buscar');
  document.querySelectorAll('[data-atajo-paleta]').forEach(k => { k.textContent = atajo; });
  conAtajo(boton, 'buscar', 'Buscar en todo el Radar');

  /** @type {EntradaPaleta[]} */ let indice = [];
  /** @type {EntradaPaleta[]} */ let vistos = [];
  let activo = -1;
  /** @type {Element | null} */ let volver = null;

  const marcar = (texto, ws) => {
    const r = resaltar(texto, ws, sinAc);
    if (!r) return esc(texto);
    return esc(texto.slice(0, r[0])) + '<mark>' + esc(texto.slice(r[0], r[1])) + '</mark>' + esc(texto.slice(r[1]));
  };
  // S90: el atajo del comando, a la derecha (los de una tecla, solo si están encendidos)
  const kbdDe = e => { const k = kbdAtajo(e.atajo); return k ? `<kbd class="pal-kbd" aria-hidden="true">${esc(k)}</kbd>` : ''; };
  const subDe = e => e.tipo === 'creador' && e.peso ? [e.sub, kf(e.peso) + ' seguidores'].filter(Boolean).join(' · ') : e.sub;

  const pintarActivo = () => {
    lista.querySelectorAll('[role="option"]').forEach(op =>
      op.setAttribute('aria-selected', String(Number(/** @type {HTMLElement} */ (op).dataset.i) === activo)));
    if (activo < 0) { input.removeAttribute('aria-activedescendant'); return; }
    input.setAttribute('aria-activedescendant', 'palO' + activo);
    document.getElementById('palO' + activo)?.scrollIntoView({ block: 'nearest' });
  };

  const pintar = () => {
    const q = input.value, ws = palabrasDe(q, sinAc);
    const grupos = buscarPaleta(indice, q, sinAc);
    vistos = grupos.flatMap(g => g.items);
    activo = vistos.length ? 0 : -1;
    let i = 0;
    lista.innerHTML = grupos.map(g => `<div role="group" class="pal-grupo" aria-labelledby="palG-${g.tipo}">
      <div class="pal-gtit" id="palG-${g.tipo}" role="presentation">${esc(g.titulo)}${
        g.total > g.items.length ? `<span>${g.items.length} de ${g.total}</span>` : ''}</div>
      ${g.items.map(e => `<div role="option" class="pal-op" id="palO${i}" data-i="${i++}" data-tipo="${e.tipo}" aria-selected="false">
        <span class="pal-txt"><b>${marcar(e.titulo, ws)}</b>${subDe(e) ? `<small>${marcar(subDe(e), ws)}</small>` : ''}</span>
        ${kbdDe(e)}<span class="pal-va" aria-hidden="true">${QUE_HACE[e.tipo]}</span></div>`).join('')}
    </div>`).join('') || `<p class="pal-nada">Nada calza con «${esc(q.trim())}». Prueba con el usuario sin la @ o con otra palabra.</p>`;
    estado.textContent = ws.length ? (vistos.length ? `${vistos.length} ${vistos.length === 1 ? 'resultado' : 'resultados'}` : 'Sin resultados') : '';
    pintarActivo();
  };

  const abierta = () => dlg.open;
  const cerrar = (devolver = true) => {
    if (!dlg.open) return;
    dlg.close();
    if (devolver && volver instanceof HTMLElement && volver !== document.body && volver.isConnected) volver.focus({ preventScroll: true });
    else input.blur();   // sin dónde volver (se abrió desde la página), que el campo cerrado no se quede con el foco
    volver = null;
  };
  const abrir = () => {
    if (!esB() || dlg.open) return;
    volver = document.activeElement;
    indice = armarIndice(o.fuentes());
    input.value = '';
    pintar();
    dlg.showModal();
    input.focus();
  };
  const elegir = i => {
    const e = vistos[i]; if (!e) return;
    cerrar(false);
    o.alElegir(e);
  };

  input.addEventListener('input', pintar);
  input.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopPropagation(); cerrar(); return; }
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      activo = moverActivo(activo, vistos.length, k === 'ArrowDown' ? 1 : -1);
      pintarActivo();
    } else if (k === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      elegir(activo);
    } else if (k === 'Escape') {
      // que no cierre también la ficha o el menú que haya abajo
      e.preventDefault(); e.stopPropagation();
      cerrar();
    } else if (k === 'Tab') {
      e.preventDefault();   // el foco se queda en el campo: los resultados se recorren con las flechas
    }
  });
  dlg.addEventListener('cancel', e => { e.preventDefault(); cerrar(); });
  // un clic fuera de la caja (en el fondo del diálogo) la cierra
  dlg.addEventListener('click', e => { if (e.target === dlg) cerrar(); });
  lista.addEventListener('mousemove', e => {
    const op = e.target instanceof Element ? e.target.closest('[role="option"]') : null;
    const i = op ? Number(/** @type {HTMLElement} */ (op).dataset.i) : -1;
    if (op && i !== activo) { activo = i; pintarActivo(); }
  });
  lista.addEventListener('click', e => {
    const op = e.target instanceof Element ? e.target.closest('[role="option"]') : null;
    if (op) elegir(Number(/** @type {HTMLElement} */ (op).dataset.i));
  });
  boton?.addEventListener('click', e => { e.stopPropagation(); abrir(); });
  // S90: Ctrl/⌘ K va por el keydown único de los atajos (ui/atajos.js, solo en B: en A sigue siendo del navegador)
  registrarAtajos({ buscar: () => { if (abierta()) cerrar(); else abrir(); } });
  // al pasar a A con la paleta abierta, se cierra
  document.addEventListener('radar:diseno', () => { if (!esB()) cerrar(); });
  return abrir;
};
