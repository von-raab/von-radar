// Guardar el trabajo del equipo en Supabase (S19): altas manuales, ediciones de la plantilla, personalidad,
// audiencia manual, campañas armadas en el Radar y propuestas de scouting. Lo que antes iba al almacenamiento
// de cada navegador.
//
// - Autor y fecha los pone la base (migración de S19): acá nunca se mandan.
// - Toda falla se lanza como ErrorGuardado, con un mensaje para la persona y un `tipo` (red, conflicto,
//   permiso, repetido, base). Quien guarda la muestra con ui/guardado.js: nada falla en silencio.
// - Propuestas: guardar exige la versión leída. Si alguien guardó antes, la base no cambia ninguna fila y
//   acá se lanza un conflicto: nunca se pisa en silencio.
// - Las filas de un alta manual salen del mismo mapeo que usa el importador (importador/mapeo.js), con
//   origen 'manual': así el adaptador las devuelve como cualquier otra persona.
import { supabase } from './cliente.js';
import { filaPersona, filasCuentas, filaContacto, filaCampana } from '../../importador/mapeo.js';

export class ErrorGuardado extends Error {
  /** @param {string} mensaje @param {'red' | 'conflicto' | 'permiso' | 'repetido' | 'base'} tipo */
  constructor(mensaje, tipo) { super(mensaje); this.name = 'ErrorGuardado'; this.tipo = tipo; }
}

// El error de supabase-js → lo que se le dice a la persona. Nunca el mensaje técnico ni datos de filas.
const traducir = error => {
  const codigo = String(error?.code || '');
  const texto = String(error?.message || error?.name || '');
  if (!navigator.onLine || /fetch|network|abort/i.test(texto))
    return new ErrorGuardado('No hay conexión con la base.', 'red');
  if (codigo === '42501' || codigo === 'PGRST301' || /row-level security|permission denied/i.test(texto))
    return new ErrorGuardado('La base no te dejó guardar. Revisa que sigas con acceso.', 'permiso');
  if (codigo === '23505') return new ErrorGuardado('Ya existe uno igual en la base.', 'repetido');
  return new ErrorGuardado('La base no aceptó el cambio.', 'base');
};

/** Corre una consulta y devuelve sus filas; si falla, lanza un ErrorGuardado. */
const pedir = async consulta => {
  let r;
  try { r = await consulta; } catch (e) { throw traducir(e); }
  if (r.error) throw traducir(r.error);
  return r.data;
};
// Un UPDATE que la RLS no deja pasar no da error: afecta 0 filas. Eso también es una falla.
const alMenosUna = filas => {
  if (!filas || !filas.length) throw new ErrorGuardado('La base no te dejó guardar. Revisa que sigas con acceso.', 'permiso');
  return filas;
};

/* ---------- altas manuales ---------- */

/**
 * Las filas de un alta manual (la persona que arma manAPersona, antes de prepararla).
 * @param {any} p
 */
export const filasAlta = p => ({
  persona: { ...filaPersona(p), origen: 'manual' },
  cuentas: filasCuentas(p),
  contacto: filaContacto(p),
});

/**
 * Guarda varias altas manuales: una operación por tabla (personas, cuentas, contactos). Si falla a mitad,
 * borra las personas que alcanzó a crear (sus cuentas y contactos se van con ellas).
 * @param {ReturnType<typeof filasAlta>[]} altas
 */
export const guardarAltas = async altas => {
  if (!altas.length) return 0;
  const personas = altas.map(a => a.persona);
  await pedir(supabase.from('personas').insert(personas));
  try {
    await pedir(supabase.from('cuentas').insert(altas.flatMap(a => a.cuentas)));
    const contactos = altas.map(a => a.contacto).filter(Boolean);
    if (contactos.length) await pedir(supabase.from('contactos').insert(contactos));
  } catch (e) {
    await supabase.from('personas').delete().in('id', personas.map(f => f.id)).then(() => {}, () => {});
    throw e;
  }
  return altas.length;
};

/* ---------- ediciones, personalidad y audiencia ---------- */

/**
 * Agrega ediciones al historial: una fila por campo. `valor: null` deja el campo como venía de la base.
 * @param {{persona_id: string, campo: string, valor: any}[]} filas
 */
export const guardarEdiciones = async filas => {
  if (!filas.length) return [];
  return pedir(supabase.from('ediciones').insert(filas).select('id, persona_id, campo, autor, creado'));
};

/** @param {string} id @param {string[]} lista */
export const guardarPersonalidad = async (id, lista) =>
  alMenosUna(await pedir(supabase.from('personas').update({ personalidad: lista }).eq('id', id).select('id')));

/** @param {string} personaId @param {string} red @param {Record<string, any>} datos */
export const guardarAudiencia = async (personaId, red, datos) =>
  alMenosUna(await pedir(supabase.from('cuentas').update({ audiencia_manual: datos })
    .eq('persona_id', personaId).eq('red', red).select('id')));

/* ---------- campañas ---------- */

const COLUMNAS_CAMPANA = 'id, version, updated_at, created_by, updated_by';
/** Las filas de campañas armadas en el Radar (la forma de cpsLeer). @param {any[]} lista */
export const filasCampanas = lista => lista.map(c => ({ ...filaCampana(c), origen: 'radar' }));

/** @param {any[]} lista campañas con la forma de las de cpsLeer */
export const crearCampanas = async lista => {
  if (!lista.length) return [];
  return pedir(supabase.from('campanas').insert(filasCampanas(lista)).select(COLUMNAS_CAMPANA));
};

/* ---------- propuestas ---------- */

const COLUMNAS_PROPUESTA = 'id, owner, nombre, estado, brief, seleccion, version, created_at, updated_at, updated_by';

/** @param {{nombre: string, brief: any, seleccion: string[]}[]} lista */
export const crearPropuestas = async lista => {
  if (!lista.length) return [];
  return pedir(supabase.from('propuestas').insert(lista).select(COLUMNAS_PROPUESTA));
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
  return filas[0];
};

/** La propuesta tal como está ahora en la base. @param {number} id */
export const leerPropuesta = async id => {
  const filas = await pedir(supabase.from('propuestas').select(COLUMNAS_PROPUESTA).eq('id', id));
  if (!filas.length) throw new ErrorGuardado('Esa propuesta ya no está en la base.', 'base');
  return filas[0];
};

/* ---------- importar (S11 → S19) ---------- */

/**
 * Guarda lo que trae "Importar mis datos": una operación por tipo, en orden de claves foráneas (las altas
 * antes que las ediciones que las tocan). Si un paso falla se detiene y dice cuáles alcanzaron a entrar.
 * La personalidad y la audiencia son un UPDATE por persona y por cuenta.
 * @param {{altas: ReturnType<typeof filasAlta>[], ediciones: any[], campanas: any[], propuestas: any[],
 *   pers: {persona_id: string, personalidad: string[]}[], aud: {persona_id: string, red: string, audiencia_manual: any}[]}} plan
 * @returns {Promise<{hecho: string[], falla?: string, error?: any, propuestas: any[], campanas: any[]}>}
 */
export const importarTrabajo = async plan => {
  const hecho = [];
  const salida = { hecho, propuestas: [], campanas: [] };
  const pasos = [
    ['altas', () => guardarAltas(plan.altas)],
    ['ediciones', () => guardarEdiciones(plan.ediciones)],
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
