// @ts-check
// RUT chileno: el dígito verificador (módulo 11), para poder avisar en el momento si el RUT está mal
// escrito. Acepta puntos, guion, espacios y la K en minúscula.

/**
 * ¿El dígito verificador calza con el cuerpo del RUT?
 * @param {unknown} v el RUT como lo escribió el equipo
 * @returns {boolean}
 */
export const rutValido = v => {
  const c = String(v || '').replace(/[^0-9kK]/g,'').toUpperCase();
  if (c.length < 8 || c.length > 9) return false;
  const cuerpo = c.slice(0,-1), dv = c.slice(-1);
  if (!/^\d+$/.test(cuerpo)) return false;
  let suma = 0, mult = 2;
  for (let i = cuerpo.length-1; i >= 0; i--) { suma += +cuerpo[i]*mult; mult = mult === 7 ? 2 : mult+1; }
  const r = 11 - (suma % 11);
  return dv === (r === 11 ? '0' : r === 10 ? 'K' : String(r));
};
