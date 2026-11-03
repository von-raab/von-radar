// Los usuarios corregidos a mano (S35, revisión de B): cuando un admin corrige el usuario de una cuenta desde el
// editor, el trigger de la base (`private.normalizar_cuenta`) guarda el handle anterior, normalizado, en
// `cuentas.extra.alias`. Las exportaciones siguen trayendo el handle viejo, y la clave del upsert es
// (red, usuario_norm): sin esto la carga siguiente crearía una cuenta duplicada y la persona sumaría sus
// seguidores dos veces.
//
// Antes de planear, cada fila del JSON que no está en la base por su clave pero sí como alias de una cuenta de la
// MISMA red pasa a ser esa cuenta: se le ponen el usuario, el usuario normalizado y el link que corrigió el admin
// (el importador no los vuelve a pisar). A toda fila que calza con una cuenta que tiene alias se le copia la
// lista, para que el upsert no la borre y la comparación del plan no vea un cambio que no hay.
// Función pura: no toca ni las filas del JSON ni las de la base.

const llave = (red, norm) => `${red}\u001f${norm}`;
const aliasDe = cuenta => (Array.isArray(cuenta?.extra?.alias) ? cuenta.extra.alias.filter(a => typeof a === 'string') : []);

/**
 * @param {any[]} deseadas filas de `cuentas` que salen del JSON
 * @param {any[]} existentes filas de `cuentas` leídas de la base (con `extra`)
 * @returns {any[]} las filas del JSON, con el alias resuelto
 */
export const reconocerAlias = (deseadas, existentes) => {
  const porClave = new Map(existentes.map(e => [llave(e.red, e.usuario_norm), e]));
  const porAlias = new Map();
  for (const e of existentes) for (const a of aliasDe(e)) {
    const k = llave(e.red, a);
    if (!porClave.has(k)) porAlias.set(k, e);   // si el handle viejo volvió a ser una cuenta, manda la cuenta
  }
  // Una cuenta corregida que el JSON ya trae con su handle nuevo no se toma por alias (quedaría repetida).
  const usadas = new Set(deseadas.map(f => llave(f.red, f.usuario_norm)));

  return deseadas.map(fila => {
    let existente = porClave.get(llave(fila.red, fila.usuario_norm));
    let salida = fila;
    if (!existente) {
      const e = porAlias.get(llave(fila.red, fila.usuario_norm));
      const k = e && llave(e.red, e.usuario_norm);
      if (e && !usadas.has(k)) {
        usadas.add(k);
        existente = e;
        salida = { ...fila, usuario: e.usuario, usuario_norm: e.usuario_norm, link: e.link ?? null };
      }
    }
    const alias = aliasDe(existente);
    return alias.length ? { ...salida, extra: { ...(salida.extra || {}), alias } } : salida;
  });
};
