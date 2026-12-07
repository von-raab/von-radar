// S86: el Historial de cada ficha desde el Radar. La línea de tiempo la arma la base (RPC `linea_de_tiempo`, S85,
// security invoker: la RLS decide qué ve cada uno) y las notas son filas de `notas`: autor y fecha los pone la base,
// el borrado es suave (`borrada_en`) y "Deshacer" la devuelve. Errores como ErrorGuardado (datos/trabajo.js), para
// que ui/guardado.js los diga.
//
// Realtime: `escucharNotas` abre un canal solo para la ficha abierta (filtro por su columna), con la sesión de quien
// entró: la RLS de SELECT de `notas` decide qué llega.
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';
import { PAGINA_HISTORIAL } from '../calculo/historial.js';
/** @import { FilaNueva } from './tipos-de-la-base.js' */

/** @typedef {import('../calculo/historial.js').TipoFicha} TipoFicha */

/** Las columnas de una nota que vuelven de cada guardado (las mismas que trae la línea de tiempo). */
export const COLUMNAS_NOTA = 'id, persona_id, campana_id, propuesta_id, autor, texto, menciones, editada_en, borrada_en, creado';
const COLUMNA = /** @type {Record<TipoFicha, string>} */ ({ persona: 'persona_id', campana: 'campana_id', propuesta: 'propuesta_id' });

/**
 * Una página de la línea de tiempo de una ficha: lo más nuevo primero, `limite` como mucho, después de `antes` (el
 * último evento de la página anterior, tal como vino de la base). Va entero como cursor (creado, clase, id): un lote
 * deja muchas filas con la misma hora y solo con la hora "Ver más" se saltaba las que no cupieron (revisión v5).
 * @param {{tipo: TipoFicha, id: string | number, antes?: {creado: string, clase: string, id: number} | null,
 *   sistema?: boolean, limite?: number}} o
 * @returns {Promise<any[]>}
 */
export const leerLineaDeTiempo = async ({ tipo, id, antes = null, sistema = false, limite = PAGINA_HISTORIAL }) =>
  (await pedir(supabase.rpc('linea_de_tiempo', { p_tipo: tipo, p_id: String(id), p_antes: antes?.creado ?? null,
    p_limite: limite, p_sistema: sistema, p_antes_clase: antes?.clase ?? null, p_antes_id: antes?.id ?? null }))) || [];

/**
 * Cuántos cambios del sistema tiene la ficha (para "Mostrar cambios del sistema (N)"), sin traer filas. Si falla,
 * null: el interruptor se muestra sin el número. De un creador fundido, con `ids` (todas sus filas, C3 S108), cuenta
 * los de toda la familia, como la línea de tiempo.
 * @param {{tipo: TipoFicha, id: string | number, ids?: readonly string[] | null}} o
 * @returns {Promise<number | null>}
 */
export const contarSistema = async ({ tipo, id, ids = null }) => {
  try {
    const q = supabase.from('historial').select('id', { count: 'exact', head: true });
    const r = await (ids && ids.length > 1 ? q.in(COLUMNA[tipo], [...ids]) : q.eq(COLUMNA[tipo], id))
      .eq('origen', 'sistema');
    return r.error || typeof r.count !== 'number' ? null : r.count;
  } catch { return null; }
};

/**
 * Escribe una nota en la ficha. Devuelve la fila como quedó (con autor, fecha y las menciones que la base dejó).
 * @param {{tipo: TipoFicha, id: string | number, texto: string, menciones?: string[]}} o
 */
export const crearNota = async ({ tipo, id, texto, menciones = [] }) =>
  alMenosUna(await pedir(supabase.from('notas').insert(/** @type {FilaNueva<'notas'>} */ (
    { [COLUMNA[tipo]]: id, texto: String(texto).trim(), menciones }))
    .select(COLUMNAS_NOTA)))[0];

/** Cambia el texto y las menciones de una nota propia. @param {number} id @param {{texto: string, menciones?: string[]}} cambios */
export const editarNota = async (id, { texto, menciones = [] }) =>
  alMenosUna(await pedir(supabase.from('notas').update({ texto: String(texto).trim(), menciones }).eq('id', id)
    .select(COLUMNAS_NOTA)))[0];

/** Borra una nota (suave: la base pone la hora). Su autor o un admin. @param {number} id */
export const borrarNota = async id =>
  alMenosUna(await pedir(supabase.from('notas').update({ borrada_en: new Date().toISOString() }).eq('id', id)
    .select(COLUMNAS_NOTA)))[0];

/** Devuelve una nota borrada ("Deshacer"). @param {number} id */
export const volverNota = async id =>
  alMenosUna(await pedir(supabase.from('notas').update({ borrada_en: null }).eq('id', id).select(COLUMNAS_NOTA)))[0];

let nCanal = 0;
/**
 * Escucha las notas de una ficha (nuevas, editadas, borradas). Devuelve cómo dejar de escuchar.
 * @param {TipoFicha} tipo @param {string | number} id
 * @param {(c: {tipo: string, fila: any}) => void} alLlegar
 * @returns {() => void}
 */
export const escucharNotas = (tipo, id, alLlegar) => {
  if (!supabase) return () => {};
  let activo = true;
  const canal = supabase.channel(`radar-notas-${tipo}-${id}-${++nCanal}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notas', filter: `${COLUMNA[tipo]}=eq.${id}` },
      (/** @type {any} */ p) => { if (activo) alLlegar({ tipo: p.eventType, fila: p.new && Object.keys(p.new).length ? p.new : p.old }); })
    .subscribe();
  return () => { activo = false; supabase.removeChannel(canal).catch(() => {}); };
};
