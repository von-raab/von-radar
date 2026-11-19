// @ts-check
// Fórmulas editables: las de por defecto y el evaluador. S99: el código vive en
// supabase/functions/_compartido/formulas.js (lo usa también la función `captura` para el EMV de una pieza); acá se
// reexporta, como src/calculo/usuarios.js con las reglas de admin-usuarios.
export { FORMULAS, evaluar } from '../../supabase/functions/_compartido/formulas.js';
