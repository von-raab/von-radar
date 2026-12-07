// S55 · Las respuestas del formulario para creadores, desde el Radar. Entran por la RPC pública
// enviar_formulario; acá solo se leen. Son datos personales: la RLS deja leerlas a quien ve la campaña (S81) y no se
// cargan con el resto ni van a la copia local: se piden al abrir "Formulario" de un creador o al apretar "Descargar
// envíos" (S95).
import { supabase } from './cliente.js';
import { pedir } from './trabajo.js';

/**
 * @typedef {{id: number, campana_id: string, persona_id: string, acepta: boolean, nombre: string|null,
 *   direccion: string|null, comuna: string|null, telefono: string|null, nota: string|null,
 *   consentimiento_en: string|null, created_at: string, region: string|null, comuna_cut: string|null,
 *   numero: string|null, depto: string|null, referencia: string|null, variantes: Record<string, string>|null,
 *   acepta_aprobacion: boolean|null}} RespuestaFormulario
 */

/** Las columnas que se leen (S95: la dirección por partes, las variantes y la casilla de aprobación). */
// En un solo texto fijo: así tsc revisa cada columna contra la tabla (datos/tipos-de-la-base.js).
export const COLUMNAS_RESPUESTA = 'id, campana_id, persona_id, acepta, nombre, direccion, comuna, telefono, nota, consentimiento_en, created_at, region, comuna_cut, numero, depto, referencia, variantes, acepta_aprobacion';

/**
 * Las respuestas de un creador en una campaña, la más nueva primero (máximo 3 por enlace).
 * @param {string} campanaId @param {string[]} personaIds los ids de la persona (una fundida tiene varios)
 * @returns {Promise<RespuestaFormulario[]>}
 */
export const leerRespuestas = async (campanaId, personaIds) =>
  (await pedir(supabase.from('respuestas_formulario').select(COLUMNAS_RESPUESTA)
    .eq('campana_id', campanaId).in('persona_id', personaIds)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(20))) || [];

/**
 * Todas las respuestas de una campaña, para "Descargar envíos" (S95): la última de cada creador decide si va
 * (calculo/formulario.js, ultimasAceptadas). Cada enlace admite 3 envíos: 2000 alcanza para cientos de creadores.
 * @param {string} campanaId @returns {Promise<RespuestaFormulario[]>}
 */
export const leerEnvios = async campanaId =>
  (await pedir(supabase.from('respuestas_formulario').select(COLUMNAS_RESPUESTA)
    .eq('campana_id', campanaId).order('created_at', { ascending: false }).limit(2000))) || [];
