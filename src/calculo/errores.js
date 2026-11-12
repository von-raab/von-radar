// El registro de errores de la app (S48), lo puro: limpiar lo que se manda a `errores_cliente` y agrupar lo que lee
// Eficiencia. Nunca sale un dato personal: el mensaje se recorta y se le quitan correos, RUT, teléfonos con
// separadores, tokens de enlaces públicos, números de 6 dígitos o más, los parámetros de las URLs (donde viajan
// tokens y filtros) y los valores que Postgres repite en sus errores (`Key (col)=(valor)`). El archivo queda solo
// con su ruta. Lo que no tiene la forma esperada (vista, versión, línea) se manda como null en vez de mandarlo
// raro: la base lo rechazaría.

/** El largo máximo del mensaje (la base lo exige con un check). */
export const MENSAJE_MAX = 500;
/** Cuántos errores distintos manda como máximo una sesión. */
export const TOPE_SESION = 20;
const ARCHIVO_MAX = 200;
const NAVEGADOR_MAX = 200;

const URL_RE = /\bhttps?:\/\/[^\s"'<>()]+/gi;
const CORREO_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const RUT_RE = /\b\d{1,2}(?:\.?\d{3}){2}-[\dkK]\b/g;
const NUMERO_RE = /\d{6,}/g;
// S64: teléfonos con separadores (+56 9 1234 5678, (2) 2345 6789, 9-8765-4321): grupos de dígitos con espacio, punto,
// guion o paréntesis. Cuenta como teléfono si junta de 8 a 15 dígitos y no es una fecha ISO. Termina donde deja de
// haber dígitos: lo puede seguir ':' o una letra ("…5678: duplicado"), pero no ':' y un dígito, que es una hora
// ("2026-11-09 12:30" sigue siendo una fecha). Los espacios ya vienen normalizados (tab, no separable, fino…).
const TELEFONO_RE = /(?<![\w+(])\+?(?:\(\d{1,4}\)|\d{1,4})(?:[ .-]?(?:\(\d{1,4}\)|\d{1,5})){2,}(?!\d|:\d)/g;
const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
// S64: un token de enlace público (32 bytes en base64url = 43 caracteres), suelto o en la ruta de una URL.
const TOKEN_RE = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g;
const VALOR_BASE_RE = /\)=\([^)]*\)/g;            // "Key (usuario_norm)=(alguien)" de los errores de Postgres

/** @param {unknown} v @returns {string} */
const texto = v => {
  if (v == null) return '';
  try { return String(v); } catch { return ''; }
};

/** Un grupo de dígitos con separadores que parece teléfono → [teléfono]. @param {string} t */
const telefono = t => {
  const digitos = t.replace(/\D/g, '').length;
  // sin separadores lo cubre NUMERO_RE (6 dígitos o más), igual que antes
  const separado = /\d[ .()-]+\d/.test(t);
  return separado && digitos >= 8 && digitos <= 15 && !FECHA_ISO_RE.test(t) ? '[teléfono]' : t;
};

