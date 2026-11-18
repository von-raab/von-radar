// S46: cargar el código por vista. Lo que el Home no necesita (Kal.AI y sus poses, Estadística, Audiencia,
// Reportes, Ajustes/Despacho/Auditoría y Eficiencia) no viene con main.js: cada vista se pide la primera vez que
// se abre (irA, en main.js) y, al llegar, se monta (su montar…(), los listeners de esa pantalla) una sola vez.
// Las más usadas se piden solas cuando el navegador está libre (precargarEnReposo). Qué vista es qué archivo:
// cargadores.js. Cómo agregar una: "Estructura" en CLAUDE.md.
import { CARGADORES } from './cargadores.js';

/** Qué montar…() llama cada vista al llegar. Las que no tienen (Eficiencia) no van. */
const MONTAR = {
  kalai: m => m.montarKalai(),
  est: m => m.montarEstadistica(),
  aud: m => m.montarAudiencia(),
  rep: m => m.montarReportes(),
  mas: m => m.montarMas(),
  equipo: m => m.montarEquipo(),
  midia: m => m.montarMiDia(),
  clientes: m => m.montarClientes(),
  repfinal: m => m.montarReporteFinal(),
};

/** @type {Map<string, Promise<any>>} */
const PEDIDAS = new Map();
/** @type {Map<string, any>} las que ya llegaron y están montadas */
const LISTAS = new Map();

/** Todas las vistas que se cargan aparte. */
export const VISTAS_PEREZOSAS = Object.keys(CARGADORES);

/**
 * El módulo de la vista `nombre`, montado. La primera vez lo pide; después devuelve el mismo. Si falla (sin
 * conexión, o un deploy nuevo borró el archivo viejo), la próxima vez se vuelve a pedir.
 * @param {string} nombre una clave de cargadores.js
 * @returns {Promise<any>}
 */
export const cargarVista = nombre => {
  let p = PEDIDAS.get(nombre);
  if (!p) {
    p = CARGADORES[nombre]().then(m => {
      if (!LISTAS.has(nombre)) { MONTAR[nombre]?.(m); LISTAS.set(nombre, m); }
      return m;
    });
    p.catch(() => PEDIDAS.delete(nombre));
    PEDIDAS.set(nombre, p);
  }
  return p;
};

/** El módulo si ya llegó, o null (para lo que solo importa si la vista ya se abrió, como sus cachés). */
export const vistaCargada = nombre => LISTAS.get(nombre) || null;

/** Para los E2E: espera a que llegue todo lo que ya se pidió. */
export const vistasPedidas = () => Promise.allSettled([...PEDIDAS.values()]);

/**
 * Pide estas vistas cuando el navegador no tiene nada que hacer, una por vez, sin apurar a nadie.
 * @param {string[]} nombres
 */
export const precargarEnReposo = nombres => {
  const enReposo = typeof requestIdleCallback === 'function'
    ? f => requestIdleCallback(f, { timeout: 4000 })
    : f => setTimeout(f, 200);
  const siguiente = i => {
    if (i >= nombres.length) return;
    enReposo(() => cargarVista(nombres[i]).catch(() => {}).finally(() => siguiente(i + 1)));
  };
  siguiente(0);
};
