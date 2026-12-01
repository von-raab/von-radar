// La revisión del cliente (/p/revision/<token>, S97): lo que se ve tiene que ser lo que queda en la base, y nada del
// equipo (nombres, comentarios internos) llega a la página.
//
// Vitest corre sin DOM, como en lista.test.js: la página y la red son de mentira (pagina-falsa.js). Cada llamada a
// rpcPublica queda anotada y esperando hasta que el test la contesta (o se contesta sola con `automaticas`).
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { crearPagina, foco } from './pagina-falsa.js';

const llamadas = [];
let automaticas = {};
vi.mock('../datos/cliente-publico.js', async () => (await import('./pagina-falsa.js')).moduloRpc(llamadas, () => automaticas));
vi.mock('../estilos/publico-revision.css', () => ({}));

const { pintar } = await import('./revision.js');

const tarjetaDe = (el, id) => el.querySelector(`[data-pieza="${id}"]`);
// S105: la tarjeta tiene dos partes: lo que se repinta (.rv-cuerpo) y el estado del guardado (.rv-estado), fijo
const contenido = (el, id) => {
  const t = tarjetaDe(el, id);
  return `${t.querySelector('.rv-cuerpo').innerHTML}${t.querySelector('.rv-estado').innerHTML}`;
};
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
    const t1 = contenido(el, 1);
    expect(t1).toMatch(/<a class="rv-borrador" href="https:\/\/example\.com\/borrador\/1" target="_blank" rel="noopener noreferrer"/);
    expect(t1).toContain('Ver el borrador');
    const t2 = contenido(el, 2);
    expect(t2).not.toContain('javascript:');
    expect(t2).not.toContain('<a class="rv-borrador"');
  });

  test('los comentarios dicen "Von Raab" o "Tú", nunca un nombre del equipo', async () => {
    const el = await abrir([pieza(1, 'por_revisar', { comentarios: [
      { texto: 'Te dejamos el borrador nuevo', origen: 'equipo', creado: '2027-05-01T12:00:00Z' },
      { texto: 'Cambien la música', origen: 'cliente', creado: '2027-04-30T12:00:00Z' },
    ] })]);
    const t = contenido(el, 1);
    expect(t).toContain('Von Raab');
    expect(t).toContain('Tú');
    expect(t).toContain('Te dejamos el borrador nuevo');
  });

  test('un texto con HTML se escribe como texto', async () => {
    const el = await abrir([pieza(1, 'por_revisar', { comentarios: [{ texto: '<img src=x onerror=alert(1)>', origen: 'equipo', creado: 't' }] })]);
    expect(contenido(el, 1)).not.toContain('<img');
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
    // S111 (BUG-2): manda el link del borrador que pintó, para que la base apruebe lo que el cliente vio
    expect(l.args).toEqual({ p_token: 'x'.repeat(43), p_pieza: 1, p_decision: 'aprobada',
      p_borrador: 'https://example.com/borrador/1', p_comentario: null });
    expect(contenido(el, 1)).toContain('Guardando…');
    l.resolver({ id: 1, estado: 'aprobada', comentario: null });
    await esperar();
    expect(tarjetaDe(el, 1).dataset.estado).toBe('aprobada');
    expect(contenido(el, 1)).toContain('Guardado');
    expect(contenido(el, 1)).not.toContain('data-rv="aprobar"');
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
    expect(contenido(el, 1)).toContain('data-rv-form');
    expect(contenido(el, 1)).toMatch(/<label[^>]*for="rvTexto1"/);
    await enviar(el, 1);
    expect(pendientes('revisar_pieza')).toHaveLength(0);
    expect(contenido(el, 1)).toContain('Escribe qué hay que cambiar para pedir cambios.');
  });

  test('con comentario: se guarda con él y queda en la lista como "Tú"', async () => {
    const el = await abrir([pieza(1)]);
    await tocar(el, 1, 'cambios');
    await escribir(el, 1, '  Cambien la música  ');
    await enviar(el, 1);
    const [l] = pendientes('revisar_pieza');
    expect(l.args).toMatchObject({ p_pieza: 1, p_decision: 'cambios', p_borrador: 'https://example.com/borrador/1',
      p_comentario: 'Cambien la música' });
    l.resolver({ id: 1, estado: 'cambios', comentario: { texto: 'Cambien la música', origen: 'cliente', creado: '2027-05-02T12:00:00Z' } });
    await esperar();
    const t = contenido(el, 1);
    expect(tarjetaDe(el, 1).dataset.estado).toBe('cambios');
    expect(t).toContain('Cambien la música');
    expect(t).toContain('Tú');
    expect(t).not.toContain('data-rv-form');
  });

  test('Cancelar cierra el campo sin mandar nada', async () => {
    const el = await abrir([pieza(1)]);
    await tocar(el, 1, 'cambios');
    await tocar(el, 1, 'cancelar');
    expect(contenido(el, 1)).not.toContain('data-rv-form');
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
    expect(contenido(el, 1)).toContain('Vas muy rápido: espera un momento');
    expect(contenido(el, 1)).toContain('data-rv="reintentar"');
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
    expect(contenido(el, 1)).toContain('No se guardó');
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
    expect(contenido(el, 1)).toContain('cambió mientras la mirabas');
  });

  test('S111 (BUG-2): si el equipo cambió el borrador mientras lo miraba, no se aprueba y muestra el nuevo', async () => {
    const el = await abrir([pieza(1)]);
    automaticas.revision_publica = () => revision([pieza(1, 'por_revisar', { borrador_link: 'https://example.com/borrador/1-b' })]);
    await tocar(el, 1, 'aprobar');
    pendientes('revisar_pieza')[0].rechazar(Object.assign(new Error('x'), { codigo: 'borrador_cambio' }));
    await esperar(8);
    expect(tarjetaDe(el, 1).dataset.estado).toBe('por_revisar');
    expect(contenido(el, 1)).toContain('El borrador cambió mientras lo mirabas. Revisa el nuevo antes de decidir.');
    expect(contenido(el, 1)).toContain('href="https://example.com/borrador/1-b"');
    expect(contenido(el, 1)).toContain('data-rv="aprobar"');
    await tocar(el, 1, 'aprobar');
    expect(pendientes('revisar_pieza')[1].args).toMatchObject({ p_borrador: 'https://example.com/borrador/1-b' });
  });
});

