// S75 · Qué mensaje ve la persona cuando la carga de los datos falla (lo usa datos/cargar.js). Puro: si el aparato
// tiene red llega por parámetro (navigator.onLine). S106: qué es un pedido que no llegó lo dice calculo/red.js.
import { esFallaDeRed } from './red.js';

/** Supabase no contesta aunque el aparato tiene red: puede ser la base en pausa (plan gratis) o caída. */
export const MSJ_SIN_RESPUESTA = 'El Radar no está respondiendo. Si sigue así, avísale a un admin '
  + '(puede que la base esté en pausa).';

/**
 * El tipo y el mensaje de un error de carga: `tiempo` (pasaron los 15 s), `red` (el aparato no tiene conexión),
 * `sin-respuesta` (con red, la petición no llegó a la base o la base contestó 5xx) o `base` (la base contestó con un
 * error propio, por ejemplo un permiso).
 * @param {{porTiempo: boolean, enLinea: boolean, error: any}} falla
 * @returns {{tipo: 'tiempo' | 'red' | 'sin-respuesta' | 'base', mensaje: string}}
 */
export const errorDeCarga = ({ porTiempo, enLinea, error }) => {
  if (porTiempo) return { tipo: 'tiempo', mensaje: 'La base tardó más de 15 segundos en responder.' };
  if (!enLinea) return { tipo: 'red', mensaje: 'No pudimos conectar con la base. Revisa tu conexión.' };
  if (esFallaDeRed(error) || Number(error?.status) >= 500) return { tipo: 'sin-respuesta', mensaje: MSJ_SIN_RESPUESTA };
  return { tipo: 'base', mensaje: 'La base respondió con un error al cargar los datos.' };
};

/* ---------- S106 (R1): la sonda de la base ----------
   Con la base en pausa, auth-js reintenta renovar el token unos 25 s y el arranque, que espera 15 s, decía "La base
   tardó más de 15 segundos". Ante 'tiempo' (o 'red') con el aparato en línea, el arranque y la carga le preguntan a
   /auth/v1/health con un tope de 5 s (datos/cliente.js, sondearBase): si tampoco llega, o contesta 540 (proyecto en
   pausa) u otro 5xx, se dice MSJ_SIN_RESPUESTA. */

/**
 * Si conviene sondear la base antes de decir el error: solo ante 'tiempo' o 'red' con el aparato en línea.
 * @param {string} tipo @param {boolean} enLinea navigator.onLine === true
 * @returns {boolean}
 */
export const pideSonda = (tipo, enLinea) => enLinea === true && (tipo === 'tiempo' || tipo === 'red');

/**
 * El error después de la sonda: si la base tampoco respondió, que puede estar en pausa; si no, el mismo.
 * @template {{tipo: string, mensaje: string}} E
 * @param {E} error @param {'responde' | 'sin-respuesta'} sonda
 * @returns {E | {tipo: 'sin-respuesta', mensaje: string}}
 */
export const trasSonda = (error, sonda) =>
  sonda === 'sin-respuesta' ? { tipo: 'sin-respuesta', mensaje: MSJ_SIN_RESPUESTA } : error;

/* ---------- Revisar el acceso al entrar (auditoría de fiabilidad, 2026-11-18) ----------
   La membresía, la seguridad del equipo y el estado del código son lo primero que el arranque le pide a la base: con
   la base en pausa o caída, el arranque se corta ahí. Antes decía siempre "Revisa tu conexión"; ahora dice lo mismo
   que la carga (sin red, base que no responde o que tardó), y "No pudimos revisar tu acceso" queda para cuando la base
   contestó con un error propio (por ejemplo, un permiso). */

/** Cuánto espera el arranque cada paso de revisar el acceso antes de mostrar el error con "Reintentar". */
export const TOPE_ACCESO_MS = 15_000;

/** La base contestó con un error propio al revisar el acceso. */
export const MSJ_ACCESO = 'No pudimos revisar tu acceso. Vuelve a intentar y, si sigue, avísale a un admin.';

/**
 * El tipo y el mensaje de una falla al revisar el acceso: los de errorDeCarga, salvo el error propio de la base.
 * @param {{porTiempo: boolean, enLinea: boolean, error: any}} falla
 * @returns {{tipo: 'tiempo' | 'red' | 'sin-respuesta' | 'base', mensaje: string}}
 */
export const errorDeAcceso = (falla) => {
  const r = errorDeCarga(falla);
  return r.tipo === 'base' ? { tipo: 'base', mensaje: MSJ_ACCESO } : r;
};

/**
 * Espera la promesa como mucho `ms`: si no termina antes, rechaza con un Error de nombre 'TopeDeTiempo'. No cancela
 * nada (lo que siga en vuelo termina solo, o lo corta el tope de datos/cliente.js).
 * @template T @param {Promise<T>} promesa @param {number} ms
 * @returns {Promise<T>}
 */
