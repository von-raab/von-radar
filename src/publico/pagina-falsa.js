// Apoyo de los tests de las páginas públicas (lista.test.js y revision.test.js; no entra al build). Vitest corre sin
// DOM: las páginas arman su HTML con texto, así que alcanza con nodos que guardan lo que se les escribe, un
// querySelector que devuelve siempre el mismo nodo por selector y los oyentes de eventos de la página.

/** S105: el último nodo que recibió el foco (`foco.nodo`); los tests lo vuelven a null cuando quieren. */
export const foco = { nodo: /** @type {any} */ (null) };

/** Un nodo de mentira; `prepend` anota en `avisos` el texto de lo que se le pone adelante. */
export const nodo = () => {
  const hijos = new Map();
  return {
    innerHTML: '', textContent: '', hidden: false, dataset: {}, disabled: false, value: '', avisos: [],
    setAttribute() {}, removeAttribute() {}, scrollIntoView() {}, addEventListener() {}, closest: () => null,
    focus() { foco.nodo = this; },
    querySelectorAll: () => [],
    querySelector(sel) { if (!hijos.has(sel)) hijos.set(sel, nodo()); return hijos.get(sel); },
    prepend(n) { this.avisos.unshift(n.textContent); },
  };
};

/** El contenedor de la página: guarda sus oyentes y `disparar(tipo, target)` los llama con ese evento. */
export const crearPagina = () => {
  const el = nodo(); const oyentes = {};
  el.addEventListener = (tipo, fn) => { (oyentes[tipo] ||= []).push(fn); };
  el.disparar = async (tipo, target) => { for (const fn of oyentes[tipo] || []) await fn({ target, preventDefault() {} }); };
  return el;
};

/**
 * El módulo datos/cliente-publico.js de mentira: cada llamada a rpcPublica queda en `llamadas`, esperando hasta que
 * el test la contesta, o se contesta sola si `automaticas()` trae una respuesta para ese nombre.
 * @param {any[]} llamadas @param {() => Record<string, (args: any) => any>} automaticas
 */
export const moduloRpc = (llamadas, automaticas) => ({
  rpcPublica: (nombre, args) => new Promise((resolver, rechazar) => {
    llamadas.push({ nombre, args, resolver, rechazar });
    if (automaticas()[nombre]) void Promise.resolve().then(() => resolver(automaticas()[nombre](args)));
  }),
});
