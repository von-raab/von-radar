// La lista pública (/p/lista/<token>): lo que ve el cliente tiene que ser lo que queda en la base.
//
// Vitest corre sin DOM. lista.js arma su HTML con texto, así que alcanza con nodos que guardan lo que se les escribe,
// un querySelector que devuelve siempre el mismo nodo por selector y los oyentes de eventos de la página. La red es
// rpcPublica simulada: cada llamada queda esperando hasta que el test la contesta.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const llamadas = [];
let automaticas = {};
vi.mock('../datos/cliente-publico.js', () => ({
  rpcPublica: (nombre, args) => {
    if (automaticas[nombre]) return Promise.resolve().then(() => automaticas[nombre](args));
    return new Promise((resolver, rechazar) => { llamadas.push({ nombre, args, resolver, rechazar }); });
  },
}));
vi.mock('../estilos/publico-lista.css', () => ({}));

const { pintar } = await import('./lista.js');

const nodo = () => {
  const hijos = new Map();
  return {
    innerHTML: '', textContent: '', hidden: false, dataset: {}, disabled: false, value: '', avisos: [],
    setAttribute() {}, removeAttribute() {}, scrollIntoView() {}, focus() {}, closest: () => null,
    querySelectorAll: () => [],
    querySelector(sel) { if (!hijos.has(sel)) hijos.set(sel, nodo()); return hijos.get(sel); },
    prepend(n) { this.avisos.unshift(n.textContent); },
  };
};
const crearPagina = () => {
  const el = nodo(); const oyentes = {};
  el.addEventListener = (tipo, fn) => { (oyentes[tipo] ||= []).push(fn); };
  el.disparar = async (tipo, target) => { for (const fn of oyentes[tipo] || []) await fn({ target }); };
  return el;
};
const tarjetaDe = (el, id) => el.querySelector(`[data-creador="${id}"]`);
const estadoDe = (el, id) => tarjetaDe(el, id).querySelector('.pl-estado');

// Un botón dentro de la tarjeta de un creador (o del pie, sin creador)
const boton = (persona, dataset) => {
  const tarjeta = { dataset: { creador: persona } };
  const b = { dataset, disabled: false, closest: s => (s === 'button' ? b : s === '[data-creador]' && persona ? tarjeta : null) };
  return b;
};
// El comentario de un creador
const comentario = (persona, valor) => ({
  value: valor, parentElement: null,
  matches: s => s === 'textarea[data-comentario]',
  closest: s => (s === '[data-creador]' ? { dataset: { creador: persona } } : null),
});
const tocar = (el, persona, dataset) => el.disparar('click', boton(persona, dataset));
const esperar = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const pendientes = nombre => llamadas.filter(l => l.nombre === nombre);

const abrir = async creadores => {
  automaticas.lista_publica = () => ({ disponible: true, nombre: 'Propuesta', fecha: null, confirmada_en: null,
    creadores: creadores.map(c => ({ usuario: c.id, red: null, seguidores: null, er: null, tramo: null, audiencia: null,
      porque: null, decision: null, comentario: null, ...c })) });
  const el = crearPagina();
  await pintar(el, { token: 'x'.repeat(43) });
  return el;
};

beforeEach(() => {
  llamadas.length = 0;
  automaticas = { enlace_publico_estado: () => ({ tipo: 'lista', valido: true, vence: null, motivo: null }) };
  vi.stubGlobal('CSS', { escape: s => s });
  vi.stubGlobal('document', { title: '', createElement: () => ({ setAttribute() {}, textContent: '', className: '' }) });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('guardar: la base queda con lo que se ve', () => {
  test('Sí y enseguida No, con la primera respuesta todavía en viaje: el segundo guardado manda No', async () => {
    const el = await abrir([{ id: 'p1' }]);
    await tocar(el, 'p1', { decision: 'si' });
    await esperar();
    const [primera] = pendientes('responder_lista');
    expect(primera.args.p_decision).toBe('si');

    await tocar(el, 'p1', { decision: 'no' });
    primera.resolver({ persona_id: 'p1', decision: 'si', comentario: null, updated_at: 't1' });
    await esperar();

    const segunda = pendientes('responder_lista')[1];
    expect(segunda?.args.p_decision).toBe('no');
    segunda.resolver({ persona_id: 'p1', decision: 'no', comentario: null, updated_at: 't2' });
    await esperar();
    expect(tarjetaDe(el, 'p1').dataset.decision).toBe('no');
    expect(estadoDe(el, 'p1').dataset.estado).toBe('guardado');
  });

  test('comentario y "Sí" en el celular: el guardado del comentario (al salir del campo) no deja la base en "Duda"', async () => {
    const el = await abrir([{ id: 'p1', decision: 'duda' }]);
    const campo = comentario('p1', 'Me gusta su tono');
    await el.disparar('input', campo);
    await el.disparar('focusout', campo);      // tocar "Sí" saca el foco del comentario antes del clic
    await esperar();
    const [primera] = pendientes('responder_lista');
    expect(primera.args).toMatchObject({ p_decision: 'duda', p_comentario: 'Me gusta su tono' });

    await tocar(el, 'p1', { decision: 'si' });
    primera.resolver({ persona_id: 'p1', decision: 'duda', comentario: 'Me gusta su tono', updated_at: 't1' });
    await esperar();

    const segunda = pendientes('responder_lista')[1];
    expect(segunda?.args).toMatchObject({ p_decision: 'si', p_comentario: 'Me gusta su tono' });
    segunda.resolver({ persona_id: 'p1', decision: 'si', comentario: 'Me gusta su tono', updated_at: 't2' });
    await esperar();
    expect(tarjetaDe(el, 'p1').dataset.decision).toBe('si');
  });
});
