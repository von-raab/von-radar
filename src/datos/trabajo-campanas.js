// Lo que el equipo guarda de las campañas armadas en el Radar (S37, S38, S68, S84…): crearlas y editarlas, quién está
// en cada una y en qué estado, quitar y deshacer, el lote de la vista de la campaña y los pasos a mano (S32). Se usa
// por datos/trabajo.js, que lo exporta.
//
// - Editar exige la versión leída: si alguien guardó antes, la base no cambia ninguna fila y se lanza un conflicto.
// - Autor y fecha los pone la base: acá nunca se mandan.
import { supabase } from './cliente.js';
import { filaCampana } from '../../importador/mapeo.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { anotarFilas, quitarFilas } from './memoria.js';
import { paginar } from './paginar.js';
import { ErrorGuardado, pedir, alMenosUna, alDia, soloColumnas, CLAVES_FILAS } from './pedir.js';
/** @import { FilaNueva } from './tipos-de-la-base.js' */

/* ---------- campañas ---------- */

const COLUMNAS_CAMPANA = 'id, version, updated_at, created_by, updated_by';
/** Las filas de campañas armadas en el Radar (la forma de cpsLeer). @param {any[]} lista */
export const filasCampanas = lista => lista.map(c => ({ ...filaCampana(c), origen: 'radar' }));

/** @param {any[]} lista campañas con la forma de las de cpsLeer */
export const crearCampanas = async lista => {
  if (!lista.length) return [];
  const filas = alDia('campanas', await pedir(supabase.from('campanas').insert(filasCampanas(lista)).select(COLUMNAS_CARGA.campanas)));
  return soloColumnas(filas, COLUMNAS_CAMPANA);
};

/**
 * Edita o archiva una campaña (S68) solo si nadie la guardó desde que se leyó (`version`), como las
 * propuestas: si alguien guardó antes, la base no cambia nada y se lanza un conflicto. `cambios.extra` se junta con
 * el `extra` que tiene la base (no se pierden las llaves que la pantalla no edita, como `objetivo`); para eso se lee
 * antes. Archivar es `{archivada_en: <cualquier valor>}` (la fecha la pone la base) y desarchivar, `{archivada_en:
 * null}`. La base deja editar solo estas columnas (S104: `grant update (nombre, cliente, desde, hasta, redes, extra,
 * archivada_en)`; otra da 42501) y la RLS de S81. Devuelve la fila con las columnas de la carga, que queda en
 * filasActuales() (S62).
 * @param {string} id
 * @param {{nombre?: string, cliente?: string | null, desde?: string, hasta?: string, redes?: string | null,
 *   extra?: Record<string, any>, archivada_en?: string | null}} cambios
 * @param {number} version la leída
 * @returns {Promise<any>}
 */
export const editarCampana = async (id, cambios, version) => {
  const conflicto = () => new ErrorGuardado('Alguien más editó esta campaña. Vuelve a abrirla para ver lo suyo.', 'conflicto');
  let fila = cambios;
  if (cambios.extra) {
    const [hoy] = await pedir(supabase.from('campanas').select('extra, version').eq('id', id));
    if (!hoy) throw new ErrorGuardado('Esa campaña ya no está en la base.', 'base');
    if (hoy.version !== version) throw conflicto();
    fila = { ...cambios, extra: { ...(hoy.extra || {}), ...cambios.extra } };
  }
  const filas = await pedir(supabase.from('campanas').update(fila).eq('id', id).eq('version', version)
    .select(COLUMNAS_CARGA.campanas));
  if (!filas.length) throw conflicto();
  return alDia('campanas', filas)[0];
};

