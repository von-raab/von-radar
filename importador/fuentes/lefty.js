/* ===== FUENTE: EXPORTS DE LEFTY (paso 2, todavía sin implementar) =====

   El paso 1 del importador carga el JSON que hoy genera el "motor" fuera de este repo. El paso 2
   es leer directo los exports de Lefty, pero la §9.3 del PRD sigue abierta: no sabemos dónde está
   ese motor ni tenemos archivos de ejemplo. Hasta que lleguen, esto es solo el contrato.

   Cuando se implemente, lo único que tiene que hacer es devolver el mismo JSON que ya sabe leer
   `mapeo.js`. Así el resto del importador —fusión, comparación, upsert, verificación— no cambia:
   se le pasa el resultado de esta función a `mapear()` en vez del de `leerDatos()`. */

export const CONTRATO = {
  recibe: 'rutas de los exports de Lefty (uno o varios archivos, tal como los entrega la ' +
          'herramienta) y, si hace falta, la planilla de despachos',
  devuelve: 'un objeto { meta, personas[] } con la misma forma que el <script id="datos"> de ' +
            'hoy: meta.bench, meta.campanas, meta.despachos, y cada persona con id, u, nom, ' +
            'cuentas[], contacto, hist[] y top_posts[]',
  reglas: [
    'el engagement va en fracción, no en porcentaje',
    'una fila por cuenta: la fusión por persona la hace fusion.js, no esta fuente',
    'los montos en pesos van en CLP, enteros',
    'nada de datos reales en los fixtures de prueba: se inventan',
  ],
  pendiente: 'PRD §9.3: falta el motor que hoy arma el JSON, o archivos de ejemplo de Lefty.',
};

export async function leerExportLefty() {
  throw new Error('La fuente Lefty todavía no está implementada: falta lo de la §9.3 del PRD ' +
                  '(el motor actual o archivos de ejemplo). Por ahora el importador carga el ' +
                  'JSON con `node importar.js`.');
}
