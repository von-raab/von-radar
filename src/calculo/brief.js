// El brief de Crear campaña en la versión B (S36): las plataformas y los formatos que se pueden
// elegir, las fechas obligatorias, las keywords como chips y lo que va a `campanas.extra`.
// Lógica pura: la vista (vistas/campanas.js) pinta y lee los campos; acá se valida y se normaliza.
// S37 (a quién invitamos) y S38 (el flujo) agregan lo suyo en `campana_creadores.extra`, no acá.

/** Las plataformas del brief (los ids de `cuentas.red`; el nombre para mostrar está en ui/redes.js, RED). */
export const PLATAFORMAS = Object.freeze(['INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET']);
/** Los formatos de publicación que se pueden pedir (el texto es el valor que se guarda). */
export const FORMATOS = Object.freeze(['Reel', 'Post', 'Carrusel', 'Story', 'Video TikTok', 'Live', 'Short']);
/** Las plataformas que trae una campaña nueva, hasta que alguien toque las chips. */
export const PLATAFORMAS_DEF = Object.freeze(['INSTA', 'TIK_TOK']);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/**
 * Una fecha AAAA-MM-DD de verdad (el 31 de febrero no pasa). Se lee en UTC: el mediodía local de un aparato en UTC+12
 * o más ya es el día anterior en UTC, y toda fecha salía inválida.
 * @param {unknown} v @returns {v is string}
 */
export const fechaISOValida = v => typeof v === 'string' && ISO.test(v)
  && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;

/**
 * Las fechas de la campaña: las dos obligatorias y el término no antes del inicio (la base también
 * lo exige: `campanas_periodo_valido`).
 * @param {unknown} desde
 * @param {unknown} hasta
 * @returns {{ok: true, desde: string, hasta: string} | {ok: false, campo: 'desde'|'hasta', error: string}}
 */
export const validarFechas = (desde, hasta) => {
  if (!fechaISOValida(desde)) return { ok: false, campo: 'desde', error: 'Falta la fecha de inicio de la campaña.' };
  if (!fechaISOValida(hasta)) return { ok: false, campo: 'hasta', error: 'Falta la fecha de término de la campaña.' };
  if (hasta < desde) return { ok: false, campo: 'hasta', error: 'El término tiene que ser el mismo día del inicio o después.' };
  return { ok: true, desde, hasta };
};

/**
 * Una keyword tal como se guarda: sin espacios de más ni "#", en minúsculas (así "Skincare" y
 * "skincare" son la misma). Vacía si no queda nada.
 * @param {unknown} texto
 * @returns {string}
 */
export const normKeyword = texto => String(texto ?? '').normalize('NFC').replace(/^[\s#]+/, '')
  .replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40);

/**
 * Agrega una keyword a la lista si no estaba. Devuelve una lista nueva (o la misma si no cambió).
 * @param {readonly string[]} lista
 * @param {unknown} texto
 * @returns {string[]}
 */
export const agregarKeyword = (lista, texto) => {
  const k = normKeyword(texto);
  if (!k || lista.includes(k)) return [...lista];
  return [...lista, k];
};

/**
 * Las keywords que ya se usaron en otras campañas, de la más repetida a la menos (y en orden alfabético
 * entre iguales): son las que se sugieren al escribir.
 * @param {readonly {keywords?: unknown}[]} campanas
 * @returns {string[]}
 */
export const keywordsUsadas = campanas => {
  /** @type {Map<string, number>} */
  const veces = new Map();
  for (const c of campanas) {
    if (!Array.isArray(c.keywords)) continue;
    for (const k of new Set(c.keywords.map(normKeyword))) if (k) veces.set(k, (veces.get(k) || 0) + 1);
  }
  return [...veces].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).map(([k]) => k);
};

/**
 * Lo que va a `campanas.extra` desde el brief: solo plataformas y formatos conocidos, sin repetir,
 * en el orden de las listas, y las keywords normalizadas. Las claves siempre están (aunque vacías), para
 * que lo que lean S37/S38 encuentre arrays y no `undefined`. S95: `aprobacion` (true solo si se marcó
 * "Requiere aprobación antes de publicar"; S96 también la usa) y `variantes` (limpiarVariantes).
 * @param {{plataformas?: Iterable<string>, formatos?: Iterable<string>, keywords?: Iterable<string>,
 *   aprobacion?: unknown, variantes?: unknown}} brief
 * @returns {{plataformas: string[], formatos: string[], keywords: string[], aprobacion: boolean, variantes: Variante[]}}
 */
