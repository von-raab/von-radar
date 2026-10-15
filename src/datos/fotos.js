// Pedir las URLs de las fotos (S21). El bucket `fotos` es privado: cada foto se ve con una URL firmada que vence.
// Se piden todas las de una pantalla en UNA petición (createSignedUrls) y quedan en memoria hasta poco antes de
// vencer, así volver a pintar la grilla no vuelve a pedir nada. Nunca lanza: lo que no se pudo firmar simplemente
// no tiene URL, y la carta se queda con las iniciales.
import { supabase } from './cliente.js';

const EXPIRA_S = 3600;            // lo que dura cada URL firmada
const MARGEN_MS = 2 * 60 * 1000;  // se vuelve a pedir un poco antes de que venza
const SIN_OBJETO_MS = 60 * 1000;  // una ruta que no se pudo firmar (no hay objeto) no se reintenta por un minuto

/** @type {Map<string, {url: string | null, hasta: number}>} `hasta`: hasta cuándo sirve; url null = no se pudo firmar */
const CACHE = new Map();
/** @type {Map<string, Promise<void>>} las que se están pidiendo ahora, para no repetirlas */
const EN_VUELO = new Map();

const vigente = (ruta, ahora) => { const c = CACHE.get(ruta); return c && c.hasta > ahora ? c : null; };

/** La URL que ya está en memoria (y no está por vencer), o null. @param {string} ruta */
export const urlEnCache = ruta => vigente(ruta, Date.now())?.url ?? null;

/** Olvida la URL de una foto (se reemplazó o se borró). @param {string} ruta */
export const olvidarUrl = ruta => { CACHE.delete(ruta); };

/**
 * Las URLs firmadas de varias rutas, en una sola petición por las que falten.
 * @param {string[]} rutas
 * @returns {Promise<Map<string, string>>} solo las que se pudieron firmar
 */
export const urlsFirmadas = async rutas => {
  const unicas = [...new Set(rutas.filter(Boolean))];
  const ahora = Date.now();
  const faltan = unicas.filter(r => !vigente(r, ahora) && !EN_VUELO.has(r));
  if (faltan.length && supabase) {
    const pedido = (async () => {
      try {
        const { data, error } = await supabase.storage.from('fotos').createSignedUrls(faltan, EXPIRA_S);
        if (error) return;
        const ahora = Date.now();
        faltan.forEach(r => CACHE.set(r, { url: null, hasta: ahora + SIN_OBJETO_MS }));
        (data || []).forEach(x => {
          if (x.path && x.signedUrl && !x.error) CACHE.set(x.path, { url: x.signedUrl, hasta: ahora + EXPIRA_S * 1000 - MARGEN_MS });
        });
      } catch { /* sin red: quedan las iniciales */ }
    })();
    faltan.forEach(r => EN_VUELO.set(r, pedido));
    pedido.finally(() => faltan.forEach(r => EN_VUELO.delete(r)));
  }
  await Promise.all(unicas.map(r => EN_VUELO.get(r)));
  const salida = new Map();
  unicas.forEach(r => { const url = CACHE.get(r)?.url; if (url) salida.set(r, url); });
  return salida;
};
