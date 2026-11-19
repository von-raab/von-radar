// @ts-check
// El proveedor "apify" (S99): las cifras de posts y reels de Instagram y videos de TikTok las trae la Edge Function
// `captura` con Apify (docs/captura-automatica.md). El token vive solo en los secretos de Supabase: el navegador pide la
// corrida a la función (datos/captura.js) y las cifras llegan por la base, en las mismas columnas de `piezas`. Por eso
// `traerMetricas` devuelve `metricas: null`: la vista relee las piezas cuando terminan sus corridas.
// Disponible solo con la captura configurada (hay APIFY_TOKEN), encendida y con los posts encendidos.
import { estadoCapturaGuardado, actualizarCifras } from '../captura.js';
import { capturaVisible } from '../../calculo/captura.js';

/** @type {import('./fuente.js').Fuente} */
export const apify = Object.freeze({
  nombre: 'apify',
  disponible: () => capturaVisible(estadoCapturaGuardado()),
  traerMetricas: async (links, { campanaId } = {}) => {
    if (campanaId) await actualizarCifras(campanaId);
    return links.map(link => ({ link, metricas: null }));
  },
});
