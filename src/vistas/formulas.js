// Las fórmulas editables del equipo (S46: salieron de vistas/mas.js). Crear campaña las usa al proyectar
// (formCalc), así que van con lo que se carga al entrar; Ajustes (mas.js, que se carga al abrirlo) las edita y
// las guarda. Las de la base están en CONF (estado.js).
import { nf, clp } from '../ui/formato.js';
import { FORMULAS, evaluar } from '../calculo/formulas.js';
import { CONF } from '../app/estado.js';

/* ================= FÓRMULAS EDITABLES ================= */
// Las fórmulas se guardan como texto y se evalúan con un intérprete propio (evaluar, en
// calculo/formulas.js) que no compila código: solo números, paréntesis, operadores, las variables
// declaradas y unas pocas funciones. Cualquier otra cosa se rechaza antes de calcular.
export const FORM_DEF = {
  impresiones: {lbl:'Impresiones esperadas de una cuenta',
    expr:FORMULAS.impresiones,
    vars:{seguidores:'los seguidores de esa cuenta', alcance:'el alcance por pieza de su red',
          piezas:'piezas comprometidas'},
    ej:{seguidores:50000, alcance:0.23, piezas:1}, fmt:nf, un:'impresiones'},
  emv: {lbl:'EMV bruto',
    expr:FORMULAS.emv,
    vars:{impresiones:'las impresiones calculadas arriba', emv_imp:'EMV por impresión (config)'},
    ej:{impresiones:11500, emv_imp:48.4867}, fmt:clp, un:'CLP'},
  emv_esperado: {lbl:'EMV esperado',
    expr:FORMULAS.emv_esperado,
    vars:{emv:'el EMV bruto', activacion:'tasa de activación (config)'},
    ej:{emv:557597, activacion:0.5185}, fmt:clp, un:'CLP'},
  costo_total: {lbl:'Costo total de la campaña',
    expr:FORMULAS.costo_total,
    vars:{costo_creador:'costo por creador (config)', costo_producto:'costo del producto (config)',
          creadores:'cuántos creadores se invitan'},
    ej:{costo_creador:80000, costo_producto:15000, creadores:10}, fmt:clp, un:'CLP'},
  roi: {lbl:'Retorno en EMV',
    expr:FORMULAS.roi,
    vars:{emv_esperado:'el EMV esperado', costo_total:'el costo total'},
    ej:{emv_esperado:2891832, costo_total:950000},
    fmt:v => v.toLocaleString('es-CL',{maximumFractionDigits:2})+'x', un:'veces'},
  cpm: {lbl:'Costo por mil impresiones',
    expr:FORMULAS.cpm,
    vars:{costo_total:'el costo total', impresiones:'las impresiones esperadas'},
    ej:{costo_total:950000, impresiones:115000}, fmt:clp, un:'CLP'},
};
// Las fórmulas son del equipo (config_equipo, S20): se guarda solo la que difiere de la original, y solo un admin.
export const FORM = {};
export const formDeLaBase = () => Object.keys(FORM_DEF).forEach(k => {
  const f = CONF.formulas[k];
  FORM[k] = typeof f === 'string' && f.trim() ? f : FORM_DEF[k].expr;
});
formDeLaBase();
export const formEval = (k, vals) => evaluar(FORM[k] ?? FORM_DEF[k].expr, vals);
// evalúa con tolerancia: si la fórmula está mal, usa la original y avisa en consola
export const formCalc = (k, vals) => {
  try { return formEval(k, vals); }
  catch { const g = FORM[k]; FORM[k] = FORM_DEF[k].expr;
    try { return formEval(k, vals); } finally { FORM[k] = g; } }
};
