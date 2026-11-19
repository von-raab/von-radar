// Los enlaces públicos desde el Radar (S53): crear, listar, revocar y, desde S77, renovar. Los usan S54 (lista para el cliente), S55
// (formulario para creadores) y S57 (reporte final) con el componente "Copiar enlace" de ui/enlace-publico.js.
//
// El token sale UNA vez, en la respuesta de crear_enlace_publico (la base guarda solo su sha256): no se puede volver
// a leer. Quién lo creó lo pone la base (auth.uid()); revocar es poner revocado_en, y la fecha también la pone la
// base. La RLS deja revocar solo a quien lo creó o a un admin: si no, 0 filas → ErrorGuardado 'permiso'.
import { supabase } from './cliente.js';
import { pedir, alMenosUna } from './trabajo.js';

/**
 * @typedef {{id: number, tipo: string, propuesta_id: number|null, campana_id: string|null, persona_id: string|null,
 *   expira_en: string, revocado_en: string|null, usos: number, max_usos: number|null, created_by: string|null,
 *   created_at: string}} EnlacePublico
 */

// Todo menos el hash (authenticated no puede leerlo).
const COLUMNAS = 'id, tipo, propuesta_id, campana_id, persona_id, expira_en, revocado_en, usos, max_usos, created_by, created_at';

/**
 * Crea un enlace y devuelve el token (la única vez que se ve).
 * @param {{tipo: 'lista'|'formulario'|'reporte'|'revision', propuestaId?: number, campanaId?: string, personaId?: string,
 *   expiraEn?: string, maxUsos?: number}} p
 * @returns {Promise<{id: number, token: string, expira_en: string}>}
 */
export const crearEnlace = async ({ tipo, propuestaId, campanaId, personaId, expiraEn, maxUsos }) =>
  pedir(supabase.rpc('crear_enlace_publico', {
    p_tipo: tipo,
    p_propuesta_id: propuestaId ?? null,
    p_campana_id: campanaId ?? null,
    p_persona_id: personaId ?? null,
    p_expira_en: expiraEn ?? null,
    p_max_usos: maxUsos ?? null,
  }));

/**
 * Los enlaces de un recurso (el más nuevo primero), revocados incluidos.
 * @param {{tipo: string, propuestaId?: number, campanaId?: string, personaId?: string}} p
 * @returns {Promise<EnlacePublico[]>}
 */
export const listarEnlaces = async ({ tipo, propuestaId, campanaId, personaId }) => {
  let q = supabase.from('enlaces_publicos').select(COLUMNAS).eq('tipo', tipo);
  if (propuestaId != null) q = q.eq('propuesta_id', propuestaId);
  if (campanaId != null) q = q.eq('campana_id', campanaId);
  if (personaId != null) q = q.eq('persona_id', personaId);
  return (await pedir(q.order('created_at', { ascending: false }).order('id', { ascending: false }))) || [];
};

/**
 * S77: renueva un enlace en el mismo enlace (renovar_enlace): corre expira_en a `dias` desde ahora (máximo 90). Mismo
 * token, mismas respuestas del cliente. Solo quien lo creó o un admin (si no, ErrorGuardado 'permiso').
 * @param {number} id @param {number} dias @returns {Promise<{id: number, expira_en: string}>}
 */
export const renovarEnlace = async (id, dias) =>
  pedir(supabase.rpc('renovar_enlace', { p_id: id, p_dias: dias }));

/** Revoca un enlace (sin vuelta atrás). @param {number} id @returns {Promise<EnlacePublico>} */
export const revocarEnlace = async id =>
  alMenosUna(await pedir(supabase.from('enlaces_publicos')
    .update({ revocado_en: new Date().toISOString() }).eq('id', id).select(COLUMNAS)))[0];
