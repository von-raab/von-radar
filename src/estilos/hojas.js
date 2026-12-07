// Apoyo de los tests de estilos (no entra al build): las hojas de la app en el orden en que las carga app.css, y el
// texto de un área partida en varios archivos (pantallas/base-*.css, radar/…), unido en ese mismo orden.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = import.meta.dirname;
/** Las hojas que importa app.css, en orden, con su ruta desde src/estilos ('radar/…', 'pantallas/…'). */
export const HOJAS = [...readFileSync(join(DIR, 'app.css'), 'utf8').matchAll(/@import "\.\/([^"]+)"/g)].map(m => m[1]);
/**
 * El texto de un área, en el orden de carga: 'radar' (todo radar/), 'pantallas/base' (base-*.css) o
 * 'pantallas/plan' (plan.css). Falla si no hay ninguna hoja con ese nombre.
 * @param {string} area
 */
export const leerArea = area => {
  const hojas = HOJAS.filter(h => h === `${area}.css` || h.startsWith(`${area}-`) || h.startsWith(`${area}/`));
  if (!hojas.length) throw new Error(`app.css no carga ninguna hoja de ${area}`);
  return hojas.map(h => readFileSync(join(DIR, h), 'utf8')).join('\n');
};
