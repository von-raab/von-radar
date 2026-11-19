// S99 · Captura automática desde el Radar (solo B): todo pasa por la Edge Function `captura`
// (supabase/functions/captura/), que guarda el token de Apify; el navegador nunca lo ve. supabase-js manda el JWT de la
// sesión y la función decide (miembro, campaña que su RLS deja ver, topes, "una cada 6 h").
//   * estadoCaptura(): {configurado, encendida, tipos, mes, enfriar_horas}. Si la función no existe, no responde o
//     dice `configurado: false` → **no configurado**, sin avisar un error (sin APIFY_TOKEN, el Radar se ve como antes).
//     Se guarda 10 minutos (estadoCapturaGuardado() lo da sin esperar).
//   * actualizarCifras(campana): las corridas de posts de esa campaña → {ok, capturas} o {ok: false, motivo}. Sin red
//     lanza un ErrorGuardado (lo dice la barra de guardado, con reintentar).
//   * leerCapturas / escucharCapturas: la vista espera sus corridas en vivo (capturas está en Realtime desde S98).
import { supabase } from './cliente.js';
import { pedir, ErrorGuardado } from './trabajo.js';

const NO = Object.freeze({ configurado: false });
const FRESCO_MS = 10 * 60 * 1000;
let guardado = { valor: /** @type {any} */ (NO), cuando: 0 };
/** @type {Promise<any> | null} */
let enCurso = null;

/** Lo último que se supo del estado, sin preguntar (antes de preguntar: no configurado). */
export const estadoCapturaGuardado = () => guardado.valor;
/** Olvida lo guardado (al cambiar de sesión, y en los tests). */
export const olvidarEstadoCaptura = () => { guardado = { valor: NO, cuando: 0 }; enCurso = null; };

/**
 * El estado de la captura. Nunca lanza.
 * @param {{forzar?: boolean}} [o]
 * @returns {Promise<{configurado: boolean, encendida?: boolean, tipos?: Record<string, boolean>,
 *   mes?: {gastado: number, tope: number}, enfriar_horas?: number}>}
 */
export const estadoCaptura = async ({ forzar = false } = {}) => {
  if (!forzar && guardado.cuando && Date.now() - guardado.cuando < FRESCO_MS) return guardado.valor;
  if (!forzar && enCurso) return enCurso;
  const pedido = (async () => {
    let valor = NO;
    try {
      const r = supabase ? await supabase.functions.invoke('captura', { body: { accion: 'estado' } }) : null;
      const d = r && !r.error ? r.data : null;
      if (d && typeof d === 'object' && d.configurado === true) valor = d;
    } catch { valor = NO; }
    guardado = { valor, cuando: Date.now() };
    return valor;
  })();
  enCurso = pedido;
  try { return await pedido; } finally { if (enCurso === pedido) enCurso = null; }
};

/**
 * Pide las cifras de las piezas de una campaña. {ok: true, capturas: [ids], piezas, sin_resolver} o
 * {ok: false, motivo, vuelve?}.
 * @param {string} campanaId
 * @returns {Promise<any>}
 */
export const actualizarCifras = async campanaId => {
  if (!supabase) throw new ErrorGuardado('El Radar no tiene configurado Supabase.', 'base');
  let r;
  try {
    r = await supabase.functions.invoke('captura', { body: { accion: 'actualizar', campana_id: campanaId } });
  } catch {
    throw new ErrorGuardado('No pudimos conectar con el servidor.', 'red');
  }
  if (!r.error) return r.data;
  const respuesta = r.error.context;
  const cuerpo = await (async () => { try { return await respuesta.json(); } catch { return null; } })();
  if (cuerpo && typeof cuerpo.motivo === 'string') return { ok: false, motivo: cuerpo.motivo };
  const status = respuesta && typeof respuesta.status === 'number' ? respuesta.status : 0;
  if (!status) throw new ErrorGuardado('No pudimos conectar con el servidor.', 'red');
  throw new ErrorGuardado('No se pudieron pedir las cifras. Vuelve a intentar en un momento.', 'base');
};

/** Estado y costo de esas corridas (la RLS: las de campañas que la persona ve). @param {number[]} ids */
export const leerCapturas = ids => pedir(supabase.from('capturas').select('id, estado, costo_usd').in('id', ids));

let nCanalCapturas = 0;
/**
 * Escucha los cambios de esas corridas. Devuelve cómo dejar de escuchar.
 * @param {number[]} ids @param {(fila: any) => void} alCambiar
 * @returns {() => void}
 */
export const escucharCapturas = (ids, alCambiar) => {
  if (!supabase || !ids.length) return () => {};
  let activo = true;
  const canal = supabase.channel(`radar-capturas-${++nCanalCapturas}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'capturas', filter: `id=in.(${ids.join(',')})` },
      (/** @type {any} */ p) => { if (activo && p?.new) alCambiar(p.new); })
    .subscribe();
  return () => { activo = false; supabase.removeChannel(canal).catch(() => {}); };
};
