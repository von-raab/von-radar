// La revisión del cliente (/p/revision/<token>, S97): lo que se ve tiene que ser lo que queda en la base, y nada del
// equipo (nombres, comentarios internos) llega a la página.
//
// Vitest corre sin DOM, como en lista.test.js: nodos que guardan lo que se les escribe, un querySelector que devuelve
// siempre el mismo nodo por selector y los oyentes de la página. La red es rpcPublica simulada: cada llamada queda
// anotada y esperando hasta que el test la contesta (o se contesta sola con `automaticas`).
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const llamadas = [];
let automaticas = {};
vi.mock('../datos/cliente-publico.js', () => ({
  rpcPublica: (nombre, args) => new Promise((resolver, rechazar) => {
    llamadas.push({ nombre, args, resolver, rechazar });
    if (automaticas[nombre]) void Promise.resolve().then(() => resolver(automaticas[nombre](args)));
  }),
}));
vi.mock('../estilos/publico-revision.css', () => ({}));

const { pintar } = await import('./revision.js');

const nodo = () => {
  const hijos = new Map();
  return {
    innerHTML: '', textContent: '', hidden: false, dataset: {}, disabled: false, value: '',
    setAttribute() {}, removeAttribute() {}, scrollIntoView() {}, focus() {}, addEventListener() {}, closest: () => null,
    querySelectorAll: () => [],
    querySelector(sel) { if (!hijos.has(sel)) hijos.set(sel, nodo()); return hijos.get(sel); },
  };
};
const crearPagina = () => {
  const el = nodo(); const oyentes = {};
  el.addEventListener = (tipo, fn) => { (oyentes[tipo] ||= []).push(fn); };
  el.disparar = async (tipo, target) => { for (const fn of oyentes[tipo] || []) await fn({ target, preventDefault() {} }); };
  return el;
};
const tarjetaDe = (el, id) => el.querySelector(`[data-pieza="${id}"]`);
const boton = (pieza, dataset) => {
  const t = { dataset: { pieza: String(pieza) } };
  const b = { dataset, disabled: false, closest: s => (s === 'button' ? b : s === '[data-pieza]' ? t : null) };
  return b;
};
const tocar = (el, pieza, accion) => el.disparar('click', boton(pieza, { rv: accion }));
const escribir = (el, pieza, valor) => el.disparar('input', {
  value: valor, matches: s => s === 'textarea[data-rv-texto]',
  closest: s => (s === '[data-pieza]' ? { dataset: { pieza: String(pieza) } } : null),
});
const enviar = (el, pieza) => el.disparar('submit', {
  matches: s => s === 'form[data-rv-form]',
  closest: s => (s === '[data-pieza]' ? { dataset: { pieza: String(pieza) } } : null),
});
const esperar = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const pendientes = nombre => llamadas.filter(l => l.nombre === nombre);

const pieza = (id, estado = 'por_revisar', extra = {}) => ({
  id, estado, formato: 'Reel', fecha: '2027-05-10', borrador_link: `https://example.com/borrador/${id}`,
  creador: { usuario: `sintetica_${id}`, red: 'INSTA' }, comentarios: [], ...extra,
});
const revision = piezas => ({ disponible: true, campana: { nombre: 'Campaña Sintética', cliente: 'Marca de Prueba' }, piezas });
const abrir = async piezas => {
  automaticas.revision_publica = () => revision(piezas);
  const el = crearPagina();
  await pintar(el, { token: 'x'.repeat(43) });
  return el;
};

