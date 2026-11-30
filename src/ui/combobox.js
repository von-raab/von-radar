// Un desplegable buscable (S36): un campo de texto que filtra una lista y se maneja con el teclado,
// sin dependencias. En la versión B reemplaza los selects largos de Crear campaña (la ciudad) y,
// en modo libre, es el campo de las keywords (escribir y Enter crea una; la lista sugiere las ya
// usadas). S37 lo puede reusar para los filtros nuevos de "A quién invitamos" (ciudades, personalidad).
//
// Accesibilidad, según el patrón combobox de WAI-ARIA: el input lleva role="combobox",
// aria-expanded, aria-controls y aria-activedescendant; la lista es un role="listbox" con
// role="option" y aria-selected. Flechas para moverse (dan la vuelta), Home/End, Enter elige,
// Escape cierra, Tab cierra y sigue. Las partes puras (filtrar y el teclado) están aparte y con test.
// S105 (P10): un role="status" propio (.cbx-sr, solo para el lector) dice, cuando se deja de escribir, cuántas opciones
// calzan ("7 comunas") o el texto de `nada`: sin él, quien no ve la lista no sabe que no hay ninguna.
import { esc, sinAc } from './formato.js';

/** @typedef {{v: string, l: string}} Opcion el valor que se guarda y el texto que se muestra */

/**
 * Las opciones que calzan con lo escrito: primero las que empiezan igual, después las que lo
 * contienen, sin distinguir acentos ni mayúsculas. Sin texto, todas (hasta `max`).
 * @param {readonly Opcion[]} opciones
 * @param {string} texto
 * @param {number} [max]
 * @returns {Opcion[]}
 */
export const filtrarOpciones = (opciones, texto, max = 60) => {
  const q = sinAc(texto).trim();
  if (!q) return opciones.slice(0, max);
  const empieza = [], contiene = [];
  for (const o of opciones) {
    const l = sinAc(o.l);
    if (l.startsWith(q)) empieza.push(o);
    else if (l.includes(q)) contiene.push(o);
  }
  return [...empieza, ...contiene].slice(0, max);
};

/**
 * A dónde va el resaltado con una flecha: da la vuelta en los extremos; sin opciones, ninguno (-1).
 * @param {number} actual índice resaltado (-1 es ninguno)
 * @param {number} n cuántas opciones hay
 * @param {1|-1} paso
 * @returns {number}
 */
export const moverActivo = (actual, n, paso) => {
  if (!n) return -1;
  if (actual < 0) return paso > 0 ? 0 : n - 1;
  return (actual + paso + n) % n;
};

/**
 * @typedef {{abierto: boolean, activo: number, accion?: 'elegir'|'texto'|'cerrar'}} EstadoTeclado
 */
/**
 * Qué hace cada tecla, como función pura del estado (abierto, cuál está resaltada, cuántas hay).
 * Devuelve el estado nuevo, con la acción que toca si hay una, o null si la tecla no es del
 * combobox (y el input la trata como siempre).
 * - Flechas: con la lista cerrada la abren (abajo resalta la primera, arriba la última); abierta, mueven.
 * - Home / End: con la lista abierta, la primera y la última.
 * - Enter: con una resaltada, la elige ('elegir'); si no, es lo escrito ('texto': en modo libre crea
 *   una keyword; si no, se usa si calza exacto con una opción).
 * - Escape y Tab: cierran ('cerrar'). Tab sigue su camino.
 * @param {{abierto: boolean, activo: number, n: number}} estado
 * @param {string} tecla el `key` del evento
 * @returns {EstadoTeclado | null}
 */
export const teclaCombobox = ({ abierto, activo, n }, tecla) => {
  switch (tecla) {
    case 'ArrowDown': return abierto ? { abierto, activo: moverActivo(activo, n, 1) } : { abierto: true, activo: n ? 0 : -1 };
    case 'ArrowUp': return abierto ? { abierto, activo: moverActivo(activo, n, -1) } : { abierto: true, activo: n ? n - 1 : -1 };
    case 'Home': return abierto ? { abierto, activo: n ? 0 : -1 } : null;
    case 'End': return abierto ? { abierto, activo: n ? n - 1 : -1 } : null;
    case 'Enter': return abierto && activo >= 0 && activo < n ? { abierto: false, activo: -1, accion: 'elegir' }
      : { abierto: false, activo: -1, accion: 'texto' };
    case 'Escape': return abierto ? { abierto: false, activo: -1, accion: 'cerrar' } : null;
    case 'Tab': return abierto ? { abierto: false, activo: -1, accion: 'cerrar' } : null;
    default: return null;
  }
};