/**
 * Los invitados de una campaña armada en el Radar (S37): una fila por persona en
 * campana_creadores, con las piezas comprometidas y, en `extra`, las redes a seguir, las piezas por
 * formato y el canje (calculo/invitados.js, extraInvitado). Se llama después de que la campaña quedó
 * en la base (la fila la referencia). La campaña sigue siendo la misma fila
 * de `campanas`; estas filas solo entran al historial de cada persona (adaptador, histDe) como
 * "invitada, sin publicar", igual que las que trae el importador.
 * @param {{campana_id: string, persona_id: string, piezas: number, extra: Record<string, any>}[]} filas
 */
export const crearCampanaCreadores = async filas => {
  if (!filas.length) return [];
  const creadas = alDia('campana_creadores', await pedir(supabase.from('campana_creadores').insert(filas.map(f => ({
    campana_id: f.campana_id, persona_id: f.persona_id, piezas: f.piezas, activado: false, publico: false, extra: f.extra,
  }))).select(COLUMNAS_CARGA.campana_creadores)));
  return soloColumnas(creadas, 'campana_id, persona_id');
};

/**
 * Quiénes están hoy en una campaña (S43, "Agregar a campaña…" de la lista de Creadores): los `persona_id` de
 * sus filas en campana_creadores, leídos justo antes de agregar para no repetir a nadie.
 * @param {string} campanaId
 * @returns {Promise<string[]>}
 */
export const leerCampanaCreadores = async campanaId =>
  (await pedir(supabase.from('campana_creadores').select('persona_id').eq('campana_id', campanaId)))
    .map(f => f.persona_id);

/**
 * El estado de un creador en una campaña (S38): invitado, aceptó, publicó o, desde el 2026-11-17, no
 * aceptó (`rechazo`), en `campana_creadores.extra.estado`. Lo cambia la base en un solo paso (RPC `guardar_estado_creador`,
 * `extra || {estado}`), sin tocar lo demás de `extra` (redes a seguir, piezas por formato, canje) ni pisar lo que
 * otro guardó entre medio. `personaIds` son los ids de la persona (una persona fundida tiene más de una
 * plantilla): desde S61 se cambian las filas de todos sus ids en la campaña. Devuelve la primera.
 * @param {string} campanaId
 * @param {string[]} personaIds
 * @param {'invitado' | 'acepto' | 'publico' | 'rechazo'} estado
 * @returns {Promise<{campana_id: string, persona_id: string, extra: Record<string, any>}>}
 */
export const guardarEstadoCreador = async (campanaId, personaIds, estado) => {
  const filas = alMenosUna(await pedir(supabase.rpc('guardar_estado_creador',
    { p_campana_id: campanaId, p_persona_ids: personaIds, p_estado: estado })));
  return alDia('campana_creadores', filas)[0];
};

/**
 * 2026-11-17, "Quitar de la campaña" (para quien se agregó por error): borra las filas de campana_creadores de una
 * persona (todos sus ids: una fundida tiene una por id) en esa campaña, en un solo paso. Desde el pulido v5, con la
 * RPC `quitar_de_campana` (security invoker: la RLS de S81 decide quién puede), que se lleva también sus piezas
 * comprometidas (`piezas_plan`) en esa campaña y las devuelve. La base no deja si tiene publicaciones en la campaña
 * (VR002) o si la campaña viene del export (VR003). Devuelve las filas enteras, el plan y (S103) los ids de papelera
 * de esas piezas, para que Deshacer vuelva a crear las filas y devuelva las piezas idénticas (restaurarCreadores).
 * @param {string} campanaId
 * @param {string[]} personaIds
 * @returns {Promise<{filas: Record<string, any>[], plan: Record<string, any>[], papelera: number[]}>}
 */
export const quitarCreador = async (campanaId, personaIds) => {
  const r = await pedir(supabase.rpc('quitar_de_campana', { p_campana_id: campanaId, p_persona_ids: personaIds }));
  const filas = alMenosUna(Array.isArray(r?.filas) ? r.filas : []);
  const plan = Array.isArray(r?.plan) ? r.plan : [];
  const papelera = Array.isArray(r?.papelera) ? r.papelera : [];
  quitarFilas('campana_creadores', filas, CLAVES_FILAS.campana_creadores);
  quitarFilas('piezas_plan', plan.map(f => f.id));
  return { filas, plan, papelera };
};

