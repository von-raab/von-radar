// S106 (R2) · ¿El pedido no llegó a la base? Una sola respuesta para la carga (calculo/carga.js), los guardados
// (datos/trabajo.js, traducir) y la configuración (datos/config.js). Antes cada uno tenía su regex
// (/fetch|network|abort/) y ninguna reconocía el "Load failed" de Safari: en un iPhone sin internet la carga decía
// "La base respondió con un error" y un guardado no pasaba a "Sin conexión".
//
// postgrest-js entrega un fetch que no llegó como `{message: '<nombre>: <mensaje>', code: '', status: 0}`; auth-js,
// como AuthRetryableFetchError con status 0; Storage, con el mensaje de fetch tal cual.

/** R8 (datos/cliente.js): un pedido que iba a salir como anónimo habiendo sesión guardada no se manda. */
export const MSJ_SESION_SIN_RENOVAR = 'No se pudo renovar tu sesión. Vuelve a intentarlo cuando vuelva la conexión.';

// Los textos con que los navegadores rechazan fetch (Chrome, Firefox, Safari y Safari al cambiar de red), el nombre
// del error al inicio del mensaje (como lo arma postgrest-js) y el pedido que R8 no dejó salir.
const TEXTOS_RED = [
  /failed to fetch/i, /networkerror/i, /load failed/i, /network connection was lost/i,
  /^(TypeError|AbortError|SesionSinRenovar)\b/,
];
const NOMBRES_RED = new Set(['TypeError', 'AbortError', 'SesionSinRenovar']);

/**
 * Si un error es de un pedido que no llegó a la base (o no volvió): status 0 sin código de Postgres, un TypeError o
 * AbortError de fetch, o los textos de los navegadores. Un error que la base contestó (un código, un 4xx o 5xx) no.
 * @param {any} error
 * @returns {boolean}
 */
export const esFallaDeRed = error => {
  if (!error) return false;
  if (error.status === 0 && !String(error.code ?? '')) return true;
  if (NOMBRES_RED.has(String(error.name ?? ''))) return true;
  const texto = String(error.message ?? '');
  return texto.includes(MSJ_SESION_SIN_RENOVAR) || TEXTOS_RED.some(r => r.test(texto));
};

// R7 · Lo que dicen Chrome, Firefox y Safari cuando un import() no llega, y el CSS que Vite no pudo precargar.
const TEXTOS_IMPORT = /dynamically imported module|importing a module script failed|unable to preload css/i;

/**
 * Si un import() falló porque el archivo no llegó (un deploy nuevo borró el viejo o se cortó la red), y no por un
 * error del módulo mismo.
 * @param {any} error
 * @returns {boolean}
 */
export const esFallaDeImport = error => !!error && TEXTOS_IMPORT.test(String(error.message ?? ''));
