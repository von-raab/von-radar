// S91 · Los recientes: las últimas fichas (un creador, una campaña o una propuesta) que abrió quien entró, en este
// aparato. Van en ⌘K con la consulta vacía, después de los favoritos. Se guardan con `store` (ui/recientes.js) junto al
// uid de quien las abrió: si en el mismo navegador entra otra persona, su lista empieza vacía.
// Lo puro: sin DOM ni almacenamiento.

/** @typedef {'persona' | 'campana' | 'propuesta'} TipoFicha */
/** @typedef {{tipo: TipoFicha, ref: string}} Reciente */

/** Cuántas fichas se recuerdan. */
export const TOPE_RECIENTES = 10;
const TIPOS = new Set(['persona', 'campana', 'propuesta']);

/** ¿Es una ficha bien formada? @param {any} x */
const esFicha = x => !!x && typeof x === 'object' && TIPOS.has(x.tipo) && String(x.ref ?? '') !== '';
/** @param {any} x @returns {Reciente} */
const limpia = x => ({ tipo: x.tipo, ref: String(x.ref) });

/**
 * Suma la ficha que se acaba de abrir: va primero, sin repetirse, hasta el tope. No cambia la lista que recibe.
 * @param {readonly Reciente[]} lista
 * @param {{tipo: string, ref: string | number}} item
 * @param {number} [tope]
 * @returns {Reciente[]}
 */
export const sumarReciente = (lista, item, tope = TOPE_RECIENTES) => {
  if (!esFicha(item)) return [...lista];
  const n = limpia(item);
  return [n, ...lista.filter(x => !(x.tipo === n.tipo && x.ref === n.ref))].slice(0, tope);
};

/**
 * La lista guardada en este aparato, si es de quien entró; si no (otra persona, nada guardado o algo roto), vacía.
 * @param {unknown} guardado lo que hay en `store` ({uid, lista})
 * @param {string} uid de quien entró
 * @returns {Reciente[]}
 */
export const recientesDe = (guardado, uid) => {
  const g = /** @type {{uid?: unknown, lista?: unknown} | null} */ (guardado && typeof guardado === 'object' ? guardado : null);
  if (!g || !uid || g.uid !== uid || !Array.isArray(g.lista)) return [];
  return g.lista.filter(esFicha).map(limpia).slice(0, TOPE_RECIENTES);
};
