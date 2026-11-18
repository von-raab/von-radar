// El brief de Crear campaña en la versión B (S36): las plataformas y los formatos que se pueden
// elegir, las fechas obligatorias, las keywords como chips y lo que va a `campanas.extra`.
// Lógica pura: la vista (vistas/campanas.js) pinta y lee los campos; acá se valida y se normaliza.
// S37 (a quién invitamos) y S38 (el flujo) agregan lo suyo en `campana_creadores.extra`, no acá.

/** Las plataformas del brief (los ids de `cuentas.red`; el nombre para mostrar está en ui/redes.js, RED). */
export const PLATAFORMAS = Object.freeze(['INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET']);
/** Los formatos de publicación que se pueden pedir (el texto es el valor que se guarda). */
export const FORMATOS = Object.freeze(['Reel', 'Post', 'Carrusel', 'Story', 'Video TikTok', 'Live', 'Short']);
/** Las plataformas que trae una campaña nueva en B, hasta que alguien toque las chips. */
export const PLATAFORMAS_DEF = Object.freeze(['INSTA', 'TIK_TOK']);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** @param {unknown} v @returns {v is string} una fecha AAAA-MM-DD de verdad (el 31 de febrero no pasa) */
export const fechaISOValida = v => typeof v === 'string' && ISO.test(v)
  && new Date(v + 'T12:00:00').toISOString().slice(0, 10) === v;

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
 * Lo que va a `campanas.extra` desde el brief de B: solo plataformas y formatos conocidos, sin repetir,
 * en el orden de las listas, y las keywords normalizadas. Las claves siempre están (aunque vacías), para
 * que lo que lea A o S37/S38 encuentre arrays y no `undefined`.
 * @param {{plataformas?: Iterable<string>, formatos?: Iterable<string>, keywords?: Iterable<string>}} brief
 * @returns {{plataformas: string[], formatos: string[], keywords: string[]}}
 */
export const extraBrief = ({ plataformas = [], formatos = [], keywords = [] }) => {
  const plat = new Set(plataformas), fmt = new Set(formatos);
  return {
    plataformas: PLATAFORMAS.filter(p => plat.has(p)),
    formatos: FORMATOS.filter(f => fmt.has(f)),
    keywords: [...keywords].reduce(/** @type {(lista: string[], texto: string) => string[]} */ (agregarKeyword),
      /** @type {string[]} */ ([])),
  };
};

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
