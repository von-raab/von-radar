// Las ediciones de la plantilla de un creador (S19: una fila por campo en `ediciones`, con autor y fecha; la última de
// cada campo es la que vale y null es "volver a lo de la base"): lo puro. Desde el 2026-11-17 sirve también para
// deshacer una edición o "Borrar todo lo editado" sin pisar lo que otra persona editó después, y para la confirmación
// de ese borrado.

/**
 * Lo que cambió entre dos versiones de lo editado de una persona: una fila por campo, null = "volver a lo de la base".
 * Compara como texto (un número puede llegar como texto desde el editor).
 * @param {string} id
 * @param {Record<string, any>} [antes]
 * @param {Record<string, any>} [nuevo]
 * @returns {{persona_id: string, campo: string, valor: any}[]}
 */
export const filasEdicion = (id, antes = {}, nuevo = {}) => [...new Set([...Object.keys(antes), ...Object.keys(nuevo)])]
  .filter(k => String(antes[k] ?? '') !== String(nuevo[k] ?? ''))
  .map(campo => ({ persona_id: id, campo, valor: nuevo[campo] ?? null }));

/**
 * Los campos editados de una persona (los que "Borrar todo lo editado" devuelve a la base): los que tienen valor,
 * sin la fecha.
 * @param {Record<string, any> | null | undefined} e
 * @returns {string[]}
 */
export const correccionesDe = e => Object.keys(e || {}).filter(k => k !== 'fecha' && e?.[k] != null && e[k] !== '');

/**
 * Lo editado que vale ahora, desde el historial de la base: la última fila de cada campo (por id); null la borra.
 * @param {{id: number, campo: string, valor: any}[]} filas
 * @returns {Record<string, any>}
 */
export const vigentesDe = filas => {
  /** @type {Record<string, any>} */
  const v = {};
  [...filas].sort((a, b) => a.id - b.id).forEach(f => {
    if (f.valor === null || f.valor === undefined) delete v[f.campo];
    else v[f.campo] = f.valor;
  });
  return v;
};

/**
 * Los campos de una acción que ya no están como ella los dejó (otra persona, u otra edición, los cambió después).
 * Antes de deshacer: si hay alguno, no se deshace, para no pisar lo de otro.
 * @param {Record<string, any>} vigentes lo que vale ahora en la base
 * @param {Record<string, any>} esperado cómo los dejó la acción
 * @param {string[]} campos los que tocó la acción
 * @returns {string[]}
 */
export const cambiadosDesde = (vigentes, esperado, campos) =>
  campos.filter(k => String(vigentes[k] ?? '') !== String(esperado[k] ?? ''));

/** "a", "a y b", "a, b y c". @param {string[]} l */
const enumerar = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`;

/**
 * La confirmación de "Borrar todo lo editado": cuántas correcciones, sobre quién, cuáles y que se puede deshacer.
 * @param {string[]} etiquetas los nombres de los campos, como en el editor
 * @param {string} usuario sin el @
 * @returns {{pregunta: string, detalle: string, boton: string}}
 */
export const textoBorrarCorrecciones = (etiquetas, usuario) => {
  const n = etiquetas.length;
  return {
    pregunta: n === 1 ? `¿Borrar la corrección del equipo sobre @${usuario}?` : `¿Borrar las ${n} correcciones del equipo sobre @${usuario}?`,
    detalle: `${enumerar(etiquetas)} ${n === 1 ? 'vuelve' : 'vuelven'} a lo que trae la base. Puedes deshacerlo.`,
    boton: n === 1 ? 'Borrar 1 corrección' : `Borrar ${n} correcciones`,
  };
};
