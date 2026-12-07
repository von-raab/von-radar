// Dónde quedan los datos ya cargados (S18) hasta que estado.js los toma. arranque.js los deja acá con
// fijarDatos() y recién después importa el Radar (main.js → estado.js), que los lee con datosCargados()
// al armar D, M, B y P. Este módulo no importa supabase-js ni nada de la página.
import { fundirFilas, aplicarCambio } from '../calculo/vivo.js';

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

// Lo que el Radar necesita hacer antes de "Salir" mientras todavía hay sesión: mandar la actividad pendiente (S20) y,
// desde la auditoría de fiabilidad (2026-11-18), terminar lo que se está guardando (la propuesta de Scouting).
// arranque.js lo llama sin importar nada del Radar. Cada antesDeSalir suma una tarea; corren todas a la vez y se
// esperan (arranque.js les pone el tope de TOPE_SALIR_MS); si una falla, las demás siguen y se sale igual.
/** @type {Set<() => Promise<any>>} */
const ANTES = new Set();
/** @param {() => Promise<any>} f */
export const antesDeSalir = f => { ANTES.add(f); };
/** Corre lo que el Radar dejó para antes de salir; si algo falla, se sale igual. */
export const prepararSalida = () =>
  Promise.all([...ANTES].map(f => Promise.resolve().then(f).catch(() => {}))).then(() => {});

// S45: el Radar pudo abrir con la copia local de la última carga. Cuando llega la carga real,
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

// S47: las filas crudas de la última carga (o de la copia local, sin contactos), tal como llegaron de la
// base. Los cambios en vivo se aplican sobre ellas y de ahí sale el estado del Radar (adaptar) y la copia de S45.
/** @type {Record<string, any[]> | null} */
let FILAS = null;
// Mejoras (contactos a pedido): la carga trae de `contactos` solo la tarifa de quien la tiene. La fila completa de un
// creador (RUT, teléfono, dirección, correo y `extra`) llega al abrir su ficha o su editor (datos/contactos.js) y se
// anota acá: queda en las filas en memoria (así un rearmado la conserva) y una carga nueva la vuelve a juntar. Nunca va
// a la copia local (calculo/cache.js deja fuera contactos) ni se avisa a quien la guarda. `null`: se leyó y no tiene.
/** @type {Map<string, any>} */
const CONTACTOS = new Map();
const conContactosLeidos = filas => {
  const leidas = [...CONTACTOS.values()].filter(Boolean);
  if (filas && Array.isArray(filas.contactos) && leidas.length)
    filas.contactos = fundirFilas(filas.contactos, leidas, ['persona_id']);
  return filas;
};
/** Las filas de la última carga (o de la copia local); se les juntan los contactos ya leídos. @param {Record<string, any[]>} filas */
export const fijarFilas = filas => { FILAS = conContactosLeidos(filas); };
/**
 * Las filas completas de `contactos` que llegaron para estos ids (los que no traen fila, no tienen contacto).
 * @param {string[]} ids @param {any[]} filas
 */
export const anotarContactos = (ids, filas) => {
  const por = new Map((filas || []).map(f => [String(f.persona_id), f]));
  (ids || []).forEach(id => CONTACTOS.set(String(id), por.get(String(id)) || null));
  (filas || []).forEach(f => CONTACTOS.set(String(f.persona_id), f));
  if (FILAS && Array.isArray(FILAS.contactos)) FILAS.contactos = fundirFilas(FILAS.contactos, filas || [], ['persona_id']);
};
/** ¿Ya se leyó la fila completa de contactos de este id? @param {string} id */
export const contactoLeido = id => CONTACTOS.has(String(id));
/** Las filas en memoria, o null si todavía no hay. */
export const filasActuales = () => FILAS;
// S62: lo propio que se guarda (datos/trabajo.js, la configuración) vuelve de la base como filas, con las columnas de
// la carga, y se junta con las de memoria (anotarFilas): los cambios en vivo de otra persona y la vuelta tras un corte
// rearman el estado desde acá, y así no deshacen lo recién guardado. El Radar se anota con avisoFilas para dejar
// también la copia local al día; así datos/ no importa nada de las vistas.
// Si mientras tanto corre una carga completa (la real después de la copia, la relectura al volver), lo que se guarde
// se anota también en su diario y se vuelve a aplicar sobre las filas que traiga: pudo leer esa tabla antes.
// Bug #17: lo mismo con lo que llega en vivo (anotarCambio) y con lo que relee vivo (releerComoCarga).
/** @type {() => void} */
let alCambiarFilas = () => {};
/** @param {() => unknown} f */
export const avisoFilas = f => { alCambiarFilas = f; };
/** Cada entrada de un diario: la tabla y cómo se vuelve a aplicar sobre sus filas. @typedef {[string, (l: any[]) => any[]]} Entrada */
/** @type {Set<Entrada[]>} */
const DIARIOS = new Set();
/** @param {string} tabla @param {(l: any[]) => any[]} aplicar */
const alDiario = (tabla, aplicar) => DIARIOS.forEach(d => d.push([tabla, aplicar]));
/**
 * Junta en memoria las filas que devolvió un guardado propio. Devuelve las mismas filas, para que el guardado las
 * devuelva en la misma línea.
 * @template T
 * @param {string} tabla @param {T[]} filas @param {string[]} [claves] las columnas de la clave (por defecto `id`)
 * @returns {T[]}
 */
