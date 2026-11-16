// Dónde quedan los datos ya cargados (S18) hasta que estado.js los toma. arranque.js los deja acá con
// fijarDatos() y recién después importa el Radar (main.js → estado.js), que los lee con datosCargados()
// al armar D, M, B y P. Este módulo no importa supabase-js ni nada de la página.
import { fundirFilas } from '../calculo/vivo.js';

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
// `datos` puede ser una función que los arma (S62): el Radar la llama después de esperar lo que se esté guardando.
/** @typedef {{meta: any, personas: any[], trabajo?: any, config?: any}} Datos */
/** @type {((datos: Datos | (() => Datos)) => unknown) | null} */
let alActualizar = null;
/** @param {(datos: Datos | (() => Datos)) => unknown} f */
export const alActualizarDatos = f => { alActualizar = f; };
/** Los datos frescos reemplazan a los de la copia. @param {Datos | (() => Datos)} datos */
export const actualizarDatos = async datos => {
  if (alActualizar) await alActualizar(datos);
  else DATOS = typeof datos === 'function' ? datos() : datos;
};

// S47 (solo en B): las filas crudas de la última carga (o de la copia local, sin contactos), tal como llegaron de la
// base. Los cambios en vivo se aplican sobre ellas y de ahí sale el estado del Radar (adaptar) y la copia de S45.
/** @type {Record<string, any[]> | null} */
let FILAS = null;
/** @param {Record<string, any[]>} filas */
export const fijarFilas = filas => { FILAS = filas; };
/** Las filas en memoria, o null si todavía no hay. */
export const filasActuales = () => FILAS;
// S62: lo propio que se guarda (datos/trabajo.js, la configuración) vuelve de la base como filas, con las columnas de
// la carga, y se junta con las de memoria (anotarFilas): los cambios en vivo de otra persona y la vuelta tras un corte
// rearman el estado desde acá, y así no deshacen lo recién guardado. El Radar (B) se anota con avisoFilas para dejar
// también la copia local al día; así datos/ no importa nada de las vistas.
// Si mientras tanto corre una carga completa (la real después de la copia, la relectura al volver), lo que se guarde
// se anota también en su diario y se vuelve a aplicar sobre las filas que traiga: pudo leer esa tabla antes.
/** @type {() => unknown} */
let alCambiarFilas = () => {};
/** @param {() => unknown} f */
export const avisoFilas = f => { alCambiarFilas = f; };
/** @type {Set<[string, any[], string[] | undefined][]>} */
const DIARIOS = new Set();
/**
 * Junta en memoria las filas que devolvió un guardado propio.
 * @param {string} tabla @param {any[]} filas @param {string[]} [claves] las columnas de la clave (por defecto `id`)
 */
export const anotarFilas = (tabla, filas, claves) => {
  if (!filas?.length) return;
  DIARIOS.forEach(d => d.push([tabla, filas, claves]));
  if (!FILAS) return;
  FILAS[tabla] = fundirFilas(FILAS[tabla], filas, claves);
  try { alCambiarFilas(); } catch { /* la copia es un extra: nunca rompe un guardado */ }
};
/**
 * S81: saca de memoria las filas que un guardado propio borró en la base (quitar a un responsable), por su `id`.
 * Si quedaran, el próximo rearmado (un cambio en vivo, la copia local) las traería de vuelta.
 * @param {string} tabla @param {any[]} ids
 */
export const quitarFilas = (tabla, ids) => {
  if (!ids?.length) return;
  const fuera = new Set(ids.map(String));
  DIARIOS.forEach(d => d.push([tabla, [], undefined, fuera]));
  if (!FILAS || !Array.isArray(FILAS[tabla])) return;
  FILAS[tabla] = FILAS[tabla].filter(f => !fuera.has(String(f?.id)));
  try { alCambiarFilas(); } catch { /* la copia es un extra: nunca rompe un guardado */ }
};
/** Empieza una carga completa. @returns {[string, any[], string[] | undefined][]} su diario */
export const empezarCarga = () => { const d = []; DIARIOS.add(d); return d; };
/**
 * Termina la carga: lo propio guardado mientras corría vuelve a aplicarse sobre las filas que trajo (solo en las
 * tablas que trae y sin volver atrás una versión más nueva). Devuelve las mismas filas.
 * @template {Record<string, any[]>} F @param {[string, any[], string[] | undefined][]} diario @param {F} filas @returns {F}
 */
export const terminarCarga = (diario, filas) => {
  DIARIOS.delete(diario);
  for (const [tabla, nuevas, claves, fuera] of /** @type {any[]} */ (diario)) {
    if (!Array.isArray(filas[tabla])) continue;
    /** @type {any} */ (filas)[tabla] = fuera
      ? filas[tabla].filter(f => !fuera.has(String(f?.id)))
      : fundirFilas(filas[tabla], nuevas, claves, { noRetroceder: true });
  }
  return filas;
};
