// El supabase-js de mentira de los tests de datos/ (no es un test: lo importan ellos; la app nunca). Cada consulta anota
// sus métodos y devuelve la misma consulta; al esperarla, contesta la siguiente respuesta de la cola `red.respuestas`
// (sin respuesta: `{data: [], error: null}`). La RPC anota también sus parámetros (`args`) y los canales de Realtime
// quedan en `red.canales` (los que se sueltan, en `red.quitados`). En cada test:
//   vi.mock('./cliente.js', () => import('./consulta-falsa.js').then(m => m.clienteFalso));
//   import { red, reiniciar, paso } from './consulta-falsa.js';

/** @type {{respuestas: any[], llamadas: any[], canales: any[], quitados: any[], consulta: (destino: string) => any}} */
export const red = {
  respuestas: [], llamadas: [], canales: [], quitados: [],
  consulta: destino => {
    const q = { destino, pasos: /** @type {any[]} */ ([]) };
    red.llamadas.push(q);
    const proxy = new Proxy(q, {
      get: (t, k) => (k === 'then'
        ? (ok, mal) => Promise.resolve(red.respuestas.shift() ?? { data: [], error: null }).then(ok, mal)
        : (...a) => { t.pasos.push([k, a]); return proxy; }),
    });
    return proxy;
  },
};

/** Un canal de Realtime que anota sus `on` y si se suscribió. @param {string} nombre */
const canal = nombre => {
  const c = { nombre, on: /** @type {any[]} */ ([]), suscrito: false, api: /** @type {any} */ ({}) };
  c.api = {
    on: (tipo, filtro, fn) => { c.on.push({ tipo, filtro, fn }); return c.api; },
    subscribe: () => { c.suscrito = true; return c.api; },
  };
  red.canales.push(c);
  return c.api;
};

/** El módulo ./cliente.js de mentira. */
export const clienteFalso = {
  supabase: {
    from: t => red.consulta(t),
    rpc: (n, args) => { const q = red.consulta('rpc:' + n); red.llamadas[red.llamadas.length - 1].args = args; return q; },
    channel: canal,
    removeChannel: c => { red.quitados.push(c); return Promise.resolve(); },
  },
};

/** Vacía la cola, lo anotado y los canales. */
export const reiniciar = () => { red.respuestas = []; red.llamadas = []; red.canales = []; red.quitados = []; };

/** Los argumentos de cada vez que la consulta llamó al método `k`. @param {{pasos: any[]}} q @param {string} k */
export const pasos = (q, k) => q.pasos.filter(([n]) => n === k).map(([, a]) => a);
/** Los argumentos de la primera vez. @param {{pasos: any[]}} q @param {string} k */
export const paso = (q, k) => pasos(q, k)[0];