export const limitarTiempo = (promesa, ms) => new Promise((resolver, rechazar) => {
  const reloj = setTimeout(() => rechazar(Object.assign(new Error(`Pasaron ${ms} ms sin respuesta`), { name: 'TopeDeTiempo' })), ms);
  Promise.resolve(promesa).then(
    v => { clearTimeout(reloj); resolver(v); },
    e => { clearTimeout(reloj); rechazar(e); });
});

/**
 * S81: si el error de una lectura es "esa tabla no existe" (Postgres 42P01; PostgREST PGRST205 cuando no la tiene
 * en su esquema). Una tabla opcional de la carga (`responsables`) se da entonces por vacía.
 * @param {any} error @returns {boolean}
 */
export const faltaLaTabla = error => ['42P01', 'PGRST205'].includes(String(error?.code || ''));

/* ---------- Rendimiento (2026-11-16): las páginas de una tabla en paralelo ----------
   La carga pide la primera página de cada tabla con count=exact y, con ese total, las demás juntas. Las páginas van
   por posición (offset), así que una fila que entra o sale antes de un corte mientras se piden corre las siguientes:
   la última de una página se repetiría en la otra o la primera de la otra no llegaría nunca. Para notarlo, cada página
   después de la primera empieza en la última fila de la anterior (una de solape) y tiene que empezar justo con ella. */

/**
 * Dónde empieza la página k (0 es la primera): cada una después de la primera empieza en la última fila de la anterior.
 * @param {number} k @param {number} porPagina
 * @returns {number}
 */
export const desdeDePagina = (k, porPagina) => k * (porPagina - 1);

/**
 * Dónde empieza cada página después de la primera, con el total de la tabla (el count=exact de la primera). La
 * página k empieza en k·(porPagina − 1): la primera fila de cada una es la última de la anterior. Se piden las
 * necesarias para que la última venga incompleta (si llega llena, entraron filas: juntarPaginas dice 'sigue'). Con
 * `total` ≤ `porPagina` la primera ya trajo la tabla entera, sin otra.
 * @param {number} total @param {number} porPagina
 * @returns {number[]}
 */
export const desdesDePaginas = (total, porPagina) => {
  if (!(total > porPagina)) return [];
  const paso = porPagina - 1;
  return Array.from({ length: Math.floor((total - 1) / paso) }, (_, i) => desdeDePagina(i + 1, porPagina));
};

/**
 * La clave de una fila según las columnas por las que se ordena la carga (`'id'`, `'campana_id,persona_id'`): la
 * clave primaria de cada tabla. El separador es el carácter nulo, que un texto de Postgres no puede tener.
 * @param {string} orden
 * @returns {(fila: Record<string, any>) => string}
 */
export const claveDeOrden = orden => {
  const columnas = orden.split(',').map(c => c.trim());
  return fila => columnas.map(c => String(fila[c])).join('\u0000');
};

/**
 * Junta las páginas de una tabla en su orden, sin repetir la fila de solape, y dice si calzan:
 * - `completa`: cada página empieza con la última fila de la anterior y la última vino incompleta;
 * - `sigue`: todas vinieron llenas (entraron filas después del conteo): falta pedir la siguiente;
 * - `descalce`: una no empieza donde terminó la anterior (o trae filas después de la que cerró la tabla): entraron o
 *   salieron filas antes de ese corte mientras se pedían y hay que volver a leer la tabla.
 * Con `descalce` las filas igual salen, sin repetir ninguna (por clave) y en el orden en que llegaron, por si ya no
 * quedan intentos.
 * @param {Record<string, any>[][]} paginas @param {(fila: Record<string, any>) => string} clave @param {number} porPagina
 * @returns {{estado: 'completa' | 'sigue' | 'descalce', filas: Record<string, any>[]}}
 */
export const juntarPaginas = (paginas, clave, porPagina) => {
  /** @type {Record<string, any>[]} */
  const filas = [];
  const vistas = new Set();
  let calzan = true;
  let cerrada = false;
  paginas.forEach((pagina, k) => {
    if (cerrada) { if (pagina.length) calzan = false; return; }
    if (k > 0) {
      const anterior = paginas[k - 1];
      if (!pagina.length || clave(pagina[0]) !== clave(anterior[anterior.length - 1])) calzan = false;
    }
    for (const fila of pagina) {
      const c = clave(fila);
      if (!vistas.has(c)) { vistas.add(c); filas.push(fila); }
    }
    if (pagina.length < porPagina) cerrada = true;
  });
  return { estado: !calzan ? 'descalce' : cerrada ? 'completa' : 'sigue', filas };
};
