// @ts-check
// El foco a través de un repintado en vivo (falla 11 de la CI de v5, 2026-12-01). Cuando otra persona cambia algo, la
// vista abierta se vuelve a pintar entera (main.js, repintarVista): sus nodos se reemplazan y el foco, que estaba en
// uno de ellos (el título de la campaña, una tarjeta del tablero levantada con el teclado), caía al <body>. Quien usa
// el teclado o un lector de pantalla perdía su lugar por un cambio que ni siquiera hizo. Acá se recuerda con qué
// volver a encontrar el elemento y, si después del repintado el foco quedó en el <body>, vuelve al nuevo.

/** Un valor entre comillas para un selector de atributo. @param {string} v */
const comillas = v => `"${String(v).replace(/["\\]/g, '\\$&')}"`;

/**
 * El selector con que se vuelve a encontrar el elemento después de repintar: su id; o su acción (data-accion, con su
 * data-id); o la persona de una tarjeta (data-pid). Null si no tiene con qué.
 * @param {{tagName?: string, id?: string, dataset?: Record<string, string | undefined>} | null | undefined} el
 * @returns {string | null}
 */
export const selectorDeFoco = el => {
  if (!el?.tagName) return null;
  const tag = el.tagName.toLowerCase(), d = el.dataset || {};
  if (el.id) return `${tag}[id=${comillas(el.id)}]`;
  if (d.accion) return `${tag}[data-accion=${comillas(d.accion)}]${d.id ? `[data-id=${comillas(d.id)}]` : ''}`;
  if (d.pid) return `${tag}[data-pid=${comillas(d.pid)}]`;
  return null;
};

/**
 * Corre `repintar` y, si el foco estaba en un elemento que el repintado reemplazó y quedó en el <body>, lo devuelve
 * al elemento nuevo (sin mover la pantalla). Si el repintado lo dejó en otro lado, no lo toca.
 * @template T
 * @param {() => Promise<T> | T} repintar
 * @param {any} [doc] el documento (los tests pasan uno de mentira)
 * @returns {Promise<T>}
 */
export const conservarFoco = async (repintar, doc = document) => {
  const antes = doc.activeElement;
  const sel = antes && antes !== doc.body ? selectorDeFoco(antes) : null;
  const r = await repintar();
  const ahora = doc.activeElement;
  if (sel && !antes.isConnected && (!ahora || ahora === doc.body)) doc.querySelector(sel)?.focus({ preventScroll: true });
  return r;
};

/**
 * Lo que hace falta para devolver el foco más tarde (al cerrar un diálogo): el elemento y su selector, por si para
 * entonces un repintado lo reemplazó.
 * @param {any} el @returns {{el: any, sel: string | null} | null}
 */
export const recordarFoco = el => (el?.tagName ? { el, sel: selectorDeFoco(el) } : null);

/**
 * Devuelve el foco a lo recordado con recordarFoco: al mismo elemento si sigue en la página; si no, al que lo
 * reemplazó (el mismo selector), sin mover la pantalla. El panel de una pieza se abre desde su chip y, mientras está
 * abierto, la campaña se repinta; al cerrarlo el chip de antes ya no estaba y el foco caía al <body> (falla 3 de la
 * tercera corrida de la CI de v5).
 * @param {{el: any, sel: string | null} | null} r @param {any} [doc]
 */
export const volverFoco = (r, doc = document) => {
  if (!r) return;
  if (r.el?.isConnected) { r.el.focus(); return; }
  if (r.sel) doc.querySelector(r.sel)?.focus({ preventScroll: true });
};
