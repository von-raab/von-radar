// @ts-check
// S99: vive en supabase/functions/_compartido/ para que la función `captura` (Deno) evalúe la fórmula del EMV igual
// que el Radar; src/calculo/formulas.js lo reexporta. JavaScript sin dependencias, sin DOM ni red.
// Fórmulas editables: las de por defecto y el evaluador. Las fórmulas se guardan como texto y se
// leen con un intérprete propio y chico, que no compila código (ni eval ni el constructor
// Function, así la CSP de S22 no necesita 'unsafe-eval'). Entiende números (también 1e5), las
// variables que se le pasan, + - * / (y % y **, que el evaluador anterior también aceptaba),
// paréntesis y las funciones min max abs sqrt pow log round floor ceil. Cualquier otra cosa se
// rechaza con un aviso en español, y quien llama decide qué hacer (formCalc vuelve a la original).
// Con lo que el anterior aceptaba da exactamente el mismo número; ver formulas.test.js.

/** Las fórmulas por defecto, por nombre. */
export const FORMULAS = {
  impresiones: 'seguidores * alcance * piezas',
  emv: 'impresiones * emv_imp',
  emv_esperado: 'emv * activacion',
  costo_total: '(costo_creador + costo_producto) * creadores',
  roi: 'emv_esperado / costo_total',
  cpm: 'costo_total / impresiones * 1000',
};

/** Las funciones que se pueden usar, que son las de Math. @type {Map<string, (...n: number[]) => number>} */
const FUNCS = new Map([['min', Math.min], ['max', Math.max], ['abs', Math.abs], ['sqrt', Math.sqrt],
  ['pow', Math.pow], ['log', Math.log], ['round', Math.round], ['floor', Math.floor], ['ceil', Math.ceil]]);

/**
 * @typedef {{t: 'num', v: number} | {t: 'id', v: string} | {t: 'op', v: string}
 *   | {t: 'mal', v: string}} Pieza
 */
// Una pieza por vuelta: espacios, un número (con exponente), un nombre, un operador o, si no es
// nada de eso, un carácter suelto que el parser va a rechazar. ++ y -- se leen juntos, como en
// JavaScript, para que "a--b" se rechace igual que antes y no se lea como a - (-b).
const PIEZA = /\s+|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z_0-9]*)|(\*\*|\+\+|--|[-+*/%(),])|(.)/gy;

/**
 * @param {string} expr
 * @returns {Pieza[]}
 */
const piezas = expr => {
  /** @type {Pieza[]} */
  const out = [];
  PIEZA.lastIndex = 0;
  let m;
  while (PIEZA.lastIndex < expr.length && (m = PIEZA.exec(expr))) {
    // un número con ceros adelante (010) era un octal en el evaluador anterior: no se adivina
    if (m[1]) out.push(/^0\d/.test(m[1]) ? {t: 'mal', v: m[1]} : {t: 'num', v: Number(m[1])});
    else if (m[2]) out.push({t: 'id', v: m[2]});
    else if (m[3]) out.push({t: 'op', v: m[3]});
    else if (m[4]) out.push({t: 'mal', v: m[4]});
  }
  return out;
};

/**
 * Evalúa una fórmula con esos valores. Lanza un Error con un aviso para la pantalla si la
 * fórmula tiene caracteres o variables que no corresponden, está mal escrita o no da un número.
 * @param {string} expr
 * @param {Record<string, number>} vals
 * @returns {number}
 */
export const evaluar = (expr, vals) => {
  if (!/^[\sA-Za-z_0-9+\-*/().,%]*$/.test(expr)) throw new Error('hay caracteres no permitidos');
  const ps = piezas(expr);
  const esVar = (/** @type {string} */ n) => Object.prototype.hasOwnProperty.call(vals, n);
  const malo = ps.find(p => p.t === 'id' && !esVar(p.v) && !FUNCS.has(p.v));
  if (malo) throw new Error(`no conozco la variable "${malo.v}"`);

  let i = 0;
  const es = (/** @type {string} */ op) => ps[i]?.t === 'op' && ps[i].v === op;
  /** @returns {never} */
  const falla = () => {
    const p = ps[i];
    throw new Error(p ? `no esperaba "${p.v}"` : 'la fórmula quedó incompleta');
  };
  // Mismas reglas que JavaScript: + y − por debajo de * / %, y estos por debajo de **, que
  // asocia a la derecha y no acepta un signo pegado a la base: después de un número con signo
  // nadie toma el **, así que -2 ** 2 queda sin entender, como en JavaScript.
  /** @returns {number} */
  const suma = () => {
    let v = producto();
    while (es('+') || es('-')) {
      const op = ps[i++].v, w = producto();
      v = op === '+' ? v + w : v - w;
    }
    return v;
  };
  /** @returns {number} */
  const producto = () => {
    let v = potencia();
    while (es('*') || es('/') || es('%')) {
      const op = ps[i++].v, w = potencia();
      v = op === '*' ? v * w : op === '/' ? v / w : v % w;
    }
    return v;
  };
  /** @returns {number} */
  const potencia = () => {
    if (es('+') || es('-')) return signo();
    const base = primario();
    if (!es('**')) return base;
    i++;
    return base ** potencia();
  };
  /** @returns {number} */
  const signo = () => {
    if (!es('+') && !es('-')) return primario();
    const op = ps[i++].v, w = signo();
    return op === '-' ? -w : +w;
  };
  /** @returns {number} */
  const primario = () => {
    const p = ps[i];
    if (!p) return falla();
    if (p.t === 'num') { i++; return p.v; }
    if (p.t === 'id') {
      i++;
      if (es('(')) {
        const f = FUNCS.get(p.v);
        if (!f) throw new Error(`"${p.v}" no es una función`);
        i++;
        /** @type {number[]} */
        const args = [];
        while (!es(')')) {
          args.push(suma());
          if (es(',')) i++;
          else if (!es(')')) falla();
        }
        i++;
        return f(...args);
      }
      if (!esVar(p.v)) throw new Error(`falta "(" después de "${p.v}"`);
      return vals[p.v];
    }
    if (p.t === 'op' && p.v === '(') {
      i++;
      const v = suma();
      if (!es(')')) falla();
      i++;
      return v;
    }
    return falla();
  };

  const r = suma();
  if (i < ps.length) falla();
  if (typeof r !== 'number' || !isFinite(r)) throw new Error('el resultado no es un número');
  return r;
};