/** A una URL le quita lo que va desde `?` o `#`, y lo marca. @param {string} u */
const sinParametros = u => {
  const i = u.search(/[?#]/);
  return i < 0 ? u : u.slice(0, i) + u[i] + '…';
};

/**
 * Limpia el mensaje de un error antes de mandarlo: los espacios juntos (primero, para que un teléfono con tab o
 * espacio no separable se vea como uno normal), URLs sin parámetros, sin correos, tokens, RUT, teléfonos ni
 * números largos, y cortado en MENSAJE_MAX.
 * @param {unknown} mensaje
 * @param {number} [max]
 * @returns {string}
 */
export const limpiarMensaje = (mensaje, max = MENSAJE_MAX) => {
  const t = texto(mensaje)
    .replace(/\s+/g, ' ')
    .replace(URL_RE, sinParametros)
    .replace(VALOR_BASE_RE, ')=(…)')
    .replace(CORREO_RE, '[correo]')
    .replace(TOKEN_RE, '[token]')
    .replace(RUT_RE, '[rut]')
    .replace(TELEFONO_RE, telefono)
    .replace(NUMERO_RE, '[número]')
    .trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
};

/**
 * El archivo donde ocurrió el error, solo con su ruta (sin dominio, parámetros ni fragmento). Sin archivo, null.
 * @param {unknown} archivo
 * @returns {string | null}
 */
export const limpiarArchivo = archivo => {
  let t = texto(archivo).trim();
  if (!t) return null;
  t = t.replace(/^https?:\/\/[^/?#]*/i, '').replace(/[?#].*$/, '');
  return limpiarMensaje(t, ARCHIVO_MAX) || null;
};

/**
 * La fila que se manda a `errores_cliente`, ya limpia. Sin mensaje, null (no se manda).
 * @param {{mensaje?: unknown, archivo?: unknown, linea?: unknown, vista?: unknown, version?: unknown, navegador?: unknown}} e
 * @returns {{mensaje: string, archivo: string | null, linea: number | null, vista: string | null, version: string | null, navegador: string | null} | null}
 */
export const armarError = ({ mensaje, archivo, linea, vista, version, navegador }) => {
  const m = limpiarMensaje(mensaje);
  if (!m) return null;
  const v = texto(vista), ver = texto(version), nav = texto(navegador).trim();
  return {
    mensaje: m,
    archivo: limpiarArchivo(archivo),
    linea: Number.isInteger(linea) && /** @type {number} */ (linea) >= 0 && /** @type {number} */ (linea) <= 10_000_000 ? /** @type {number} */ (linea) : null,
    vista: /^[a-z][a-z-]{0,29}$/.test(v) ? v : null,
    version: /^[\w.-]{1,20}$/.test(ver) ? ver : null,
    navegador: nav ? nav.slice(0, NAVEGADOR_MAX) : null,
  };
};

/**
 * El tope anti-spam de una sesión: deja pasar cada mensaje una sola vez y no más de `max` en total.
 * @param {{max?: number}} [opciones]
 * @returns {(mensaje: string) => boolean} si ese mensaje se manda
 */
export const crearTope = ({ max = TOPE_SESION } = {}) => {
  const vistos = new Set();
  return mensaje => {
    if (vistos.has(mensaje) || vistos.size >= max) return false;
    vistos.add(mensaje);
    return true;
  };
};

/**
 * Los errores leídos, agrupados por mensaje: cuántas veces, en qué vistas y versiones, y cuándo fue el último. Los
 * que más se repiten primero; con el mismo conteo, el más reciente.
 * @param {{mensaje: string, creado: string, vista?: string | null, version?: string | null}[]} filas
 * @returns {{mensaje: string, n: number, vistas: string[], versiones: string[], ultimo: string}[]}
 */
export const agruparErrores = filas => {
  /** @type {Map<string, {mensaje: string, n: number, vistas: Set<string>, versiones: Set<string>, ultimo: string}>} */
  const grupos = new Map();
  for (const f of filas) {
    const g = grupos.get(f.mensaje) || { mensaje: f.mensaje, n: 0, vistas: new Set(), versiones: new Set(), ultimo: '' };
    g.n++;
    if (f.vista) g.vistas.add(f.vista);
    if (f.version) g.versiones.add(f.version);
    if (f.creado > g.ultimo) g.ultimo = f.creado;
    grupos.set(f.mensaje, g);
  }
  return [...grupos.values()]
    .map(g => ({ mensaje: g.mensaje, n: g.n, vistas: [...g.vistas].sort(), versiones: [...g.versiones].sort(), ultimo: g.ultimo }))
    .sort((a, b) => b.n - a.n || (a.ultimo < b.ultimo ? 1 : a.ultimo > b.ultimo ? -1 : 0));
};
