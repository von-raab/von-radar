// El evaluador de fórmulas de antes de S13, tal cual estaba en main.js (formEval), solo como
// referencia para el test de equivalencia de src/calculo/formulas.test.js. No lo usa el Radar.
// Vive fuera de src/ a propósito: src/ no puede tener ningún new Function (criterio de S13, que
// prepara la CSP sin 'unsafe-eval' de S22).
const FUNCS = ['min','max','abs','sqrt','pow','log','round','floor','ceil'];

export const evaluarViejo = (expr, vals) => {
  if (!/^[\sA-Za-z_0-9+\-*/().,%]*$/.test(expr)) throw new Error('hay caracteres no permitidos');
  const ids = [...new Set(expr.match(/[A-Za-z_][A-Za-z_0-9]*/g) || [])];
  const ok = Object.keys(vals).concat(FUNCS);
  const malo = ids.find(i => !ok.includes(i));
  if (malo) throw new Error(`no conozco la variable "${malo}"`);
  const f = new Function(...Object.keys(vals),
    'const {min,max,abs,sqrt,pow,log,round,floor,ceil}=Math; return (' + expr + ');');
  const r = f(...Object.values(vals));
  if (typeof r !== 'number' || !isFinite(r)) throw new Error('el resultado no es un número');
  return r;
};
