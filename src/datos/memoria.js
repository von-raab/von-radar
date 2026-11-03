// Dónde quedan los datos ya cargados (S18) hasta que estado.js los toma. arranque.js los deja acá con
// fijarDatos() y recién después importa el Radar (main.js → estado.js), que los lee con datosCargados()
// al armar D, M, B y P. Este módulo no importa supabase-js ni nada de la página.

/** @type {{meta: any, personas: any[], trabajo?: any, config?: any} | null} */
let DATOS = null;
/** @type {{email: string, rol: string, nombre: string | null, id?: string} | null} */
let MIEMBRO = null;

/** @param {{meta: any, personas: any[], trabajo?: any, config?: any}} datos @param {{email: string, rol: string, nombre: string | null, id?: string}} miembro */
export const fijarDatos = (datos, miembro) => { DATOS = datos; MIEMBRO = miembro; };

/** Los datos cargados. Falla fuerte si alguien los pide antes de tiempo: nunca hay un Radar sin datos. */
export const datosCargados = () => {
  if (!DATOS) throw new Error('El Radar se armó antes de cargar los datos');
  return DATOS;
};

/** Quién usa el Radar, con qué rol (de `miembros`) y su id de usuario (`id`, el de auth.uid()). */
export const miembroActual = () => MIEMBRO;

// Lo que el Radar necesita hacer antes de "Salir" (S20: mandar la actividad pendiente mientras todavía hay sesión).
// arranque.js lo llama sin importar nada del Radar: así lo de la actividad queda en el archivo del Radar.
let antes = () => Promise.resolve();
/** @param {() => Promise<any>} f */
export const antesDeSalir = f => { antes = f; };
/** Corre lo que el Radar dejó para antes de salir; si falla, se sale igual. */
export const prepararSalida = () => Promise.resolve().then(() => antes()).catch(() => {});

// S45 (solo en B): el Radar pudo abrir con la copia local de la última carga. Cuando llega la carga real,
// arranque.js se la pasa con actualizarDatos() y el Radar (main.js, que se anotó con alActualizarDatos)
// reemplaza lo que tiene en memoria y vuelve a pintar la vista. Así arranque.js no importa nada del Radar.
/** @type {((datos: any) => unknown) | null} */
let alActualizar = null;
/** @param {(datos: {meta: any, personas: any[], trabajo?: any, config?: any}) => unknown} f */
export const alActualizarDatos = f => { alActualizar = f; };
/** Los datos frescos reemplazan a los de la copia. @param {{meta: any, personas: any[], trabajo?: any, config?: any}} datos */
export const actualizarDatos = async datos => {
  if (alActualizar) await alActualizar(datos);
  else DATOS = datos;
};

// S47 (solo en B): las filas crudas de la última carga (o de la copia local, sin contactos), tal como llegaron de la
// base. Los cambios en vivo se aplican sobre ellas y de ahí sale el estado del Radar (adaptar) y la copia de S45.
/** @type {Record<string, any[]> | null} */
let FILAS = null;
/** @param {Record<string, any[]>} filas */
export const fijarFilas = filas => { FILAS = filas; };
/** Las filas en memoria, o null si todavía no hay. */
export const filasActuales = () => FILAS;
