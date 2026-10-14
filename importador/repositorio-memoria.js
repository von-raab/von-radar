/* ===== REPOSITORIO EN MEMORIA =====
   Las mismas reglas que la base —upsert por clave natural, y solo se lee y se cuenta lo que tiene
   `origen = import`— pero sin Supabase. Lo usan las pruebas y el ensayo completo
   (`npm run ensayo`), que pasa los datos de verdad por todo el camino para ver los conteos y
   comprobar que una segunda corrida no cambia nada. */
import { TABLAS } from './esquema.js';

export const claveDe = (tabla, fila) => TABLAS[tabla].clave.map(c => String(fila[c])).join(' ');

export function repositorioMemoria(inicial = {}) {
  const datos = new Map();
  const escrituras = [];
  for (const [tabla, filas] of Object.entries(inicial)) {
    datos.set(tabla, new Map(filas.map(f => [claveDe(tabla, f), { ...f }])));
  }
  const tablaDe = t => {
    if (!datos.has(t)) datos.set(t, new Map());
    return datos.get(t);
  };

  return {
    escrituras,
    filasDe: t => [...tablaDe(t).values()],
    async leer(tabla) {
      return [...tablaDe(tabla).values()].filter(f => f.origen === 'import');
    },
    async escribir(tabla, filas) {
      escrituras.push({ tabla, n: filas.length });
      filas.forEach(f => tablaDe(tabla).set(claveDe(tabla, f), { ...f }));
    },
    async contar(tabla) {
      return [...tablaDe(tabla).values()].filter(f => f.origen === 'import').length;
    },
  };
}