export const extraBrief = ({ plataformas = [], formatos = [], keywords = [], aprobacion = false, variantes = [] }) => {
  const plat = new Set(plataformas), fmt = new Set(formatos);
  return {
    plataformas: PLATAFORMAS.filter(p => plat.has(p)),
    formatos: FORMATOS.filter(f => fmt.has(f)),
    keywords: [...keywords].reduce(/** @type {(lista: string[], texto: string) => string[]} */ (agregarKeyword),
      /** @type {string[]} */ ([])),
    aprobacion: aprobacion === true,
    variantes: limpiarVariantes(variantes),
  };
};

/* ---------- Variantes del producto (S95) ----------
   Lo que el creador elige en su formulario: una opción de cada variante ("Talla: S, M, L"). Se escriben en el brief
   de B, una por línea, y van a campanas.extra.variantes como [{nombre, opciones}]. La base (enviar_formulario y
   formulario_publico, migración formulario_v2) aplica los mismos topes. */

/** @typedef {{nombre: string, opciones: string[]}} Variante */

/** Cuántas variantes puede tener una campaña, cuántas opciones cada una y cuántos caracteres un nombre u opción. */
export const VARIANTES_MAX = 3;
export const OPCIONES_MAX = 20;
export const OPCION_LARGO = 40;

