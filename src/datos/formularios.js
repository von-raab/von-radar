// S55 · Las respuestas del formulario para creadores, desde el Radar (solo en B). Entran por la RPC pública
// enviar_formulario; acá solo se leen. Son datos personales: la RLS deja leerlas a los miembros (las mismas reglas
// que contactos) y no se cargan con el resto ni van a la copia local: se piden al abrir "Enviar formulario".
import { supabase } from './cliente.js';
import { pedir } from './trabajo.js';

/**
 * @typedef {{id: number, campana_id: string, persona_id: string, acepta: boolean, nombre: string|null,
 *   direccion: string|null, comuna: string|null, telefono: string|null, nota: string|null,
 *   consentimiento_en: string|null, created_at: string}} RespuestaFormulario
 */

const COLUMNAS = 'id, campana_id, persona_id, acepta, nombre, direccion, comuna, telefono, nota, consentimiento_en, created_at';

/**
 * Las respuestas de un creador en una campaña, la más nueva primero (máximo 3 por enlace).
 * @param {string} campanaId @param {string[]} personaIds los ids de la persona (una fundida tiene varios)
 * @returns {Promise<RespuestaFormulario[]>}
 */
export const leerRespuestas = async (campanaId, personaIds) =>
  (await pedir(supabase.from('respuestas_formulario').select(COLUMNAS)
    .eq('campana_id', campanaId).in('persona_id', personaIds)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(20))) || [];
