// Fuente del paso 2 (S17): los exports de Lefty. TODAVÍA NO ESTÁ IMPLEMENTADA, a propósito.
//
// La §9.3 del PRD deja esto para cuando haya archivos de ejemplo del "motor" actual: sin ellos, cualquier
// lectura sería inventar el formato. Lo que sí queda fijo es el contrato, para que, cuando lleguen, escribir
// esta fuente sea solo traducir los archivos y no tocar el mapeo, el plan, la carga ni la verificación.
//
// CONTRATO de una fuente
// ----------------------
//   export const fuente = {
//     nombre: string,                              // sale en el encabezado del importador
//     async leer(opciones): Promise<DatosFuente>,  // opciones: lo que traiga la línea de comandos (p. ej. `archivos`)
//   };
//
//   DatosFuente = { meta, personas }, con la forma de src/datos/datos.json:
//     personas  Plantillas: una por cada MetaId de Lefty (el importador junta las de un mismo usuario con
//               fundirPersonas). Cada una trae `id` (estable entre exports: es la clave de personas), `u`, `nom`,
//               `cuentas[{red, u, link, seg, er, …}]`, `seg`, `tramo`, `er` en FRACCIÓN, `contacto{}`, `hist[]` y
//               `top_posts[]`. Lo que no tenga columna propia pasa a `extra`.
//     meta      `campanas[]` (con `id` estable: es la clave de campanas; `hist[].c` apunta a su `nombre`),
//               `bench{}` y `despachos.filas[]`.
//
// Reglas que tiene que respetar cualquier fuente:
//   · Idempotente: el mismo archivo da siempre las mismas claves (ids, usuarios y links estables).
//   · Solo datos del export. Nada del trabajo del equipo: ediciones, propuestas, personalidad, foto ni
//     audiencia manual (la carga tampoco los toca).
//   · Sin efectos: leer no escribe en la base ni imprime datos. Si algo no cuadra, lanza ErrorImportador con
//     conteos, nunca con filas.
import { ErrorImportador } from '../errores.js';

export const lefty = {
  nombre: 'lefty',
  /** @returns {Promise<{meta: any, personas: any[]}>} */
  async leer() {
    throw new ErrorImportador(
      'La fuente "lefty" (exports de Lefty) todavía no está implementada: espera los archivos de ejemplo del motor actual (PRD §9.3). '
      + 'Por ahora el importador solo carga el JSON actual: npm run importar.',
      { codigo: 2 });
  },
};
