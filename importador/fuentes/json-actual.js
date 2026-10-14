// Fuente del paso 1: el JSON actual del Radar (src/datos/datos.json), o un archivo de la misma forma.
//
// Una fuente es un objeto `{nombre, leer(opciones)}` cuyo `leer` devuelve `{meta, personas}` con la forma del
// JSON real: es lo único que el resto del importador (mapeo, plan, carga y verificación) le pide. El contrato
// completo, con el caso que falta (los exports de Lefty), está en fuentes/lefty.js.
import { readFile } from 'node:fs/promises';
import { ErrorImportador } from '../errores.js';

/** El JSON de datos del repo: lo que hoy muestra la app. Desde S23 vive fuera del repo y se indica con IMPORTADOR_ARCHIVO. */
export const ARCHIVO_POR_DEFECTO = new URL('../../src/datos/datos.json', import.meta.url);

export const jsonActual = {
  nombre: 'json-actual',
  /**
   * @param {{archivo?: string|URL}} [opciones]
   * @returns {Promise<{meta: any, personas: any[]}>}
   */
  async leer({ archivo = ARCHIVO_POR_DEFECTO } = {}) {
    let crudo;
    try {
      crudo = await readFile(archivo, 'utf8');
    } catch (error) {
      throw new ErrorImportador(`No pude leer el archivo de datos (${error.code || error.name}).`, { codigo: 2 });
    }
    let datos;
    try {
      datos = JSON.parse(crudo);
    } catch {
      // El mensaje de JSON.parse cita un trozo del texto: no se muestra, porque son datos.
      throw new ErrorImportador('El archivo de datos no es un JSON válido.', { codigo: 2 });
    }
    if (!datos || typeof datos !== 'object' || !Array.isArray(datos.personas)) {
      throw new ErrorImportador('El archivo de datos no tiene la forma esperada: {meta, personas[]}.', { codigo: 2 });
    }
    return { meta: datos.meta || {}, personas: datos.personas };
  },
};