const limpio = (/** @type {unknown} */ t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const EJEMPLO_VARIANTE = 'Talla: S, M, L';

/** Las opciones sin repetir (sin distinguir mayúsculas), en el orden escrito. @param {string[]} lista */
const sinRepetir = lista => {
  const vistas = new Set();
  return lista.filter(x => { const k = x.toLowerCase(); if (vistas.has(k)) return false; vistas.add(k); return true; });
};

/**
 * Las variantes guardadas, solo lo que tiene forma: hasta VARIANTES_MAX con nombre y al menos una opción de texto;
 * nombres y opciones recortados a OPCION_LARGO, hasta OPCIONES_MAX opciones sin repetir.
 * @param {unknown} lista
 * @returns {Variante[]}
 */
export const limpiarVariantes = lista => (Array.isArray(lista) ? lista : [])
  .map(v => {
    const nombre = limpio(v?.nombre).slice(0, OPCION_LARGO);
    const opciones = sinRepetir((Array.isArray(v?.opciones) ? v.opciones : [])
      .filter(o => typeof o === 'string').map(o => limpio(o).slice(0, OPCION_LARGO)).filter(Boolean))
      .slice(0, OPCIONES_MAX);
    return typeof v?.nombre === 'string' && nombre && opciones.length ? { nombre, opciones } : null;
  })
  .filter(v => v !== null).slice(0, VARIANTES_MAX);

/**
 * Lo escrito en "Variantes del producto": una por línea, "Nombre: opción, opción".
 * @param {unknown} texto
 * @returns {{ok: true, variantes: Variante[]} | {ok: false, error: string}}
 */
export const validarVariantes = texto => {
  const lineas = String(texto ?? '').split(/\r?\n/).map(limpio).filter(Boolean);
  if (lineas.length > VARIANTES_MAX) {
    return { ok: false, error: `«Variantes» admite hasta ${VARIANTES_MAX} líneas: tiene ${lineas.length}.` };
  }
  /** @type {Variante[]} */ const variantes = [];
  for (const [i, l] of lineas.entries()) {
    const dos = l.indexOf(':');
    const nombre = dos < 0 ? '' : limpio(l.slice(0, dos));
    const opciones = dos < 0 ? [] : sinRepetir(l.slice(dos + 1).split(',').map(limpio).filter(Boolean));
    if (!nombre || !opciones.length) {
      return { ok: false, error: `Revisa la línea ${i + 1} de «Variantes»: escribe el nombre, dos puntos y las opciones (${EJEMPLO_VARIANTE}).` };
    }
    if (nombre.length > OPCION_LARGO) {
      return { ok: false, error: `El nombre de la línea ${i + 1} de «Variantes» pasa de ${OPCION_LARGO} caracteres: acórtalo.` };
    }
    if (opciones.length > OPCIONES_MAX) {
      return { ok: false, error: `«${nombre}» tiene ${opciones.length} opciones: el máximo es ${OPCIONES_MAX}.` };
    }
    const larga = opciones.find(o => o.length > OPCION_LARGO);
    if (larga) return { ok: false, error: `Una opción de «${nombre}» pasa de ${OPCION_LARGO} caracteres: acórtala.` };
    const repetida = variantes.find(v => v.nombre.toLowerCase() === nombre.toLowerCase());
    if (repetida) {
      return { ok: false, error: `«${repetida.nombre}» está dos veces en «Variantes»: deja una sola línea con todas sus opciones.` };
    }
    variantes.push({ nombre, opciones });
  }
  return { ok: true, variantes };
};

/** Las variantes guardadas vueltas texto, una por línea (para llenar el campo al editar). @param {unknown} lista */
export const textoVariantes = lista => limpiarVariantes(lista).map(v => `${v.nombre}: ${v.opciones.join(', ')}`).join('\n');

/** Cómo se leen en la campaña: "Talla (S, M, L)". @param {unknown} lista @returns {string[]} */
export const variantesTexto = lista => limpiarVariantes(lista).map(v => `${v.nombre} (${v.opciones.join(', ')})`);

/* ---------- Qué sí / Qué no y el porqué de cada creador (S68) ----------
   "Qué sí" y "Qué no" se escriben en el brief de B, una línea por ítem, y van a campanas.extra.dos / donts (los
   muestra el formulario público de S55). El porqué de cada creador se escribe en Scouting y va a
   propuestas.brief.porque[<persona_id>] (lo muestra la lista pública de S54). */

/** Cuántos ítems puede tener cada lista, y cuántos caracteres cada ítem. */
export const QUE_MAX = 10;
export const QUE_LARGO = 120;
/** Cuántos caracteres puede tener el porqué de un creador. */
export const PORQUE_MAX = 300;

/**
 * Lo escrito en "Qué sí" o "Qué no", una línea por ítem: sin espacios de más, sin viñetas pegadas al principio
 * (-, •, *) y sin líneas vacías.
 * @param {unknown} texto
 * @returns {string[]}
 */
export const listaQue = texto => String(texto ?? '').split(/\r?\n/)
  .map(l => l.replace(/^\s*[-•*]\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);

/**
 * Una lista guardada vuelta texto, una línea por ítem (para llenar el campo al editar). Solo los textos.
 * @param {unknown} lista
 * @returns {string}
 */
export const textoQue = lista => (Array.isArray(lista) ? lista : []).filter(x => typeof x === 'string' && x).join('\n');

/** @param {string[]} items @param {'dos' | 'donts'} campo */
const revisarQue = (items, campo) => {
  const nombre = campo === 'dos' ? '«Qué sí»' : '«Qué no»';
  if (items.length > QUE_MAX) return { ok: false, campo, error: `${nombre} admite hasta ${QUE_MAX} líneas: tiene ${items.length}.` };
  const i = items.findIndex(x => x.length > QUE_LARGO);
  if (i >= 0) return { ok: false, campo, error: `La línea ${i + 1} de ${nombre} pasa de ${QUE_LARGO} caracteres: acórtala o pártela en dos.` };
  return null;
};

/**
 * "Qué sí" y "Qué no" del brief: hasta QUE_MAX ítems de hasta QUE_LARGO caracteres cada uno.
 * @param {unknown} dos lo escrito en "Qué sí"
 * @param {unknown} donts lo escrito en "Qué no"
 * @returns {{ok: true, dos: string[], donts: string[]} | {ok: false, campo: 'dos' | 'donts', error: string}}
 */
export const validarQue = (dos, donts) => {
  const si = listaQue(dos), no = listaQue(donts);
  const mal = revisarQue(si, 'dos') || revisarQue(no, 'donts');
  return mal ? /** @type {{ok: false, campo: 'dos' | 'donts', error: string}} */ (mal) : { ok: true, dos: si, donts: no };
};

/**
 * El porqué de un creador tal como se guarda: sin espacios de más y hasta PORQUE_MAX caracteres.
 * @param {unknown} texto
 * @returns {string}
 */
export const limpiarPorque = texto => String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, PORQUE_MAX);

/**
 * El `brief.porque` que se guarda: lo que ya tenía la propuesta con lo escrito ahora encima (un texto vacío lo
 * borra). Solo textos, limpios. No cambia lo que recibe.
 * @param {Record<string, unknown> | null | undefined} base
 * @param {Record<string, unknown> | null | undefined} cambios
 * @returns {Record<string, string>}
 */
export const juntarPorque = (base, cambios) => {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [id, v] of Object.entries({ ...(base || {}), ...(cambios || {}) })) {
    const t = typeof v === 'string' ? limpiarPorque(v) : '';
    if (t) out[id] = t;
  }
  return out;
};

/**
 * El código de una campaña nueva se arma con esto (vistas/campanas/crear.js): `slugCamp(cliente) + '-' + slugCamp(nombre)`.
 * Sin acentos, en minúsculas, lo que no es letra o número pasa a un guion, y hasta 34 caracteres; vacío, "campana".
 * @returns {string}
 */
export const slugCamp = (/** @type {unknown} */ t) => String(t || 'campana').normalize('NFD').replace(/[̀-ͯ]/g,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,34);
