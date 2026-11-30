// S106 (R7) · "Hay una versión nueva del Radar · Recargar".
//
// Vercel deja de servir los /assets/*-hash.js del deploy anterior y la sesión dura días: una pestaña abierta antes de
// un deploy pide el archivo viejo y recibe 404. Las vistas que cargan aparte ya lo resolvían con su "Reintentar"
// (ui/recarga-vista.js); los demás import() quedaban rotos hasta recargar (el navegador guarda el import() fallado):
// Kal.AI no abría y los Excel, el .pptx e Importar cifras decían "Prueba de nuevo" para siempre.
//
// importarOAvisar(() => import(…)) envuelve esos import(): si no llega con red, muestra un aviso fijo con "Recargar" y
// rechaza con un error 'VersionNueva' (quien llama dice "recarga" en vez de "prueba de nuevo"). main.js escucha además
// `vite:preloadError` (el import() o el CSS que Vite no pudo precargar) y le da a "Recargar" lo que hace el Reintentar de
// las vistas: guardar la vista y recargar (fijarRecarga). Sin red no se ofrece: recargar dejaría la página del
// navegador sin conexión, y el error sigue como estaba.
import { avisar } from './avisos.js';
import { esFallaDeImport } from '../calculo/red.js';

export const TXT_VERSION_NUEVA = 'Hay una versión nueva del Radar';

let recargar = () => location.reload();
/** Lo que hace "Recargar" (main.js: guardar la vista con reintentarVista y recargar). @param {() => unknown} f */
export const fijarRecarga = f => { recargar = f; };

const enLinea = () => globalThis.navigator?.onLine !== false;

/** Muestra el aviso fijo, uno solo aunque fallen varios import(). Sin red no avisa. @returns {boolean} si avisó */
export const avisarVersionNueva = () => {
  if (!enLinea()) return false;
  avisar(TXT_VERSION_NUEVA, { clave: 'version-nueva', fijo: true, accion: { texto: 'Recargar', hacer: () => recargar() } });
  return true;
};

/** Lo que dice quien llamó en su lugar ("…: recarga para armar el Excel."). @param {string} para */
export const textoRecargar = para => `${TXT_VERSION_NUEVA}: recarga para ${para}.`;

/** ¿El error es el de un import() que no llegó por una versión nueva? @param {any} e */
export const esVersionNueva = e => e?.name === 'VersionNueva';

/**
 * Corre el import() y devuelve el módulo. Si el archivo no llegó con red, avisa y rechaza con un error 'VersionNueva';
 * cualquier otro error sale tal cual.
 * @template T @param {() => Promise<T>} f
 * @returns {Promise<T>}
 */
export const importarOAvisar = async f => {
  try { return await f(); } catch (e) {
    if (esFallaDeImport(e) && avisarVersionNueva())
      throw Object.assign(new Error(TXT_VERSION_NUEVA), { name: 'VersionNueva', cause: e });
    throw e;
  }
};
