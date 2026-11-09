// S59: las reglas puras de la gestión de usuarios. Las usa la Edge Function admin-usuarios (Deno) y la sección
// "Usuarios" de Ajustes en B (por src/calculo/usuarios.js). JavaScript sin dependencias, sin Deno ni DOM, para que
// corra igual en los dos lados y se pruebe con Vitest (reglas.test.js).
//
// La clave es básica a propósito (decisión del equipo: herramienta interna): solo se exige el largo, el mínimo que
// permite Supabase Auth (6). La misma política está en supabase/config.toml y en el dashboard del proyecto.

/** Dominio de las cuentas del equipo (el mismo que exige la tabla `miembros`). */
export const DOMINIO = 'vonraab.com';
/** Largo mínimo de la clave (Supabase Auth: minimum_password_length = 6, sin caracteres obligatorios). */
export const CLAVE_MINIMA = 6;
/** bcrypt solo mira los primeros 72 bytes: más largo no suma y Auth lo rechaza. */
export const CLAVE_MAXIMA = 72;
export const NOMBRE_MAXIMO = 80;
/** Los roles de `miembros` (su CHECK). */
export const ROLES = Object.freeze(['equipo', 'admin']);

/**
 * Usuario o correo → el correo de la cuenta. La misma regla que src/calculo/usuario.js (el login): sin @ se agrega
 * @vonraab.com; con @, se usa tal cual. En minúsculas y sin espacios alrededor.
 * @param {unknown} texto
 * @returns {string}
 */
export const emailDeUsuario = (texto) => {
  const t = String(texto ?? '').trim().toLowerCase();
  if (!t) return '';
  if (t.includes('@')) return t;
  return `${t}@${DOMINIO}`;
};

/** @param {string} email @returns {string} lo de antes de la @ */
export const usuarioDeEmail = (email) => String(email || '').split('@')[0];

/**
 * @param {unknown} texto
 * @returns {string} el problema, en palabras, o '' si sirve
 */
export const validarUsuario = (texto) => {
  const email = emailDeUsuario(texto);
  if (!email) return 'Escribe el usuario.';
  const [local, dominio, ...resto] = email.split('@');
  if (resto.length || dominio !== DOMINIO) return `El usuario tiene que ser de @${DOMINIO}.`;
  if (!/^[a-z0-9._-]{1,64}$/.test(local))
    return 'El usuario solo puede tener letras sin tildes, números, puntos, guiones y guion bajo.';
  return '';
};

/**
 * Solo el largo: sin mayúsculas, números ni símbolos obligatorios.
 * @param {unknown} clave
 * @returns {string}
 */
export const validarClave = (clave) => {
  const c = typeof clave === 'string' ? clave : '';
  if (!c) return 'Escribe la clave.';
  if (c.length < CLAVE_MINIMA) return `La clave tiene que tener al menos ${CLAVE_MINIMA} caracteres.`;
  if (c.length > CLAVE_MAXIMA) return `La clave puede tener hasta ${CLAVE_MAXIMA} caracteres.`;
  return '';
};

/** @param {unknown} rol @returns {string} */
export const validarRol = (rol) => (ROLES.includes(/** @type {string} */ (rol)) ? '' : 'El rol tiene que ser equipo o admin.');

/** @param {unknown} nombre @returns {string | null} */
export const limpiarNombre = (nombre) => {
  const n = String(nombre ?? '').trim().replace(/\s+/g, ' ').slice(0, NOMBRE_MAXIMO);
  return n || null;
};

// El Radar en producción, las previews de Vercel del mismo proyecto y el Radar local (vite dev o preview).
const ORIGENES = [
  /^https:\/\/von-radar\.vercel\.app$/,
  /^https:\/\/von-radar-[a-z0-9-]+\.vercel\.app$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/,
];

/**
 * @param {string | null | undefined} origen la cabecera Origin
 * @param {string[]} [extra] orígenes exactos sumados por configuración (RADAR_ORIGENES)
 */
export const origenPermitido = (origen, extra = []) =>
  typeof origen === 'string' && (extra.includes(origen) || ORIGENES.some(r => r.test(origen)));

/**
 * S70: los orígenes extra del secreto RADAR_ORIGENES (separados por coma; p. ej. el dominio propio del Radar), como
 * los manda el navegador en Origin: esquema + host + puerto, sin `/` ni ruta. Lo que no es una URL se ignora.
 * @param {string | null | undefined} texto
 * @returns {string[]}
 */
export const origenesDeEntorno = (texto) => String(texto ?? '').split(',').map(o => o.trim()).filter(Boolean)
  .flatMap(o => { try { return [new URL(o).origin]; } catch { return []; } })
  .filter(o => o !== 'null');

/**
 * Las cabeceras CORS de una respuesta. Allow-Origin solo si el origen está permitido: si no, el navegador corta.
 * @param {string | null | undefined} origen
 * @param {string[]} [extra]
 * @returns {Record<string, string>}
 */
export const cabecerasCors = (origen, extra = []) => ({
  ...(origenPermitido(origen, extra) ? { 'Access-Control-Allow-Origin': /** @type {string} */ (origen) } : {}),
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});
