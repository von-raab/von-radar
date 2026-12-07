// S100 · Las historias de Instagram capturadas automáticamente (supabase/functions/captura) de una campaña: las filas de
// `historias_capturadas` (la RLS de S98: quien ve la campaña) y las URLs firmadas de sus imágenes (bucket privado
// `historias`, 1 hora). Nadie las escribe desde el navegador: las guarda la función con la clave secreta.
import { supabase } from './cliente.js';
import { pedir } from './trabajo.js';

/** Lo que pinta la vista: sin textos ni otras cuentas (la tabla no los tiene). */
// En un solo texto fijo: así tsc revisa cada columna contra la tabla (datos/tipos-de-la-base.js).
export const COLUMNAS_HISTORIA = 'id, persona_id, cuenta_id, publicada_en, creada, tipo, menciona_marca, hashtag_campana, enlace_campana, pagada, imagen, pieza_id';
/** Cuánto dura una URL firmada (la vista las vuelve a pedir al abrir la campaña). */
const FIRMA_S = 3600;
/** Las que se muestran por campaña (las más nuevas). */
const MAX = 200;

/** Las historias capturadas de una campaña, de la más nueva a la más vieja. @param {string} campanaId */
export const leerHistorias = campanaId => pedir(supabase.from('historias_capturadas').select(COLUMNAS_HISTORIA)
  .eq('campana_id', campanaId).order('publicada_en', { ascending: false, nullsFirst: false }).limit(MAX));

/**
 * Las URLs firmadas (1 h) de esas imágenes: ruta → URL. Las que no se pueden firmar quedan fuera (la vista pinta el
 * recuadro con la fecha). Nunca lanza.
 * @param {string[]} rutas
 * @returns {Promise<Map<string, string>>}
 */
export const urlsFirmadas = async rutas => {
  const m = new Map();
  if (!rutas.length || !supabase) return m;
  try {
    const { data, error } = await supabase.storage.from('historias').createSignedUrls(rutas, FIRMA_S);
    if (error || !Array.isArray(data)) return m;
    for (const x of data) if (x && !x.error && typeof x.signedUrl === 'string' && x.path) m.set(x.path, x.signedUrl);
  } catch { /* sin imágenes: se ve el recuadro con la fecha */ }
  return m;
};