beforeEach(() => {
  llamadas.length = 0;
  automaticas = { enlace_publico_estado: () => ({ tipo: 'revision', valido: true, vence: null, motivo: null }) };
  vi.stubGlobal('CSS', { escape: s => s });
  vi.stubGlobal('document', { title: '' });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('lo que ve el cliente', () => {
  test('la campaña, el resumen de arriba y primero lo que falta revisar', async () => {
    const el = await abrir([pieza(1, 'aprobada'), pieza(2), pieza(3), pieza(4, 'cambios')]);
    expect(el.innerHTML).toContain('Campaña Sintética');
    expect(el.innerHTML).toContain('Marca de Prueba');
    expect(el.querySelector('#rvResumen').textContent).toBe('2 por revisar · 1 con cambios pedidos · 1 aprobada');
    const orden = [...el.innerHTML.matchAll(/data-pieza="(\d+)"/g)].map(m => m[1]);
    expect(orden).toEqual(['2', '3', '4', '1']);
  });

  test('"Ver el borrador" abre en otra pestaña, sin opener ni referrer; un link que no es http/https no se abre', async () => {
    const el = await abrir([pieza(1), pieza(2, 'por_revisar', { borrador_link: 'javascript:alert(1)' })]);
    const t1 = tarjetaDe(el, 1).innerHTML;
    expect(t1).toMatch(/<a class="rv-borrador" href="https:\/\/example\.com\/borrador\/1" target="_blank" rel="noopener noreferrer"/);
    expect(t1).toContain('Ver el borrador');
    const t2 = tarjetaDe(el, 2).innerHTML;
    expect(t2).not.toContain('javascript:');
    expect(t2).not.toContain('<a class="rv-borrador"');
  });

  test('los comentarios dicen "Von Raab" o "Tú", nunca un nombre del equipo', async () => {
    const el = await abrir([pieza(1, 'por_revisar', { comentarios: [
      { texto: 'Te dejamos el borrador nuevo', origen: 'equipo', creado: '2027-05-01T12:00:00Z' },
      { texto: 'Cambien la música', origen: 'cliente', creado: '2027-04-30T12:00:00Z' },
    ] })]);
    const t = tarjetaDe(el, 1).innerHTML;
    expect(t).toContain('Von Raab');
    expect(t).toContain('Tú');
    expect(t).toContain('Te dejamos el borrador nuevo');
  });

  test('un texto con HTML se escribe como texto', async () => {
    const el = await abrir([pieza(1, 'por_revisar', { comentarios: [{ texto: '<img src=x onerror=alert(1)>', origen: 'equipo', creado: 't' }] })]);
    expect(tarjetaDe(el, 1).innerHTML).not.toContain('<img');
  });

  test('sin piezas: lo dice y cómo sigue', async () => {
    const el = await abrir([]);
    expect(el.innerHTML).toMatch(/Todavía no hay piezas para revisar/);
  });

  test('campaña archivada: "no está disponible"', async () => {
    automaticas.revision_publica = () => ({ disponible: false });
    const el = crearPagina();
    await pintar(el, { token: 'x'.repeat(43) });
    expect(el.innerHTML).toBe('');
    expect(document.title).toMatch(/no está disponible/);
  });

  test('si no carga: lo dice con "Reintentar"', async () => {
    const el = crearPagina();
    const p = pintar(el, { token: 'x'.repeat(43) });
    pendientes('revision_publica')[0].rechazar(new Error('sin red'));
    await p;
    expect(el.innerHTML).toMatch(/No pudimos cargar las piezas/);
    expect(el.innerHTML).toContain('Reintentar');
  });
});

describe('aprobar', () => {
  test('Aprobar guarda al tiro: Guardando… → Guardado, y el resumen se pone al día', async () => {
    const el = await abrir([pieza(1), pieza(2)]);
    await tocar(el, 1, 'aprobar');
    const [l] = pendientes('revisar_pieza');
    expect(l.args).toEqual({ p_token: 'x'.repeat(43), p_pieza: 1, p_decision: 'aprobada', p_comentario: null });
    expect(tarjetaDe(el, 1).innerHTML).toContain('Guardando…');
    l.resolver({ id: 1, estado: 'aprobada', comentario: null });
    await esperar();
    expect(tarjetaDe(el, 1).dataset.estado).toBe('aprobada');
    expect(tarjetaDe(el, 1).innerHTML).toContain('Guardado');
    expect(tarjetaDe(el, 1).innerHTML).not.toContain('data-rv="aprobar"');
    expect(el.querySelector('#rvResumen').textContent).toBe('1 por revisar · 1 aprobada');
  });

  test('dos toques seguidos mandan una sola decisión', async () => {
    const el = await abrir([pieza(1)]);
    await tocar(el, 1, 'aprobar');
    await tocar(el, 1, 'aprobar');
    expect(pendientes('revisar_pieza')).toHaveLength(1);
  });
});

describe('pedir cambios', () => {
  test('el campo aparece; sin comentario no se manda y dice por qué', async () => {
    const el = await abrir([pieza(1)]);
    await tocar(el, 1, 'cambios');
    expect(tarjetaDe(el, 1).innerHTML).toContain('data-rv-form');
    expect(tarjetaDe(el, 1).innerHTML).toMatch(/<label[^>]*for="rvTexto1"/);
    await enviar(el, 1);
    expect(pendientes('revisar_pieza')).toHaveLength(0);
    expect(tarjetaDe(el, 1).innerHTML).toContain('Escribe qué hay que cambiar para pedir cambios.');
  });

  test('con comentario: se guarda con él y queda en la lista como "Tú"', async () => {
    const el = await abrir([pieza(1)]);
    await tocar(el, 1, 'cambios');
    await escribir(el, 1, '  Cambien la música  ');
    await enviar(el, 1);
    const [l] = pendientes('revisar_pieza');
    expect(l.args).toMatchObject({ p_pieza: 1, p_decision: 'cambios', p_comentario: 'Cambien la música' });
    l.resolver({ id: 1, estado: 'cambios', comentario: { texto: 'Cambien la música', origen: 'cliente', creado: '2027-05-02T12:00:00Z' } });
    await esperar();
    const t = tarjetaDe(el, 1).innerHTML;
    expect(tarjetaDe(el, 1).dataset.estado).toBe('cambios');
    expect(t).toContain('Cambien la música');
    expect(t).toContain('Tú');
    expect(t).not.toContain('data-rv-form');
  });

  test('Cancelar cierra el campo sin mandar nada', async () => {
    const el = await abrir([pieza(1)]);
    await tocar(el, 1, 'cambios');
    await tocar(el, 1, 'cancelar');
    expect(tarjetaDe(el, 1).innerHTML).not.toContain('data-rv-form');
    expect(pendientes('revisar_pieza')).toHaveLength(0);
  });
});

describe('errores al guardar', () => {
  test('"Vas muy rápido" con Reintentar, que vuelve a mandar lo mismo', async () => {
    const el = await abrir([pieza(1)]);
    await tocar(el, 1, 'cambios');
    await escribir(el, 1, 'Más luz');
    await enviar(el, 1);
    pendientes('revisar_pieza')[0].rechazar(Object.assign(new Error('x'), { codigo: 'demasiadas_respuestas' }));
    await esperar();
    expect(tarjetaDe(el, 1).innerHTML).toContain('Vas muy rápido: espera un momento');
    expect(tarjetaDe(el, 1).innerHTML).toContain('data-rv="reintentar"');
    expect(tarjetaDe(el, 1).dataset.estado).toBe('por_revisar');
    await tocar(el, 1, 'reintentar');
    expect(pendientes('revisar_pieza')[1].args).toMatchObject({ p_decision: 'cambios', p_comentario: 'Más luz' });
  });

  test('sin red: "No se guardó · Reintentar", y si el enlace dejó de servir lo dice', async () => {
    const el = await abrir([pieza(1)]);
    automaticas.enlace_publico_estado = () => ({ valido: false, motivo: 'revocado' });
    await tocar(el, 1, 'aprobar');
    pendientes('revisar_pieza')[0].rechazar(Object.assign(new Error('x'), { codigo: null }));
    await esperar(8);
    expect(tarjetaDe(el, 1).innerHTML).toContain('No se guardó');
    expect(el.querySelector('#rvBloqueo').hidden).toBe(false);
    expect(el.querySelector('#rvBloqueo').textContent).toMatch(/ya no está activo/);
  });

  test('si la pieza cambió mientras la miraba (el equipo la movió), se pone al día con la base', async () => {
    const el = await abrir([pieza(1)]);
    automaticas.revision_publica = () => revision([pieza(1, 'aprobada')]);
    await tocar(el, 1, 'aprobar');
    pendientes('revisar_pieza')[0].rechazar(Object.assign(new Error('x'), { codigo: 'pieza_no_por_revisar' }));
    await esperar(8);
    expect(tarjetaDe(el, 1).dataset.estado).toBe('aprobada');
    expect(tarjetaDe(el, 1).innerHTML).toContain('cambió mientras la mirabas');
  });
});
