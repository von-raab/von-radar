// S45, abrir al instante: lo puro de la copia local de lo último cargado. La copia la guarda
// datos/cache.js en IndexedDB; acá se arma, se revisa y se dice su edad.
//
// La copia nunca lleva datos de contacto (RUT, teléfono, dirección, correo): esos se piden siempre a la base.
// Por eso quedan vacías `contactos` y `despachos` (que trae RUT, teléfono y nombre de quien recibe), y se sacan
// las ediciones del equipo sobre esos mismos campos.

/**
 * La versión de la forma de la copia: si cambia, la copia vieja se descarta. 2 desde S75: las copias 1 son de antes
 * de `campanas.archivada_en` (S68) y abrían con las archivadas como si no lo estuvieran. 3 desde S81: las copias 2 son
 * de cuando todo el equipo veía todas las campañas y propuestas (ahora cada quien, las suyas) y no traen `responsables`.
 * 4 desde S87: las copias 3 no traen `piezas_plan` (abrirían sin las piezas comprometidas hasta la carga real).
 * 5 desde S84: las copias 4 no traen `campana_creadores.responsable` (abrirían con todos "sin responsable").
 * 6 desde S89: las copias 5 no traen `recordatorios` (abrirían sin ellos hasta la carga real).
 * 7 desde S91: las copias 6 no traen `favoritos` (la barra abriría sin ellos hasta la carga real).
 * 8 desde S96: las copias 7 no traen el borrador, `extra.sin_aprobar` ni `estado_previo` de `piezas_plan` (una pieza
 *   publicada sin aprobación abriría como publicada a secas hasta la carga real).
 */
export const ESQUEMA_COPIA = 8;
/** Hasta qué edad sirve una copia: 7 días. */
export const EDAD_MAX_MS = 7 * 24 * 3600 * 1000;
/** Las tablas que nunca van a la copia: las de datos de contacto y, desde S92, los avisos (se leen o archivan en otro
 * aparato: una copia los mostraría como sin leer hasta la carga real). Una copia de antes no los trae: sigue valiendo. */
export const TABLAS_FUERA = ['contactos', 'despachos', 'avisos'];
/**
 * Los campos de `ediciones` que son datos de contacto (y de envío, del agente, y la foto vieja en data URL). S112
 * (SEG-1): la misma lista que private.campos_sensibles() de la base, que los rechaza en `ediciones`; la carga no los
 * pide y la copia no los guarda (por si quedara alguna fila de antes). Un Vitest (cache.test.js) compara las dos.
 */
export const CAMPOS_PERSONALES = ['rut', 'telefono', 'direccion', 'email', 'correo', 'depto', 'cp', 'codigo_postal',
  'nombre_ficha', 'agente', 'agente_email', 'agente_tel', 'foto'];

/**
 * Las filas de la carga sin los datos de contacto. No cambia lo que recibe.
 * @param {Record<string, any[]>} filas
 * @returns {Record<string, any[]>}
 */
export const sinDatosPersonales = filas => {
  const fuera = new Set(CAMPOS_PERSONALES);
  const out = { ...filas };
  TABLAS_FUERA.forEach(t => { out[t] = []; });
  out.ediciones = (filas.ediciones || []).filter(e => !fuera.has(e?.campo));
  return out;
};

/**
 * La copia que se guarda: las filas sin datos de contacto, de quién es, cuándo se guardó y la versión del esquema.
 * @param {Record<string, any[]>} filas @param {string} userId @param {number} ahora (ms)
 * @returns {{esquema: number, user_id: string, guardada: number, filas: Record<string, any[]>}}
 */
export const armarCopia = (filas, userId, ahora) =>
  ({ esquema: ESQUEMA_COPIA, user_id: userId, guardada: ahora, filas: sinDatosPersonales(filas) });

/**
 * Si la copia sirve para abrir: del mismo usuario, del esquema actual, de menos de 7 días, bien formada y sin
 * contactos.
 * @param {any} copia @param {string} userId @param {number} ahora (ms)
 * @returns {boolean}
 */
export const copiaValida = (copia, userId, ahora) => {
  if (!copia || typeof copia !== 'object' || !userId) return false;
  if (copia.esquema !== ESQUEMA_COPIA || copia.user_id !== userId) return false;
  if (typeof copia.guardada !== 'number' || !Number.isFinite(copia.guardada)) return false;
  const edad = ahora - copia.guardada;
  if (edad < 0 || edad >= EDAD_MAX_MS) return false;
  const f = copia.filas;
  if (!f || typeof f !== 'object' || !Array.isArray(f.personas)) return false;
  return TABLAS_FUERA.every(t => !f[t] || (Array.isArray(f[t]) && f[t].length === 0));
};

/** Cuántos ms tiene la copia (nunca negativo). @param {{guardada: number}} copia @param {number} ahora */
export const edadCopia = (copia, ahora) => Math.max(0, ahora - copia.guardada);

/** La edad dicha para la persona: "hace un momento", "hace 5 min", "hace 2 h", "hace 3 días". @param {number} ms */
export const textoEdad = ms => {
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
};

/* ---------- S106 (R9): la copia, como mucho cada 60 s ----------
   La copia (~6 MB) se reescribía entera 1 s después de cada guardado y de cada cambio en vivo, y el clon de IndexedDB
   corre en el hilo principal: tirones de ~280 ms en equipos de gama media justo al retomar la escritura. Ahora el
   primer cambio pendiente programa una escritura a los 60 s (los que llegan mientras tanto entran en esa misma), que
   corre cuando el navegador queda libre (requestIdleCallback); al ocultar la pestaña o salir de la página (`ya`), lo
   pendiente se escribe al tiro. Los relojes llegan por parámetro (vistas/vivo.js les pasa los del navegador). */

/** Cada cuánto, como mucho, se reescribe la copia local. */
export const COPIA_CADA_MS = 60_000;

/**
 * @param {{escribir: () => unknown, programar: (f: () => void, ms: number) => any, cancelar: (id: any) => void,
 *   enReposo: (f: () => void) => unknown, cada?: number}} o
 * @returns {{pronto: () => void, ya: () => void}} `pronto`: hay un cambio; `ya`: escribir lo pendiente ahora
 */
export const crearCopiaEspaciada = ({ escribir, programar, cancelar, enReposo, cada = COPIA_CADA_MS }) => {
  let pendiente = false;
  /** @type {any} */
  let reloj = null;
  const ya = () => {
    if (reloj !== null) { cancelar(reloj); reloj = null; }
    if (!pendiente) return;
    pendiente = false;
    escribir();
  };
  const pronto = () => {
    pendiente = true;
    if (reloj !== null) return;
    reloj = programar(() => { reloj = null; enReposo(ya); }, cada);
  };
  return { pronto, ya };
};
