/* ===== CARGA IDEMPOTENTE =====
   Compara lo que hay en la base contra lo que trae el JSON y escribe solo lo que cambió. Correrlo
   dos veces seguidas deja la base igual y reporta cero cambios.

   Solo mira y solo escribe las filas con `origen = 'import'`: lo que el equipo creó a mano no se
   cuenta, no se pisa y no desbalancea la verificación. Las tablas del equipo (`ediciones`,
   `propuestas`, `actividad`, `miembros`) no se tocan nunca.

   Habla con un `repositorio` (leer / escribir / contar), no con supabase-js directo: así la
   lógica se prueba sin base y la parte específica de Supabase queda en un solo archivo. */
import { TABLAS, ORDEN } from './esquema.js';

export const LOTE = 500;

const claveDe = (tabla, fila) => TABLAS[tabla].clave.map(c => String(fila[c])).join(' ');

/* La base devuelve los `numeric` como número o como texto según el driver, y los `jsonb` ya
   parseados. Comparamos por valor, no por tipo, para no marcar como "actualizada" una fila que
   solo cambió de representación. */
const mismoValor = (a, b) => {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (typeof a === 'number' || typeof b === 'number') {
    const na = Number(a), nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na === nb;
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') return Boolean(a) === Boolean(b);
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => mismoValor(v, b[i]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every(k => k in b && mismoValor(a[k], b[k]));
  }
  return String(a) === String(b);
};

const igualEnLasColumnas = (tabla, nueva, vieja) =>
  TABLAS[tabla].columnas.every(c => mismoValor(nueva[c], vieja[c]));

const enLotes = (filas, n) => {
  const out = [];
  for (let i = 0; i < filas.length; i += n) out.push(filas.slice(i, i + n));
  return out;
};

/* Clasifica las filas del JSON contra las que ya están en la base. */
export function comparar(tabla, nuevas, existentes) {
  const porClave = new Map(existentes.map(f => [claveDe(tabla, f), f]));
  const escribir = [];
  let actualizadas = 0, iguales = 0;

  nuevas.forEach(fila => {
    const vieja = porClave.get(claveDe(tabla, fila));
    if (!vieja) { escribir.push(fila); return; }
    if (igualEnLasColumnas(tabla, fila, vieja)) { iguales++; return; }
    actualizadas++; escribir.push(fila);
  });

  return { escribir, nuevas: escribir.length - actualizadas, actualizadas, iguales,
           total: nuevas.length };
}

export async function cargar(repositorio, filas, opciones = {}) {
  const { dryRun = false, lote = LOTE, avisar = () => {} } = opciones;
  const informe = {};

  for (const tabla of ORDEN) {
    const existentes = await repositorio.leer(tabla);
    const { escribir, nuevas, actualizadas, iguales, total } =
      comparar(tabla, filas[tabla], existentes);

    if (!dryRun && escribir.length) {
      for (const parte of enLotes(escribir, lote)) {
        await repositorio.escribir(tabla, parte, TABLAS[tabla].clave);
      }
    }
    informe[tabla] = { nuevas, actualizadas, iguales, total };
    avisar(tabla, informe[tabla]);
  }
  return informe;
}

/* Conteos en la base contra conteos del JSON, por tabla. */
export async function verificar(repositorio, filas) {
  const detalle = {};
  let cuadra = true;

  for (const tabla of ORDEN) {
    const base = await repositorio.contar(tabla);
    const json = filas[tabla].length;
    detalle[tabla] = { json, base };
    if (json !== base) cuadra = false;
  }
  return { cuadra, detalle };
}