/**
 * Qué opción queda al confirmar lo escrito (Enter sin una resaltada, o al salir del campo), en modo normal: la que
 * se llama igual (sin tildes ni mayúsculas) y, con `completar` (S95, la comuna del formulario público), con Enter la
 * primera que se ve, y al salir solo si se ve una sola. null si ninguna.
 * @param {readonly Opcion[]} opciones todas @param {readonly Opcion[]} ver las que se ven ahora
 * @param {string} texto @param {{enter: boolean, completar?: boolean}} o
 * @returns {Opcion | null}
 */
export const opcionAlConfirmar = (opciones, ver, texto, { enter, completar = false }) => {
  const t = sinAc(texto).trim();
  if (!t) return null;
  const igual = opciones.find(x => sinAc(x.l) === t);
  if (igual) return igual;
  if (!completar || !ver.length) return null;
  return enter || ver.length === 1 ? ver[0] : null;
};

/** Lo más que muestra la lista (filtrarOpciones): con tantas, puede haber más. */
const MAX_LISTA = 60;
/** Cuánto se espera, después de la última tecla, para decir cuántas opciones hay (para no hablar a cada letra). */
const ESPERA_AVISO = 300;

/**
 * S105 (P10): lo que dice el aviso para el lector tras filtrar: cuántas opciones calzan, o lo mismo que muestra la
 * lista cuando no calza ninguna (el texto de `nada`; en modo libre con algo escrito, 'Enter agrega "…"').
 * @param {number} n cuántas se ven
 * @param {{unidad?: readonly [string, string], nada?: string, libre?: boolean, soloLista?: boolean}} o
 * @param {string} [texto] lo escrito
 * @returns {string}
 */
export const avisoCombobox = (n, o, texto = '') => {
  if (!n) return o.libre && !o.soloLista && texto.trim() ? `Enter agrega "${texto.trim()}"` : o.nada || 'Nada calza con eso';
  const [una, varias] = o.unidad || ['opción', 'opciones'];
  return n >= MAX_LISTA ? `${n} o más ${varias}` : `${n} ${n === 1 ? una : varias}`;
};

/**
 * @typedef {object} OpcionesCombobox
 * @property {string} id el id del input (la `<label for>` la pone quien llama)
 * @property {readonly Opcion[]} opciones
 * @property {string} [valor] el valor elegido al empezar (modo normal)
 * @property {string} [placeholder]
 * @property {boolean} [libre] modo keywords: lo escrito vale aunque no esté en la lista, y al elegir
 *   el campo queda vacío para la siguiente
 * @property {boolean} [soloLista] con `libre` (S37, las ciudades del paso 2): el campo se vacía al
 *   elegir, pero solo valen las opciones de la lista; Enter con texto que no calza exacto elige la
 *   primera que se ve, y si no se ve ninguna no agrega nada
 * @property {(valor: string, opcion: Opcion | null) => void} [alElegir] se llama al elegir una opción
 *   (o, en modo libre, al confirmar lo escrito, con opcion null)
 * @property {(texto: string) => void} [alBorrarAtras] modo libre: Backspace con el campo vacío
 *   (para quitar la última chip)
 * @property {string} [nada] qué dice la lista cuando nada calza
 * @property {boolean} [completar] modo normal (S95): Enter con lo escrito elige la primera que se ve, y salir del
 *   campo con una sola a la vista la elige (opcionAlConfirmar)
 * @property {readonly [string, string]} [unidad] cómo se llaman las opciones en el aviso para el lector, en singular y
 *   plural (S105: ['comuna', 'comunas']); por defecto 'opción' / 'opciones'
 */
/**
 * Arma el combobox dentro de `cont` y devuelve cómo manejarlo. Sin dependencias: solo el DOM.
 * @param {HTMLElement} cont
 * @param {OpcionesCombobox} o
 */
