// Usuario o correo → el correo con que existe la cuenta en Supabase Auth.
// Las cuentas del Radar son <usuario>@vonraab.com: en la entrada basta escribir el usuario ("admin", "maria.perez"),
// y si alguien escribe el correo completo, se usa tal cual. Puro: sin DOM ni red.

/** Dominio de las cuentas del equipo (el mismo que exige la tabla `miembros`). */
export const DOMINIO = 'vonraab.com';

/**
 * @param {string} texto lo que escribió la persona en el campo "Usuario o correo"
 * @returns {string} el correo, en minúsculas y sin espacios; '' si no escribió nada
 */
export const emailDeUsuario = (texto) => {
  const t = String(texto ?? '').trim().toLowerCase();
  if (!t) return '';
  if (t.includes('@')) return t;
  return `${t}@${DOMINIO}`;
};
