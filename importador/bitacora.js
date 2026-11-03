// La bitácora del importador (S33): una fila en `importaciones` por corrida, para que el administrador vea en
// Eficiencia cuánto se cargó, cuándo y cuánto tardó. Solo conteos: ni filas ni datos de personas.
//
// La escribe únicamente el importador con la clave secreta (la RLS no deja escribir desde el navegador). Un
// --dry-run no la escribe: no deja rastro. Si la bitácora falla (por ejemplo, el proyecto no tiene aplicada la
// migración de S33), la carga igual se da por buena: se avisa con el código del error y nada más.

/** Deja solo números enteros en un objeto plano de conteos (lo demás no entra al detalle). */
const soloConteos = o => Object.fromEntries(Object.entries(o || {})
  .filter(([, v]) => Number.isInteger(v)));

/**
 * Registra una corrida. `inicio` es la fecha en que empezó; el fin es ahora.
 * @param {{insertar: (tabla: string, filas: any[]) => Promise<void>}} base
 * @param {{fuente: string, inicio: Date, filas: number, cuentas: number, ok: boolean, detalle?: Record<string, any>,
 *   log?: (texto: string) => void}} corrida
 * @returns {Promise<boolean>} si quedó registrada
 */
export const registrarCorrida = async (base, { fuente, inicio, filas, cuentas, ok, detalle = {}, log = () => {} }) => {
  const fila = {
    fuente,
    inicio: inicio.toISOString(),
    fin: new Date(Math.max(Date.now(), inicio.getTime())).toISOString(),
    filas: Math.max(0, Math.trunc(filas || 0)),
    cuentas: Math.max(0, Math.trunc(cuentas || 0)),
    ok: Boolean(ok),
    detalle,
  };
  try {
    await base.insertar('importaciones', [fila]);
    return true;
  } catch (error) {
    const codigo = String(error?.message || '').match(/código ([A-Za-z0-9]+)/)?.[1] ?? error?.name ?? 'Error';
    log(`importaciones: la corrida no quedó registrada (${codigo}). ¿Aplicaste la migración de S33?`);
    return false;
  }
};

/**
 * El detalle de una corrida del JSON: el plan por tabla (json, crea, actualiza, igual), los choques y los avisos.
 * @param {import('./cargar.js').Resultado} resultado
 */
export const detalleDeCarga = resultado => ({
  plan: Object.fromEntries(Object.entries(resultado.plan).map(([t, f]) => [t, soloConteos({
    json: f.json, crea: f.crea, actualiza: f.actualiza, igual: f.igual })])),
  escritas: Object.values(resultado.plan).reduce((a, f) => a + f.crea + f.actualiza, 0),
  choques: resultado.choques,
  avisos: soloConteos(resultado.avisos),
  verificacion: resultado.verificacion
    ? Object.fromEntries(Object.entries(resultado.verificacion).map(([t, v]) => [t, v.ok]))
    : null,
});
