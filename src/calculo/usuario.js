// @ts-check
// Usuario o correo → el correo con que existe la cuenta en Supabase Auth (el login: datos/sesion.js).
// Las cuentas del Radar son <usuario>@vonraab.com: en la entrada basta escribir el usuario ("admin", "maria.perez"),
// y si alguien escribe el correo completo, se usa tal cual. Puro: sin DOM ni red.
// La regla vive en supabase/functions/admin-usuarios/reglas.js, la misma que usan Ajustes (calculo/usuarios.js) y la
// Edge Function: acá solo se reexporta (src/calculo/una-sola-fuente.test.js lo revisa).
export { DOMINIO, emailDeUsuario } from '../../supabase/functions/admin-usuarios/reglas.js';
