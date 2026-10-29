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
    keywords: [...keywords].reduce(agregarKeyword, /** @type {string[]} */ ([])),
  };
};
