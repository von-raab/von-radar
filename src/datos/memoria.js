// Dónde quedan los datos ya cargados (S18) hasta que estado.js los toma. arranque.js los deja acá con
// fijarDatos() y recién después importa el Radar (main.js → estado.js), que los lee con datosCargados()
// al armar D, M, B y P. Este módulo no importa supabase-js ni nada de la página.

/** @type {{meta: any, personas: any[]} | null} */
let DATOS = null;
/** @type {{email: string, rol: string, nombre: string | null} | null} */
let MIEMBRO = null;

/** @param {{meta: any, personas: any[]}} datos @param {{email: string, rol: string, nombre: string | null}} miembro */
export const fijarDatos = (datos, miembro) => { DATOS = datos; MIEMBRO = miembro; };

/** Los datos cargados. Falla fuerte si alguien los pide antes de tiempo: nunca hay un Radar sin datos. */
export const datosCargados = () => {
  if (!DATOS) throw new Error('El Radar se armó antes de cargar los datos');
  return DATOS;
};

/** Quién usa el Radar y con qué rol (de `miembros`). */
export const miembroActual = () => MIEMBRO;
