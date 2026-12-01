// Una base en memoria con la misma interfaz que base.js, para probar la carga sin red (Vitest).
//
// Imita lo que importa de PostgREST: el upsert solo toca las columnas que trae el lote (las demás, que son del
// equipo, sobreviven; una columna que traen otras filas del lote y esta no, queda en null), las filas nuevas reciben los valores por defecto de las columnas que el importador no
// escribe, `id` es una identidad donde la tabla la tiene, y `version` sube solo si la fila cambió de verdad.
// Lo que NO imita (triggers, RLS, tipos de Postgres) lo prueba el job `importador` de la CI contra un Supabase real.
// La bitácora de S33 (`importaciones`) queda aparte, en `corridas`: no es una tabla de datos, así que no cuenta
// como escritura ni cambia la foto de `tablas` (una segunda corrida sin cambios sigue "sin escribir nada").
const IDENTIDAD = new Set(['cuentas', 'piezas', 'despachos', 'propuestas', 'ediciones']);
const CON_VERSION = new Set(['personas', 'campanas']);
const POR_DEFECTO = {
  personas: () => ({ personalidad: [], foto: null, version: 1 }),
  cuentas: () => ({ audiencia_manual: {} }),
  campanas: () => ({ version: 1 }),
  piezas: () => ({ campana_id: null }),
  despachos: () => ({ fecha: null }),
};
const TABLAS = ['personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas', 'despachos',
  'config_equipo', 'ediciones', 'propuestas'];

const copiar = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/**
 * @param {{perder?: (tabla: string, fila: any) => boolean, rpc?: (nombre: string, args: any) => any, desde?: any}} [opciones]
 *   `perder`: escrituras que la base "se traga" en silencio (para probar que la verificación las detecta).
 *   `rpc` (S94): lo que devuelve (o lanza) una función de la base; sin eso, un cruce que no encontró nada.
 *   `desde` (S116, COD-2): la `foto()` de otra base; esta parte con una copia de todo lo suyo (filas, ids que siguen,
 *   escrituras, corridas y llamadas). Así los tests importan el fixture una vez y lo clonan.
 */
export const crearBaseMemoria = ({ perder = () => false, rpc = () => ({ fecha: null, campanas: {} }), desde } = {}) => {
  const f = desde ? structuredClone(desde) : null;
  const tablas = f?.tablas ?? Object.fromEntries(TABLAS.map(t => [t, []]));
  // La migración deja la fila única de config_equipo.
  if (!f) tablas.config_equipo.push({ id: true, cfg: {}, formulas: {}, noticias: [], equipo: [], bench: {}, version: 1 });
  const siguiente = f?.siguiente ?? Object.fromEntries([...IDENTIDAD].map(t => [t, 1]));
  const escrituras = f?.escrituras ?? { upsert: 0, insertar: 0, actualizar: 0, filas: 0 };
  /** @type {any[]} las filas de `importaciones` (S33), una por corrida */
  const corridas = f?.corridas ?? [];
  /** @type {{nombre: string, args: any}[]} las funciones de la base que se llamaron (S94) */
  const llamadas = f?.llamadas ?? [];

  const cambia = (antes, despues) => JSON.stringify(antes) !== JSON.stringify(despues);
  const aplicar = (tabla, existente, valores) => {
    const antes = copiar(existente);
    Object.assign(existente, copiar(valores));
    if (CON_VERSION.has(tabla) && cambia(antes, existente)) existente.version = (antes.version ?? 1) + 1;
  };
  const nueva = (tabla, fila) => {
    const f = { ...(POR_DEFECTO[tabla]?.() ?? {}), ...copiar(fila) };
    if (IDENTIDAD.has(tabla) && f.id === undefined) f.id = siguiente[tabla]++;
    return f;
  };

  return {
    tablas,
    escrituras,
    corridas,
    llamadas,

    /** Una copia de todo su estado, para armar otra base igual con `crearBaseMemoria({desde})`. */
    foto: () => structuredClone({ tablas, siguiente, escrituras, corridas, llamadas }),

    async rpc(nombre, args = {}) {
      llamadas.push({ nombre, args: copiar(args) });
      return copiar(await rpc(nombre, args));
    },

    async leer(tabla, columnas, orden) {
      const clave = f => orden.map(o => String(f[o]).padStart(12, '0')).join('\u001f');
      return [...tablas[tabla]].sort((a, b) => (clave(a) < clave(b) ? -1 : clave(a) > clave(b) ? 1 : 0))
        .map(f => Object.fromEntries(columnas.map(c => [c, copiar(f[c] ?? null)])));
    },

    async upsert(tabla, filas, conflicto) {
      escrituras.upsert += 1;
      const cols = conflicto.split(',');
      // Como supabase-js (defaultToNull) y PostgREST: el lote escribe la unión de las columnas de sus filas, y una
      // fila que no trae alguna de ellas la deja en null. Por eso un lote no puede mezclar filas de columnas distintas.
      const todas = [...new Set(filas.flatMap(f => Object.keys(f)))];
      for (const sola of filas) {
        const fila = Object.fromEntries(todas.map(c => [c, sola[c] === undefined ? null : sola[c]]));
        if (perder(tabla, fila)) continue;
        escrituras.filas += 1;
        const existente = tablas[tabla].find(e => cols.every(c => String(e[c]) === String(fila[c])));
        if (existente) aplicar(tabla, existente, fila);
        else tablas[tabla].push(nueva(tabla, fila));
      }
    },

    async insertar(tabla, filas) {
      if (tabla === 'importaciones') {
        for (const fila of filas) corridas.push({ id: corridas.length + 1, ...copiar(fila) });
        return;
      }
      escrituras.insertar += 1;
      for (const fila of filas) {
        if (perder(tabla, fila)) continue;
        escrituras.filas += 1;
        tablas[tabla].push(nueva(tabla, fila));
      }
    },

    async actualizarPorId(tabla, id, valores) {
      escrituras.actualizar += 1;
      escrituras.filas += 1;
      const existente = tablas[tabla].find(e => e.id === id);
      if (existente) aplicar(tabla, existente, valores);
    },
  };
};