export const anotarFilas = (tabla, filas, claves) => {
  if (!filas?.length) return filas;
  alDiario(tabla, l => fundirFilas(l, filas, claves, { noRetroceder: true }));
  if (!FILAS) return filas;
  FILAS[tabla] = fundirFilas(FILAS[tabla], filas, claves);
  try { alCambiarFilas(); } catch { /* la copia es un extra: nunca rompe un guardado */ }
  return filas;
};
/**
 * S81: saca de memoria las filas que un guardado propio borró en la base (quitar a un responsable), por su `id`.
 * Si quedaran, el próximo rearmado (un cambio en vivo, la copia local) las traería de vuelta. Desde el 2026-11-17
 * (quitar a un creador de una campaña), con `claves` las filas se reconocen por esas columnas y `ids` son las filas
 * borradas (o cualquier objeto con esas columnas).
 * @param {string} tabla @param {any[]} ids @param {string[]} [claves] las columnas de la clave (por defecto `id`)
 */
export const quitarFilas = (tabla, ids, claves) => {
  if (!ids?.length) return;
  const claveDe = f => (claves || ['id']).map(c => String(f?.[c] ?? '')).join('\u001f');
  const fuera = new Set(ids.map(x => (claves ? claveDe(x) : String(x))));
  const sin = l => l.filter(f => !fuera.has(claveDe(f)));
  alDiario(tabla, sin);
  if (!FILAS || !Array.isArray(FILAS[tabla])) return;
  FILAS[tabla] = sin(FILAS[tabla]);
  try { alCambiarFilas(); } catch { /* la copia es un extra: nunca rompe un guardado */ }
};
/**
 * Bug #17: un cambio que llegó en vivo (vistas/vivo.js ya lo aplicó a las filas en memoria) se anota en el diario de
 * las cargas que corren: la carga pudo leer esa tabla antes y, si no, lo pisaría al terminar. Se vuelve a aplicar
 * en orden y sin volver atrás una versión más nueva que ya traiga la carga.
 * @param {import('../calculo/vivo.js').Cambio} cambio @param {string[]} [columnas] las que lee la carga
 */
export const anotarCambio = (cambio, columnas) =>
  alDiario(cambio.tabla, l => aplicarCambio(l, cambio, columnas, { noRetroceder: true }));
// S115 (CAR-6): cuándo terminó la última carga completa (arranque.js la anota). La primera suscripción en vivo llega
// justo después y, si la carga es de hace un momento, no relee las mismas tablas (vistas/vivo.js, alVolver).
let CARGA_EN = -Infinity;
/** Anota que una carga completa terminó ahora. */
export const marcarCargaCompleta = () => { CARGA_EN = Date.now(); };
/** Cuántos ms pasaron desde la última carga completa (Infinity si no hubo). */
export const msDesdeLaCarga = () => Date.now() - CARGA_EN;
/** Empieza una carga completa. @returns {Entrada[]} su diario */
export const empezarCarga = () => { /** @type {Entrada[]} */ const d = []; DIARIOS.add(d); return d; };
/**
 * Termina la carga: lo propio guardado y lo que llegó en vivo mientras corría vuelve a aplicarse sobre las filas que
 * trajo (solo en las tablas que trae y sin volver atrás una versión más nueva). Devuelve las mismas filas.
 * @template {Record<string, any[]>} F @param {Entrada[]} diario @param {F} filas @returns {F}
 */
export const terminarCarga = (diario, filas) => {
  DIARIOS.delete(diario);
  for (const [tabla, aplicar] of diario) {
    if (Array.isArray(filas[tabla])) /** @type {any} */ (filas)[tabla] = aplicar(filas[tabla]);
  }
  return filas;
};
/**
 * Bug #17: relee algunas tablas (vivo, al quedar suscrito o al volver tras un corte) como una carga más: lo propio y
 * lo que llega en vivo mientras tanto vuelve a aplicarse sobre lo releído. Y si corre otra carga (la real, después de
 * la copia local), lo releído reemplaza esas tablas en lo que ella traiga, en el lugar en que empezó la relectura: lo
 * que llegue después se vuelve a aplicar encima. Si `leer` falla, lanza y las otras cargas quedan como estaban.
 * @param {string[]} tablas @param {() => Promise<Record<string, any[]>>} leer
 * @returns {Promise<Record<string, any[]>>}
 */
export const releerComoCarga = async (tablas, leer) => {
  /** @type {Record<string, any[]> | null} */
  let releidas = null;
  tablas.forEach(t => alDiario(t, l => releidas?.[t] ?? l));
  const diario = empezarCarga();
  try {
    releidas = terminarCarga(diario, await leer());
    return releidas;
  } finally { terminarCarga(diario, {}); }
};
