// Guardar el trabajo del equipo en Supabase (S19): altas manuales, ediciones de la plantilla, personalidad,
// audiencia manual, campañas armadas en el Radar, propuestas de scouting y, desde S35, las redes del creador. Lo que
// antes iba al almacenamiento de cada navegador.
//
// Es la entrada: las vistas y el resto de datos/ importan de acá. Por tema, el código está en
// - datos/pedir.js: pedir, ErrorGuardado y las filas que vuelven a memoria;
// - datos/trabajo-creadores.js: altas, ediciones, personalidad, audiencia, redes y fotos;
// - datos/trabajo-campanas.js: campañas, quién está en cada una, el lote y los pasos a mano;
// - y acá, las propuestas e "Importar mis datos".
//
// - Toda falla se lanza como ErrorGuardado (red, conflicto, permiso, repetido, base). Quien guarda la muestra con
//   ui/guardado.js: nada falla en silencio.
// - Propuestas: guardar exige la versión leída. Si alguien guardó antes, la base no cambia ninguna fila y acá se
//   lanza un conflicto: nunca se pisa en silencio.
import { supabase } from './cliente.js';
import { separarDataUrl } from '../calculo/fotos.js';
import { ErrorGuardado, pedir, alDia } from './pedir.js';
import { guardarAltas, migrarFotos, guardarEdiciones, guardarContacto, guardarPersonalidad, guardarAudiencia }
  from './trabajo-creadores.js';
import { CAMPOS_DE_CONTACTO } from '../calculo/ediciones.js';
import { CAMPOS_PERSONALES } from '../calculo/cache.js';
import { crearCampanas } from './trabajo-campanas.js';

export { ErrorGuardado, errorGenerico, pedir, alMenosUna, solo } from './pedir.js';
export * from './trabajo-creadores.js';
export * from './trabajo-campanas.js';

/* ---------- propuestas ---------- */

const COLUMNAS_PROPUESTA = 'id, owner, nombre, estado, brief, seleccion, version, created_at, updated_at, updated_by';

/** @param {{nombre: string, brief: any, seleccion: string[]}[]} lista */
export const crearPropuestas = async lista => {
  if (!lista.length) return [];
  return alDia('propuestas', await pedir(supabase.from('propuestas').insert(lista).select(COLUMNAS_PROPUESTA)));
};

/**
 * Guarda los cambios de una propuesta solo si nadie la guardó desde que se leyó (`version`).
 * @param {number} id @param {number} version la leída
 * @param {{nombre?: string, brief?: any, seleccion?: string[]}} cambios
 * @returns {Promise<any>} la fila con su versión nueva
 */
export const guardarPropuesta = async (id, version, cambios) => {
  const filas = await pedir(supabase.from('propuestas').update(cambios)
    .eq('id', id).eq('version', version).select(COLUMNAS_PROPUESTA));
  if (!filas.length) throw new ErrorGuardado('Alguien más editó esta propuesta.', 'conflicto');
  return alDia('propuestas', filas)[0];
};

/** La propuesta tal como está ahora en la base. @param {number} id */
export const leerPropuesta = async id => {
  const filas = await pedir(supabase.from('propuestas').select(COLUMNAS_PROPUESTA).eq('id', id));
  if (!filas.length) throw new ErrorGuardado('Esa propuesta ya no está en la base.', 'base');
  return filas[0];
};

/**
 * S88: las propuestas enviadas que la persona ve, con cuándo se envió su lista (el enlace activo más viejo), la última
 * respuesta del cliente y si confirmó (RPC esperando_cliente, security invoker). Lanza ErrorGuardado si falla.
 * @returns {Promise<{propuesta_id: number, enviada_en: string | null, ultima_respuesta: string | null, confirmada: boolean}[]>}
 */
export const leerEsperando = async () => (await pedir(supabase.rpc('esperando_cliente'))) || [];

/* ---------- importar (S11 → S19) ---------- */

/**
 * Guarda lo que trae "Importar mis datos": una operación por tipo, en orden de claves foráneas (las altas
 * antes que las ediciones que las tocan). Si un paso falla se detiene y dice cuáles alcanzaron a entrar.
 * La personalidad y la audiencia son un UPDATE por persona y por cuenta.
 * @param {{altas: ReturnType<typeof import('./trabajo-creadores.js').filasAlta>[], ediciones: any[], campanas: any[],
 *   propuestas: any[], pers: {persona_id: string, personalidad: string[]}[], aud: {persona_id: string, red: string, audiencia_manual: any}[]}} plan
 * @returns {Promise<{hecho: string[], falla?: string, error?: any, propuestas: any[], campanas: any[]}>}
 */
export const importarTrabajo = async plan => {
  /** @type {string[]} */
  const hecho = [];
  /** @type {{hecho: string[], propuestas: any[], campanas: any[]}} */
  const salida = { hecho, propuestas: [], campanas: [] };
  // Las fotos en base64 no van al historial de ediciones: van a Storage (S21).
  const esFoto = e => e.campo === 'foto' && separarDataUrl(e.valor);
  const fotos = plan.ediciones.filter(esFoto);
  // S112 (SEG-1): RUT, teléfono, correo y dirección van a `contactos` (uno por persona); los demás datos de contacto
  // no se importan: la base los rechaza en `ediciones`.
  /** @type {Map<string, Record<string, string>>} */
  const contactos = new Map();
  plan.ediciones.filter(e => CAMPOS_DE_CONTACTO.includes(e.campo))
    .forEach(e => { contactos.set(e.persona_id, { ...contactos.get(e.persona_id), [e.campo]: String(e.valor) }); });
  const ediciones = plan.ediciones.filter(e => !CAMPOS_PERSONALES.includes(e.campo));
  /** @type {[string, () => Promise<unknown>][]} */
  const pasos = [
    ['altas', () => guardarAltas(plan.altas)],
    ['fotos', () => migrarFotos(fotos)],
    ['ediciones', async () => {
      await guardarEdiciones(ediciones);
      for (const [id, campos] of contactos) await guardarContacto(id, campos);
    }],
    ['campañas', async () => { salida.campanas = await crearCampanas(plan.campanas); }],
    ['propuestas', async () => { salida.propuestas = await crearPropuestas(plan.propuestas); }],
    ['personalidad', () => Promise.all(plan.pers.map(x => guardarPersonalidad(x.persona_id, x.personalidad)))],
    ['audiencias', () => Promise.all(plan.aud.map(x => guardarAudiencia(x.persona_id, x.red, x.audiencia_manual)))],
  ];
  for (const [nombre, paso] of pasos) {
    try { await paso(); } catch (e) { return { ...salida, falla: nombre, error: e }; }
    hecho.push(nombre);
  }
  return salida;
};