/**
 * S103 (C1): devuelve piezas comprometidas quitadas (quitar_piezas_plan, quitar_de_campana) desde la papelera de la
 * base, con su mismo id, estado, borrador, revisión y comentarios (`restaurar_piezas_plan`: solo quien las quitó y
 * dentro de 24 h; si no, VR015 con el motivo). Las deja de vuelta en memoria.
 * @param {readonly number[]} papelera los ids de papelera que devolvió quitar
 * @returns {Promise<Record<string, any>[]>}
 */
export const restaurarPiezasPlan = async papelera => {
  if (!papelera?.length) return [];
  const r = await pedir(supabase.rpc('restaurar_piezas_plan', { p_papelera: [...papelera] }));
  return anotarFilas('piezas_plan', alMenosUna(Array.isArray(r) ? r : []));
};

/** Las columnas que Deshacer vuelve a escribir: todas menos `updated_by`, que la firma la base. */
const COLUMNAS_RESTAURAR = ['campana_id', 'persona_id', 'piezas', 'activado', 'publico', 'impresiones', 'emv', 'extra',
  'responsable', 'created_at', 'updated_at'];
/**
 * Deshacer de quitarCreador: vuelve a crear las filas tal como estaban (también su fecha de creación) y después
 * devuelve sus piezas comprometidas desde la papelera (S103: idénticas, con su mismo id y sus comentarios). Si alguien
 * ya lo volvió a agregar, la base dice repetido (23505), no cambia nada y el plan no se toca. Si las filas volvieron
 * pero el plan no (pasaron 24 h, o lo quitó un Radar de antes, sin papelera), no falla: lo dice `planFalto` (el
 * creador ya está de vuelta; sus piezas se arman de nuevo).
 * @param {{filas: Record<string, any>[], plan?: Record<string, any>[], papelera?: number[]} | Record<string, any>[]} quitado
 *   lo que devolvió quitarCreador (o, como antes, solo sus filas)
 * @returns {Promise<{filas: any[], plan: any[], planFalto: boolean}>}
 */
export const restaurarCreadores = async quitado => {
  const { filas = [], plan = [], papelera = [] } = Array.isArray(quitado) ? { filas: quitado } : (quitado || {});
  if (!filas.length) return { filas: [], plan: [], planFalto: false };
  const nuevas = /** @type {FilaNueva<'campana_creadores'>[]} */ (
    filas.map(f => Object.fromEntries(COLUMNAS_RESTAURAR.filter(c => c in f).map(c => [c, f[c]]))));
  const vueltas = alDia('campana_creadores', alMenosUna(await pedir(supabase.from('campana_creadores').insert(nuevas)
    .select(COLUMNAS_CARGA.campana_creadores))));
  if (!plan.length) return { filas: vueltas, plan: [], planFalto: false };
  if (!papelera.length) return { filas: vueltas, plan: [], planFalto: true };
  try {
    return { filas: vueltas, plan: await restaurarPiezasPlan(papelera), planFalto: false };
  } catch {
    return { filas: vueltas, plan: [], planFalto: true };
  }
};

/**
 * Pulido v5: Deshacer "Agregar a campaña…" (S83). La RPC `quitar_agregados` quita de la campaña solo las filas de esos
 * persona_id que siguen como se crearon y devuelve, por cada uno, `motivo`: null si salió; si no, por qué queda
 * (publicaciones, plan, formulario, responsable, estado, cambios, sin_permiso) o `no_esta` (ya no estaba). Las que
 * salieron (o ya no estaban) salen también de memoria.
 * @param {string} campanaId @param {string[]} personaIds
 * @returns {Promise<{persona_id: string, motivo: string | null}[]>}
 */