export const combobox = (cont, o) => {
  let opciones = [...o.opciones];
  let valor = o.valor ?? '';
  let ver = /** @type {Opcion[]} */ ([]);
  let abierto = false, activo = -1;
  const idLista = o.id + '-lista';
  cont.innerHTML = `<div class="cbx"><input id="${esc(o.id)}" class="cbx-in" type="text" role="combobox"
      aria-autocomplete="list" aria-expanded="false" aria-controls="${esc(idLista)}" autocomplete="off"
      spellcheck="false" placeholder="${esc(o.placeholder || '')}">
    <ul id="${esc(idLista)}" class="cbx-lista" role="listbox" hidden></ul>
    <span class="cbx-sr" role="status" style="position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0"></span></div>`;
  const input = /** @type {HTMLInputElement} */ (cont.querySelector('input'));
  const lista = /** @type {HTMLUListElement} */ (cont.querySelector('ul'));
  const aviso = /** @type {HTMLElement} */ (cont.querySelector('.cbx-sr'));
  let reloj = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined);
  // P10: cuando deja de escribir, cuántas calzan (o que ninguna)
  const avisar = () => {
    clearTimeout(reloj);
    reloj = setTimeout(() => { aviso.textContent = avisoCombobox(ver.length, o, input.value); }, ESPERA_AVISO);
  };
  const etiquetaDe = v => opciones.find(x => x.v === v)?.l ?? '';

  const pintarLista = () => {
    lista.innerHTML = ver.length ? ver.map((x, i) => `<li id="${esc(o.id)}-o${i}" role="option" class="cbx-op${
      i === activo ? ' activo' : ''}" aria-selected="${x.v === valor && !o.libre}" data-i="${i}">${esc(x.l)}</li>`).join('')
      : `<li class="cbx-nada" role="presentation">${o.libre && !o.soloLista && input.value.trim()
        ? `Enter agrega "${esc(input.value.trim())}"` : esc(o.nada || 'Nada calza con eso')}</li>`;
    input.setAttribute('aria-activedescendant', activo >= 0 ? `${o.id}-o${activo}` : '');
    lista.querySelector('.activo')?.scrollIntoView?.({ block: 'nearest' });
  };
  const abrir = (texto = input.value) => {
    ver = filtrarOpciones(opciones, texto);
    abierto = true; lista.hidden = false; input.setAttribute('aria-expanded', 'true');
    pintarLista();
    avisar();
  };
  const cerrar = () => {
    clearTimeout(reloj); aviso.textContent = '';
    abierto = false; activo = -1; lista.hidden = true;
    input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-activedescendant', '');
  };
  const elegir = (/** @type {Opcion} */ x) => {
    cerrar();
    if (o.libre) input.value = '';
    else { valor = x.v; input.value = x.l; }
    o.alElegir?.(x.v, x);
  };
  // modo libre: lo escrito vale tal cual (Enter, coma o salir del campo); modo normal: solo si
  // calza exacto con una opción, y si no, se vuelve a lo elegido
  const confirmarTexto = (enter = false) => {
    const t = input.value.trim();
    const igual = o.libre ? opciones.find(x => sinAc(x.l) === sinAc(t))
      : opcionAlConfirmar(opciones, abierto ? ver : filtrarOpciones(opciones, t), t, { enter, completar: o.completar });
    if (igual) return elegir(igual);
    if (o.libre && o.soloLista) { if (t && abierto && ver.length) return elegir(ver[0]); cerrar(); input.value = ''; return; }
    if (o.libre) { cerrar(); input.value = ''; if (t) o.alElegir?.(t, null); return; }
    cerrar(); input.value = etiquetaDe(valor);
  };

  input.addEventListener('input', () => { activo = -1; abrir(); });
  input.addEventListener('focus', () => { if (!o.libre) input.select(); });
  input.addEventListener('click', () => { if (!abierto) abrir(o.libre ? input.value : ''); });
  input.addEventListener('keydown', e => {
    if (o.libre && e.key === ',' ) { e.preventDefault(); confirmarTexto(); return; }
    if (o.libre && e.key === 'Backspace' && !input.value) { o.alBorrarAtras?.(''); return; }
    const r = teclaCombobox({ abierto, activo, n: ver.length }, e.key);
    if (!r) return;
    if (e.key !== 'Tab') e.preventDefault();
    if (r.accion === 'elegir') return elegir(ver[activo]);
    if (r.accion === 'texto') return confirmarTexto(true);
    // S95, modo `completar`: Tab es salir del campo, y lo escrito vale si calza con una sola (opcionAlConfirmar)
    if (r.accion === 'cerrar' && e.key === 'Tab' && o.completar && !o.libre) return confirmarTexto(false);
    // Escape vuelve atrás: en modo normal a lo elegido; en modo libre, borra lo escrito (Tab lo deja)
    if (r.accion === 'cerrar') { cerrar(); if (!o.libre) input.value = etiquetaDe(valor); else if (e.key === 'Escape') input.value = ''; return; }
    if (r.abierto && !abierto) abrir(o.libre ? input.value : '');
    activo = r.activo; pintarLista();
  });
  // mousedown en la lista no le quita el foco al input (si no, el blur cerraría antes del clic)
  lista.addEventListener('mousedown', e => e.preventDefault());
  lista.addEventListener('click', e => {
    const li = e.target instanceof Element ? e.target.closest('[data-i]') : null;
    if (li instanceof HTMLElement) elegir(ver[+li.dataset.i]);
  });
  input.addEventListener('blur', () => { if (abierto || (o.libre && input.value.trim())) confirmarTexto(); });

  if (!o.libre) input.value = etiquetaDe(valor);
  return {
    el: cont, input,
    /** el valor elegido (modo normal) */
    valor: () => valor,
    /** cambia el valor elegido sin avisar (modo normal) */
    fijar: (/** @type {string} */ v) => { valor = v; input.value = etiquetaDe(v); },
    /** cambia la lista de opciones (por ejemplo, las keywords ya usadas menos las elegidas) */
    opciones: (/** @type {readonly Opcion[]} */ nuevas) => { opciones = [...nuevas]; if (abierto) abrir(); },
    abrir, cerrar,
  };
};