// S105 (P5): el aviso del guardado es un nodo fijo de la tarjeta (role="status"): no nace de nuevo en cada repintada,
// así "Guardando…" y "No se guardó" se anuncian; si falla, el foco va a "Reintentar".
describe('lo que se anuncia y dónde queda el foco', () => {
  test('el estado vive fuera de lo que se repinta, como role="status"', async () => {
    const el = await abrir([pieza(1)]);
    expect(el.innerHTML).toMatch(/<li class="rv-tarjeta" data-pieza="1"[^>]*><div class="rv-cuerpo"><\/div><p class="rv-estado" role="status"><\/p><\/li>/);
    await tocar(el, 1, 'aprobar');
    expect(tarjetaDe(el, 1).querySelector('.rv-cuerpo').innerHTML).not.toContain('rv-estado');
    expect(tarjetaDe(el, 1).querySelector('.rv-estado').innerHTML).toBe('Guardando…');
  });

  test('sin red, el foco va a "Reintentar"', async () => {
    const el = await abrir([pieza(1)]);
    await tocar(el, 1, 'aprobar');
    pendientes('revisar_pieza')[0].rechazar(Object.assign(new Error('x'), { codigo: null }));
    await esperar(8);
    const estado = tarjetaDe(el, 1).querySelector('.rv-estado');
    expect(estado.innerHTML).toContain('data-rv="reintentar"');
    expect(foco.nodo).toBe(estado.querySelector('[data-rv="reintentar"]'));
  });

  test('"Vas muy rápido" también deja el foco en "Reintentar"', async () => {
    const el = await abrir([pieza(1)]);
    await tocar(el, 1, 'aprobar');
    pendientes('revisar_pieza')[0].rechazar(Object.assign(new Error('x'), { codigo: 'demasiadas_respuestas' }));
    await esperar();
    expect(foco.nodo).toBe(tarjetaDe(el, 1).querySelector('.rv-estado').querySelector('[data-rv="reintentar"]'));
  });
});

// El CSS de la tarjeta, leído como texto (Vitest corre sin navegador): las reglas que tocan una clase, sin espacios.
describe('el CSS de la tarjeta', () => {
  const css = readFileSync(new URL('../estilos/publico-revision.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, dec]) => ({ sel: sel.trim(), dec: dec.replace(/\s+/g, '') }));
  const contents = reglas.filter(r => r.dec.includes('display:contents')).flatMap(r => r.sel.split(',').map(s => s.trim()));

  test('la tarjeta que salió de la revisión se atenúa en algo que pinta (no en un display:contents)', () => {
    const fuera = reglas.filter(r => r.sel.includes('[data-estado="fuera"]') && /opacity:/.test(r.dec));
    expect(fuera.length).toBeGreaterThan(0);
    // .rv-cuerpo no tiene caja (display:contents): su opacidad no se pinta. Lo que se atenúa son sus hijos
    expect(contents).toContain('.rv-cuerpo');
    for (const { sel } of fuera) expect(sel).toMatch(/\.rv-cuerpo\s*>\s*\*$/);
  });

  test('.rv-estado vacía sigue en el árbol de accesibilidad (sin display:none ni visibility:hidden)', () => {
    const vacia = reglas.filter(r => r.sel.split(',').some(s => s.trim().startsWith('.rv-estado:empty')));
    expect(vacia.length).toBeGreaterThan(0);
    for (const { dec } of vacia) expect(dec).not.toMatch(/display:none|visibility:hidden/);
  });
});
