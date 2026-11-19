// S91 · Lo puro de los favoritos (la estrella de un creador, una campaña o una propuesta; tabla `favoritos`, de cada
// persona). La vista está en vistas/favoritos.js; ⌘K los pone primero con marcarFichas (calculo/paleta.js).

/** @typedef {'persona' | 'campana' | 'propuesta'} TipoFicha */
/** @typedef {{owner?: string, tipo: TipoFicha | string, ref: string, orden: number}} Favorito */
/** @typedef {{tipo: TipoFicha | string, id: string | number}} Ficha */

/** Cuántos muestra la barra de B (los demás, con "Ver todos" en ⌘K). */
export const TOPE_BARRA = 7;

/**
 * ¿La ficha es favorita?
 * @param {readonly Favorito[]} lista @param {Ficha} ficha
 */
export const esFavorito = (lista, ficha) => lista.some(x => x.tipo === ficha.tipo && x.ref === String(ficha.id));

/**
 * El orden de uno nuevo: al final de la barra.
 * @param {readonly Favorito[]} lista
 */
export const ordenNuevo = lista => (lista.length ? Math.max(...lista.map(x => Number(x.orden) || 0)) + 1 : 0);

/**
 * Lo que muestra la barra: los favoritos por su orden (a igual orden, como vienen), con su nombre, hasta TOPE_BARRA.
 * `nombre` devuelve null si la ficha ya no está o no se ve: esos no salen (ni cuentan en el total).
 * @param {readonly Favorito[]} lista
 * @param {(tipo: string, ref: string) => string | null} nombre
 * @returns {{items: {tipo: string, ref: string, titulo: string}[], total: number}}
 */
export const fichasDeBarra = (lista, nombre) => {
  const vivas = lista.map((x, i) => ({ x, i, titulo: nombre(x.tipo, x.ref) }))
    .filter(v => v.titulo != null)
    .sort((a, b) => (Number(a.x.orden) || 0) - (Number(b.x.orden) || 0) || a.i - b.i)
    .map(v => ({ tipo: v.x.tipo, ref: v.x.ref, titulo: /** @type {string} */ (v.titulo) }));
  return { items: vivas.slice(0, TOPE_BARRA), total: vivas.length };
};

/**
 * La estrella: si está pulsada y qué hace al apretarla (su tooltip, con el atajo S).
 * @param {boolean} on
 */
export const estrella = on => ({ pulsada: on, accion: on ? 'Quitar de favoritos' : 'Agregar a favoritos' });

/**
 * Cómo se nombra en el historial de Deshacer ("Deshacer: @ana agregado a favoritos").
 * @param {boolean} agregado @param {string} nombre
 */
export const queFavorito = (agregado, nombre) => `${nombre} ${agregado ? 'agregado a' : 'quitado de'} favoritos`;