export const quitarAgregados = async (campanaId, personaIds) => {
  const r = await pedir(supabase.rpc('quitar_agregados', { p_campana: campanaId, p_persona_ids: personaIds }));
  const lista = Array.isArray(r) ? r : [];
  quitarFilas('campana_creadores', lista.filter(x => x.motivo == null || x.motivo === 'no_esta')
    .map(x => ({ campana_id: campanaId, persona_id: x.persona_id })), CLAVES_FILAS.campana_creadores);
  return lista;
};

/* ---------- S84: el lote de la vista de la campaña ---------- */

/** Relee de a 100 las filas de esos persona_id en la campaña y las deja en memoria; si falla, sin filas (ya se guardó). */
const releerCreadores = async (campanaId, ids) => {
  const filas = [];
  try {
    for (let i = 0; i < ids.length; i += 100)
      filas.push(...await pedir(supabase.from('campana_creadores').select(COLUMNAS_CARGA.campana_creadores)
        .eq('campana_id', campanaId).in('persona_id', ids.slice(i, i + 100))));
  } catch { return []; }
  return alDia('campana_creadores', filas);
};

/**
 * El estado de muchos creadores de una campaña en un paso (RPC `guardar_estado_creadores`, security invoker, atómica).
 * `grupos`: los ids de cada persona (una fundida tiene varios), o {ids, estado, si, previos} para Deshacer (solo si
 * sigue en `si`; con `previos`, desde el pulido v5, cada fila vuelve a su estado guardado, o a no tenerlo si era null).
 * Devuelve los que cambiaron con su estado de antes (el que se veía), `previos` (el guardado de cada fila, null si no
 * tenía) y sus filas releídas (vacías si la relectura falló).
 * @param {string} campanaId
 * @param {(string[] | {ids: string[], estado?: string, si?: string, previos?: Record<string, string | null>})[]} grupos
 * @param {'invitado' | 'acepto' | 'publico' | 'rechazo'} estado
 * @returns {Promise<{cambios: {ids: string[], antes: string, previos?: Record<string, string | null>}[], filas: any[]}>}
 */
export const guardarEstadoCreadores = async (campanaId, grupos, estado) => {
  const r = await pedir(supabase.rpc('guardar_estado_creadores', { p_campana: campanaId, p_grupos: grupos, p_estado: estado }));
  const cambios = Array.isArray(r) ? r : [];
  if (!cambios.length) return { cambios, filas: [] };
  return { cambios, filas: await releerCreadores(campanaId, cambios.flatMap(c => c.ids)) };
};

/**
 * El responsable de muchos creadores de una campaña en un paso (RPC `asignar_creadores`). `userId` null = sin
 * responsable. Con `era` (Deshacer), solo cambia las filas que todavía tienen ese responsable. Devuelve las filas que
 * cambiaron, con el de antes, y las filas releídas.
 * @param {string} campanaId @param {string[]} personaIds todos los ids (los de las fundidas también)
 * @param {string | null} userId @param {{era?: string | null}} [o]
 * @returns {Promise<{cambios: {persona_id: string, antes: string | null}[], filas: any[]}>}
 */
export const asignarCreadores = async (campanaId, personaIds, userId, o = {}) => {
  const args = { p_campana: campanaId, p_personas: personaIds, p_user: userId,
    ...('era' in o ? { p_revisar: true, p_era: o.era ?? null } : {}) };
  const r = await pedir(supabase.rpc('asignar_creadores', args));
  const cambios = Array.isArray(r) ? r : [];
  if (!cambios.length) return { cambios, filas: [] };
  return { cambios, filas: await releerCreadores(campanaId, cambios.map(c => c.persona_id)) };
};

/* ---------- pasos manuales de cada campaña (S32) ---------- */

