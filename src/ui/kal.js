/* Las poses de Kal.AI. Hasta el 2026-11-16 venían en base64 dentro de este archivo (la CSP del artifact bloqueaba
   las imágenes externas): ~750 KB en el JS de Kal.AI, que se volvían a bajar enteros con cada cambio de ese JS. Ahora
   son archivos aparte (ui/kal/*.webp): Vite los publica en assets/ con hash (vercel.json los deja en caché un año,
   inmutables) y el navegador los pide recién al abrir Kal.AI (poseLista, precargarPoses). La CSP de producción ya deja 'self'. */
// S46: la cara vive en kal-cara.js (la usa el botón de la barra al entrar); estas, solo al abrir Kal.AI.
import { KAL_CARA } from './kal-cara.js';

export const KAL = {
  cara: KAL_CARA,
  saluda: new URL('./kal/saluda.webp', import.meta.url).href,
  senala: new URL('./kal/senala.webp', import.meta.url).href,
  idea: new URL('./kal/idea.webp', import.meta.url).href,
  pulgar: new URL('./kal/pulgar.webp', import.meta.url).href,
  piensa: new URL('./kal/piensa.webp', import.meta.url).href,
  explica: new URL('./kal/explica.webp', import.meta.url).href,
  pantalla: new URL('./kal/pantalla.webp', import.meta.url).href,
  celebra: new URL('./kal/celebra.webp', import.meta.url).href,
  dato: new URL('./kal/dato.webp', import.meta.url).href,
  sorpresa: new URL('./kal/sorpresa.webp', import.meta.url).href,
  alerta: new URL('./kal/alerta.webp', import.meta.url).href,
  lupa: new URL('./kal/lupa.webp', import.meta.url).href,
};

// Cada pose se pide una sola vez y su imagen queda referenciada acá: así el navegador la conserva decodificada en
// memoria y un <img> nuevo con la misma URL (cada paso de Kal.AI repinta la tarjeta) sale completo al tiro.
const PEDIDAS = new Map();   // pose → {img, lista}: su imagen y la promesa de su decode, que nunca falla

const pedir = (pose, crear) => {
  if (!PEDIDAS.has(pose)) {
    const img = crear();
    img.decoding = 'async';
    img.src = KAL[pose];
    PEDIDAS.set(pose, { img, lista: img.decode().then(() => {}, () => {}) });
  }
  return PEDIDAS.get(pose).lista;
};

/**
 * Pide y decodifica una pose (la del primer cuadro de Kal.AI) y resuelve cuando está lista: tutAbrir pinta recién
 * entonces, así que Kal.AI abre con su pose completa, sin esperar las otras. Nunca falla: con error queda como esté y,
 * si no llega en `tope` ms, se abre igual (aparece al llegar). Una pose ya pedida no se vuelve a pedir. `crear` es
 * para los tests (sin navegador).
 * @param {string} pose
 * @param {{tope?: number, crear?: () => {src: string, decoding: string, decode: () => Promise<void>}}} [opciones]
 * @returns {Promise<void>}
 */
export const poseLista = (pose, { tope = 4000, crear = () => new Image() } = {}) => {
  let reloj;
  const plazo = new Promise(ok => { reloj = setTimeout(ok, tope); });
  return Promise.race([pedir(pose, crear), plazo]).then(() => clearTimeout(reloj));
};

/**
 * Pide detrás las poses que falten, sin esperarlas: tutAbrir las pide al abrir la tarjeta, para que al avanzar ya estén.
 * Si alguien avanza antes de que lleguen, la pose aparece un instante tarde (el recuadro no cambia de tamaño).
 * @param {{crear?: () => {src: string, decoding: string, decode: () => Promise<void>}}} [opciones]
 */
export const precargarPoses = ({ crear = () => new Image() } = {}) => {
  Object.keys(KAL).filter(p => p !== 'cara').forEach(p => { pedir(p, crear); });
};
