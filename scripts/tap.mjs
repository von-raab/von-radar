// La salida tipo TAP de las pruebas de la CI contra el Supabase local (importador/prueba-ci.mjs,
// importador/prueba-ci-fotos.mjs y scripts/supabase-acceso-api.mjs): "ok N - …" o "not ok N - … (detalle)" por
// comprobación y, al cerrar, el plan "1..N" y el total. Con alguna falla, sale con 1.

/**
 * @param {{fallaron?: string, pasaron?: string}} [palabras] cómo se llaman en el cierre ("comprobaciones")
 */
export const crearTap = ({ fallaron = 'comprobaciones', pasaron = fallaron } = {}) => {
  let n = 0;
  let fallas = 0;
  /** @param {unknown} cond @param {string} desc @param {string} [detalle] */
  const ok = (cond, desc, detalle = '') => {
    n += 1;
    if (cond) console.log(`ok ${n} - ${desc}`);
    else { fallas += 1; console.log(`not ok ${n} - ${desc}${detalle ? `  (${detalle})` : ''}`); }
  };
  const terminar = () => {
    console.log(`1..${n}`);
    if (fallas) { console.error(`${fallas} de ${n} ${fallaron} fallaron.`); process.exit(1); return; }
    console.log(`Las ${n} ${pasaron} pasaron.`);
  };
  return { ok, terminar };
};