// Los pasos "a mano" del flujo de una campaña (tabla campana_pasos): qué hay que hacer, para cuándo y si ya
// se hizo. Un paso vencido y sin marcar es una alerta (calculo/alertas.js). La marca de "hecho" la firma la
// base: acá se manda cualquier hecho_at (o null para desmarcar) y el trigger pone now() y auth.uid().
const COLUMNAS_PASO = 'id, campana_id, paso, responsable, vence, hecho_at, hecho_por';

/**
 * Todos los pasos de todas las campañas, por fecha de vencimiento. Paginado como la carga inicial.
 * Si la tabla no existe todavía en la base (la migración no se aplicó) lanza un ErrorGuardado de tipo
 * 'base': quien llama decide qué hacer (el Home sigue sin alertas de pasos).
 * @returns {Promise<{id: number, campana_id: string, paso: string, responsable: string | null, vence: string | null,
 *   hecho_at: string | null, hecho_por: string | null}[]>}
 */
export const leerPasos = () => paginar(async (a, b) => ({ error: null, data: await pedir(supabase.from('campana_pasos')
  .select(COLUMNAS_PASO).order('vence', { ascending: true, nullsFirst: false }).order('id', { ascending: true })
  .range(a, b)) }), 'No se pudieron leer los pasos');

/**
 * Marca un paso como hecho (o lo vuelve a pendiente con `hecho = false`). Devuelve la fila como quedó, con la
 * firma que puso la base.
 * @param {number} id
 * @param {boolean} [hecho]
 */
export const marcarPaso = async (id, hecho = true) => {
  const filas = alMenosUna(await pedir(supabase.from('campana_pasos')
    .update({ hecho_at: hecho ? new Date().toISOString() : null }).eq('id', id).select(COLUMNAS_PASO)));
  return filas[0];
};

/**
 * Deshacer "Marcar como hecho" (2026-11-17): vuelve el paso a pendiente solo si sigue con la misma marca de hecho que
 * puso la base (`hecho_at`, la versión del paso). Si otro lo desmarcó o lo volvió a marcar después, no toca nada y
 * devuelve null (no lanza: quien deshace dice por qué).
 * @param {number} id
 * @param {string} hechoEn el `hecho_at` que devolvió marcarPaso
 */
export const desmarcarPaso = async (id, hechoEn) => {
  const filas = await pedir(supabase.from('campana_pasos').update({ hecho_at: null }).eq('id', id).eq('hecho_at', hechoEn)
    .select(COLUMNAS_PASO));
  return filas[0] ?? null;
};

/**
 * S88: borra un paso (Deshacer "¿Qué sigue?" de Mi día, que lo acaba de crear). La RLS de S81 deja borrar a quien ve la
 * campaña; si no borra ninguno, es una falla de permiso (ErrorGuardado).
 * @param {number} id
 */
export const borrarPaso = async id => {
  alMenosUna(await pedir(supabase.from('campana_pasos').delete().eq('id', id).select('id')));
};

/**
 * Crea los pasos manuales de una campaña (los usa S38 al ponerla en marcha). Cada paso lleva su texto y,
 * si tiene fecha límite, `vence` en AAAA-MM-DD; `responsable` es el id de auth.uid() de a quién le toca
 * (opcional). Nacen pendientes. Devuelve las filas creadas, con su `id`.
 * @param {string} campanaId el id de la campaña (campanas.id)
 * @param {{paso: string, vence?: string | null, responsable?: string | null}[]} pasos
 * @returns {Promise<{id: number, campana_id: string, paso: string, responsable: string | null, vence: string | null,
 *   hecho_at: string | null, hecho_por: string | null}[]>}
 */
export const crearPasos = async (campanaId, pasos) => {
  if (!pasos.length) return [];
  const filas = pasos.map(p => ({ campana_id: campanaId, paso: p.paso, vence: p.vence ?? null, responsable: p.responsable ?? null }));
  return pedir(supabase.from('campana_pasos').insert(filas).select(COLUMNAS_PASO));
};
