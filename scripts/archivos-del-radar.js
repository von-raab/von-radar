// S115 (CAR-2): el plugin del build que le dice a src/app/precarga-radar.js qué archivos pedir. En el trozo donde
// está la marca '__ARCHIVOS_DEL_RADAR__' (el de arranque.js) escribe la lista de archivos de main.js: el suyo y los
// que importa de forma estática (de a uno, hasta el fondo), sin los que ese trozo ya trae. Son los mismos que pide el
// import('./main.js') de arranque.js, que ya los nombra (__vite__mapDeps), así que el nombre de ese trozo cambia
// cuando cambia alguno: escribir la lista después de calcular los nombres no deja nada viejo con un nombre nuevo.
// Test: scripts/archivos-del-radar.test.js.

const MARCA = /(["'`])__ARCHIVOS_DEL_RADAR__\1/;
const PRINCIPAL = /[\\/]src[\\/]app[\\/]main\.js$/;

/**
 * @typedef {{type: string, fileName: string, code?: string, imports?: string[], facadeModuleId?: string | null}} Salida
 */

/** El archivo `nombre` y todos los que importa de forma estática, en orden. */
const conLoQueImporta = (/** @type {Record<string, Salida>} */ bundle, /** @type {string} */ nombre, vistos = new Set()) => {
  if (vistos.has(nombre)) return vistos;
  vistos.add(nombre);
  for (const i of bundle[nombre]?.imports || []) conLoQueImporta(bundle, i, vistos);
  return vistos;
};

/** El plugin de Vite. */
export const archivosDelRadar = () => ({
  name: 'archivos-del-radar',
  enforce: /** @type {const} */ ('post'),
  /** @param {unknown} _ @param {Record<string, Salida>} bundle */
  generateBundle(_, bundle) {
    const trozos = Object.values(bundle).filter(s => s.type === 'chunk');
    const conMarca = trozos.find(s => MARCA.test(s.code || ''));
    if (!conMarca) return;
    const radar = trozos.find(s => PRINCIPAL.test(s.facadeModuleId || ''));
    if (!radar) throw new Error('archivos-del-radar: no hay un trozo de src/app/main.js');
    const yaEstan = conLoQueImporta(bundle, conMarca.fileName);
    const lista = [...conLoQueImporta(bundle, radar.fileName)].filter(f => !yaEstan.has(f)).map(f => `/${f}`);
    conMarca.code = (conMarca.code || '').replace(MARCA, JSON.stringify(lista));
  },
});
