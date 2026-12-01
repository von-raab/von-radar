// El plan de una tabla: qué filas del JSON hay que crear, cuáles actualizar y cuáles ya están iguales.
// Función pura: compara lo que quiere el JSON contra lo que ya hay en la base, sin tocar ninguna de las dos.

const ordenar = v => (Array.isArray(v) ? v.map(ordenar)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])]))
    : v);
/** jsonb no conserva el orden de las claves: se compara con las claves ordenadas. */
const canonico = v => JSON.stringify(ordenar(v ?? null));

const igualColumna = (spec, columna, a, b) => {
  const x = a ?? null;
  const y = b ?? null;
  if (spec.jsonb?.includes(columna)) return canonico(x) === canonico(y);
  if (spec.numericas?.includes(columna)) return x === null || y === null ? x === y : Number(x) === Number(y);
  return x === y;
};

const esObjeto = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/**
 * (S61) El `extra` con que se actualiza una fila que ya está: el de la base con lo del JSON encima, y las llaves
 * del equipo (`spec.extraDelEquipo`) como están en la base. Sin llaves del equipo en la tabla, el del JSON tal cual.
 * @param {{extraDelEquipo?: string[]}} spec @param {any} delJson @param {any} enBase
 */
export const mezclarExtra = (spec, delJson, enBase) => {
  if (!spec.extraDelEquipo || !esObjeto(enBase)) return delJson;
  const mezcla = { ...enBase, ...(esObjeto(delJson) ? delJson : {}) };
  for (const k of spec.extraDelEquipo) {
    if (Object.prototype.hasOwnProperty.call(enBase, k)) mezcla[k] = enBase[k];
  }
  return mezcla;
};

/**
 * (S112) Las columnas que el equipo corrigió en esta fila (`spec.corregidas`), con el valor que tienen en la base.
 * Solo las de `spec.columnasCorregibles`.
 * @param {{corregidas?: (e: any) => unknown, columnasCorregibles?: string[]}} spec @param {any} existente
 */
const corregidasDe = (spec, existente) => {
  const lista = spec.corregidas?.(existente);
  if (!Array.isArray(lista)) return {};
  return Object.fromEntries(lista.filter(c => spec.columnasCorregibles?.includes(c)).map(c => [c, existente[c] ?? null]));
};

/**
 * @param {import('./tablas.js').TABLAS[string]} spec
 * @param {any[]} deseadas filas que salen del JSON
 * @param {any[]} existentes filas de la base (con al menos las columnas de `spec`)
 * @returns {{crear: any[], actualizar: {fila: any, existente: any}[], igual: number, choques: number}}
 */
export const planear = (spec, deseadas, existentes) => {
  const suyas = new Map();
  for (const e of existentes) if (!spec.suya || spec.suya(e)) suyas.set(spec.clave(e), e);

  const plan = { crear: [], actualizar: [], igual: 0, choques: 0 };
  const vistas = new Set();
  for (let fila of deseadas) {
    const clave = spec.clave(fila);
    // El mapeo ya garantiza claves únicas; si llegara una repetida, un upsert en lote fallaría a medias.
    if (vistas.has(clave)) throw new Error('planear: clave repetida en las filas del JSON');
    vistas.add(clave);

    const existente = suyas.get(clave);
    if (existente && spec.extraDelEquipo) fila = { ...fila, extra: mezclarExtra(spec, fila.extra, existente.extra) };
    if (existente && spec.corregidas) fila = { ...fila, ...corregidasDe(spec, existente) };
    if (!existente) plan.crear.push(fila);
    else if (spec.choque?.(fila, existente)) plan.choques += 1;
    // BUG-3: una columna de `siLasTrae` que la fila no trae no se compara (y no se escribe: queda la de la base).
    else if (spec.columnas.every(c => (spec.siLasTrae?.includes(c) && !(c in fila))
      || igualColumna(spec, c, fila[c], existente[c]))) plan.igual += 1;
    else plan.actualizar.push({ fila, existente });
  }
  return plan;
};
