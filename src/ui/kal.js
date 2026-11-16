/* Las poses de Kal.AI. Hasta el 2026-11-16 venían en base64 dentro de este archivo (la CSP del artifact bloqueaba
   las imágenes externas): ~750 KB en el JS de Kal.AI, que se volvían a bajar enteros con cada cambio de ese JS. Ahora
   son archivos aparte (ui/kal/*.webp): Vite los publica en assets/ con hash (vercel.json los deja en caché un año,
   inmutables) y el navegador los pide recién al abrir Kal.AI (posesListas). La CSP de producción ya deja 'self'. */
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

// Las imágenes ya pedidas quedan referenciadas acá: así el navegador las conserva decodificadas en memoria y un <img>
// nuevo con la misma URL (cada paso de Kal.AI repinta la tarjeta) sale completo al tiro, como con el base64.
const PRECARGADAS = [];
let listas = null;

/**
 * Pide y decodifica las 12 poses juntas y resuelve cuando están listas: Kal.AI (tutAbrir) se pinta recién entonces,
 * así que abre con su pose en el primer cuadro y cada paso la cambia sin esperar, como cuando venían dentro del JS.
 * Nunca falla: una pose con error queda como esté y, si alguna no llega en `tope` ms, se abre igual (aparece al
 * llegar). La segunda vez no pide nada. `crear` es para los tests (sin navegador).
 * @param {{tope?: number, crear?: () => {src: string, decoding: string, decode: () => Promise<void>}}} [opciones]
 * @returns {Promise<void>}
 */
export const posesListas = ({ tope = 4000, crear = () => new Image() } = {}) => {
  if (listas) return listas;
  const imagenes = Object.keys(KAL).filter(p => p !== 'cara').map(p => {
    const img = crear();
    img.decoding = 'async';
    img.src = KAL[p];
    return img;
  });
  PRECARGADAS.push(...imagenes);
  let reloj;
  const plazo = new Promise(ok => { reloj = setTimeout(ok, tope); });
  listas = Promise.race([Promise.allSettled(imagenes.map(img => img.decode())), plazo]).then(() => clearTimeout(reloj));
  return listas;
};
