// La lista pública (/p/lista/<token>): lo que ve el cliente tiene que ser lo que queda en la base.
//
// Vitest corre sin DOM. lista.js arma su HTML con texto, así que alcanza con nodos que guardan lo que se les escribe,
// un querySelector que devuelve siempre el mismo nodo por selector y los oyentes de eventos de la página. La red es
// rpcPublica simulada: cada llamada queda anotada y esperando hasta que el test la contesta (o se contesta sola si
// el test le dio una respuesta en `automaticas`).
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const llamadas = [];
let automaticas = {};
vi.mock('../datos/cliente-publico.js', () => ({
  rpcPublica: (nombre, args) => new Promise((resolver, rechazar) => {
    llamadas.push({ nombre, args, resolver, rechazar });
    if (automaticas[nombre]) void Promise.resolve().then(() => resolver(automaticas[nombre](args)));
  }),
}));
vi.mock('../estilos/publico-lista.css', () => ({}));

const { pintar, SIN_GUARDAR, FUERA_DE_LA_SELECCION } = await import('./lista.js');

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

describe('la tarjeta', () => {
  test('una persona fundida muestra todas sus redes y las cifras sumadas que trae lista_publica', async () => {
    const el = await abrir([{ id: 'p1', usuario: 'ana', red: 'TIK_TOK', redes: ['TIK_TOK', 'INSTA'], seguidores: 1050000,
      tramo: 'Celebrity' }]);
    expect(el.innerHTML).toContain('TikTok, Instagram · <span class="pl-tramo">Celebrity</span>');
    expect(el.innerHTML).toContain('<dd>1,1 M</dd>');
  });
  test('una respuesta sin `redes` muestra la red principal', async () => {
    const el = await abrir([{ id: 'p1', usuario: 'bea', red: 'INSTA' }]);
    expect(el.innerHTML).toContain('<p class="pl-red">Instagram</p>');
  });
});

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

describe('errores al guardar', () => {
  test('sin red, el pie deja de ofrecer confirmar y dice que hay respuestas sin guardar', async () => {
    const el = await abrir([{ id: 'p1' }]);
    await tocar(el, 'p1', { decision: 'si' });
    await esperar();
    pendientes('responder_lista')[0].rechazar(Object.assign(new Error('la base no respondió'), { codigo: null }));
    automaticas.lista_publica = () => ({ disponible: true, confirmada_en: null, creadores: [] });
    await esperar();
    expect(estadoDe(el, 'p1').dataset.estado).toBe('error');
    const pie = el.querySelector('#plPie').innerHTML;
    expect(pie).toContain(SIN_GUARDAR);
    expect(pie).toMatch(/data-pl="confirmar" disabled/);
  });

  test('un creador que el equipo sacó de la propuesta no deja la lista sin poder confirmarse', async () => {
    const el = await abrir([{ id: 'p1', decision: 'si' }, { id: 'p2' }]);
    await tocar(el, 'p2', { decision: 'no' });
    await esperar();
    pendientes('responder_lista')[0].rechazar(Object.assign(new Error('la base no respondió'), { codigo: 'persona_ajena' }));
    await esperar();

    expect(estadoDe(el, 'p2').innerHTML).toBe(FUERA_DE_LA_SELECCION);
    expect(tarjetaDe(el, 'p2').dataset.fuera).toBe('1');
    expect(el.querySelector('#plPie').innerHTML).not.toMatch(/data-pl="confirmar" disabled/);
    expect(el.querySelector('#plResumen').dataset.resumen).toBe('1 sí · 0 no · 0 duda');

    automaticas.confirmar_lista = () => ({ confirmada_en: '2026-11-16T15:00:00Z' });
    await tocar(el, null, { pl: 'confirmar' });
    await tocar(el, null, { pl: 'confirmar-si' });
    await esperar();
    expect(pendientes('confirmar_lista')).toHaveLength(1);
  });
});
