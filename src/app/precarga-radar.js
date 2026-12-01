// S115 (CAR-2): el Radar (main.js y los trozos que importa, ~210 KB con brotli) se pide apenas hay sesión, mientras se
// revisa el acceso y llegan los datos, en vez de recién al terminar la carga. Se pide sin ejecutarse: un
// <link rel="modulepreload"> por archivo lo baja y lo deja listo, y arranque.js lo importa igual que antes, con los
// datos ya en memoria (main.js y estado.js los leen al ejecutarse). La lista la escribe el build en lugar de la marca
// de abajo (scripts/archivos-del-radar.js, en vite.config.js); sin build (npm run dev, Vitest) no se pide nada.
//
// No importa nada: lo usa arranque.js, y lo que se importa allá queda en el archivo de entrada.

const ARCHIVOS = '__ARCHIVOS_DEL_RADAR__';

/**
 * Pide cada archivo de `archivos` con un modulepreload (los que ya están pedidos, no). Devuelve cuántos pidió.
 * @param {unknown} [archivos] la lista del build; si no es una lista (sin build), nada
 * @param {Document} [doc]
 * @returns {number}
 */
export const precargarRadar = (archivos = ARCHIVOS, doc = document) => {
  if (!Array.isArray(archivos)) return 0;
  let n = 0;
  for (const href of archivos) {
    if (doc.querySelector(`link[href="${href}"]`)) continue;
    const l = doc.createElement('link');
    l.rel = 'modulepreload';
    l.href = href;
    doc.head.appendChild(l);
    n++;
  }
  return n;
};
