// S96: el panel de una pieza (la aprobación) sin navegador: el DOM es de mentira y la base, unas funciones de mentira
// que contestan en el próximo tick. Todo sintético.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ acciones: {}, avisos: [], guardados: [], llamadas: [], T: { plan: [] }, fallar: null,
  comentarios: [], nodos: /** @type {Record<string, any>} */ ({}) }));
const el = () => ({ hidden: false, innerHTML: '', open: false, classList: { contains: () => true, add() {}, remove() {}, toggle() {} },
  addEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {}, showModal() {}, close() {},
  querySelector: () => null, querySelectorAll: () => [] });
vi.mock('../ui/dom.js', () => ({ $: id => h.nodos[id] || el() }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/copiar.js', () => ({ copiarBtn: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: (p, que, o) => {
  h.guardados.push({ que, id: o?.id });
  return p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error }));
} }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../app/estado.js', () => ({ T: h.T, YO: { id: 'u-yo', nombre: 'Yo Sintética' },
  PID: new Map([['p1', { id: 'p1', u: 'sint_1' }]]), todasCampanas: () => [{ id: 'c1', nombre: 'Campaña sintética', aprobacion: true }] }));
vi.mock('../datos/responsables.js', () => ({ leerEquipo: async () => [], equipoYaLeido: () => [{ user_id: 'u-otra', nombre: 'Otra Persona' }] }));
vi.mock('../datos/aprobacion.js', () => {
  const tarde = v => new Promise((ok, mal) => setTimeout(() => (h.fallar ? mal(h.fallar) : ok(v)), 0));
  return {
    cambiarEstadoPieza: (id, estado, comentario, interno) => {
      h.llamadas.push(['cambiar', id, estado, comentario, interno]);
      const f = h.T.plan.find(x => x.id === id);
      return tarde({ pieza: { ...f, estado }, comentario: comentario ? { id: 77, pieza_plan_id: id, texto: comentario, interno, accion: estado === 'cambios' ? 'cambios' : null } : null });
    },
    volverEstadoPieza: (id, desde, hacia, comentarioId) => {
      h.llamadas.push(['volver', id, desde, hacia, comentarioId]);
      const f = h.T.plan.find(x => x.id === id);
      return tarde({ ...f, estado: hacia });
    },
    // S103 (C4): la base vuelve a Por revisar una aprobada a la que le cambian el link
    ponerBorrador: (id, link) => { h.llamadas.push(['borrador', id, link]); const f = h.T.plan.find(x => x.id === id);
      return tarde({ ...f, borrador_link: link, estado: f.estado === 'aprobada' ? 'por_revisar' : f.estado }); },
    leerComentarios: async () => h.comentarios,
    comentar: async (id, texto, interno) => { h.llamadas.push(['comentar', id, texto, interno]); return { id: 88, pieza_plan_id: id, texto, interno }; },
    borrarComentario: async () => true,
  };
});

let V;
beforeAll(async () => {
  vi.stubGlobal('document', { addEventListener() {}, dispatchEvent() {}, activeElement: null });
  vi.stubGlobal('CSS', { escape: s => s });
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('CustomEvent', class { constructor(t) { this.type = t; } });
  V = await import('./pieza.js');
  V.montarPieza();
});
beforeEach(() => {
  h.avisos.length = 0; h.guardados.length = 0; h.llamadas.length = 0; h.fallar = null; h.comentarios.length = 0;
  for (const k of Object.keys(h.nodos)) delete h.nodos[k];
  h.T.plan.splice(0, h.T.plan.length, { id: 1, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', estado: 'por_revisar',
    pieza_id: null, borrador_link: 'https://example.com/b', extra: {} });
});

describe('pasarA', () => {
  it('Pedir cambios sin comentario no avanza y dice por qué', async () => {
    const r = await V.pasarA(1, 'cambios', { texto: '  ', interno: false });
    expect(r).toEqual({ ok: false, motivo: 'Escribe qué hay que cambiar para pedir cambios.' });
    expect(h.llamadas).toEqual([]);
  });
  it('con comentario, cambia el estado, lo deja en memoria y avisa con Deshacer (una entrada)', async () => {
    const r = await V.pasarA(1, 'cambios', { texto: 'Sube el logo', interno: false });
    expect(r.ok).toBe(true);
    expect(h.llamadas).toEqual([['cambiar', 1, 'cambios', 'Sube el logo', false]]);
    expect(h.T.plan[0].estado).toBe('cambios');
    expect(h.avisos).toHaveLength(1);
    expect(h.avisos[0].t).toBe('Cambios pedidos: Reel de @sint_1');
    expect(h.avisos[0].o.que).toBe('Reel de @sint_1 a Cambios pedidos');
    // Deshacer: vuelve a Por revisar y se lleva el comentario
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.llamadas[1]).toEqual(['volver', 1, 'cambios', 'por_revisar', 77]);
    expect(h.T.plan[0].estado).toBe('por_revisar');
  });
  it('Deshacer no pisa lo que otra persona movió después', async () => {
    await V.pasarA(1, 'aprobada', { texto: '', interno: true });
    h.T.plan[0].estado = 'publicada';
    expect(await h.avisos[0].o.deshacer()).toEqual({ ok: false, motivo: 'Alguien la movió después: queda como esa persona la dejó.' });
    expect(h.llamadas).toHaveLength(1);
  });
  it('si la base no deja, la pieza queda como estaba y no hay aviso', async () => {
    h.fallar = Object.assign(new Error('Falta el link del borrador.'), { tipo: 'conflicto', motivo: 'falta_borrador' });
    const r = await V.pasarA(1, 'aprobada', { texto: '', interno: true });
    expect(r.ok).toBe(false);
    expect(h.T.plan[0].estado).toBe('por_revisar');
    expect(h.avisos).toEqual([]);
  });
  it('Enviar a revisión sin borrador no avanza y dice por qué', async () => {
    h.T.plan[0].estado = 'pendiente'; h.T.plan[0].borrador_link = null;
    expect(await V.pasarA(1, 'por_revisar', { texto: '', interno: true }))
      .toEqual({ ok: false, motivo: 'Pega el link del borrador para enviarla a revisión.' });
    expect(h.llamadas).toEqual([]);
  });
});

describe('borrar un comentario propio (revisión final v5)', () => {
  it('avisa con Deshacer (una entrada) y Deshacer lo vuelve a escribir en la misma pestaña', async () => {
    h.comentarios.push({ id: 40, pieza_plan_id: 1, autor: 'u-yo', origen: 'equipo', interno: false, texto: 'Para el cliente', accion: null, creado: '2026-11-18T10:00:00Z' });
    V.abrirPieza(1);
    await new Promise(r => setTimeout(r, 0));
    await V.borrarComentarioPieza(40);
    expect(h.guardados.map(g => g.que)).toEqual(['el comentario']);
    expect(h.avisos).toHaveLength(1);
    expect(h.avisos[0].t).toBe('Comentario borrado: con el cliente');
    expect(h.avisos[0].o.que).toBe('borrar el comentario en el Reel de @sint_1');
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.llamadas).toEqual([['comentar', 1, 'Para el cliente', false]]);
    V.cerrarPieza();
  });
  it('un comentario que vino con un cambio de estado no se borra suelto (lo saca el Deshacer de ese cambio)', () => {
    const html = V.panelHTML({ ...h.T.plan[0], estado: 'cambios' }, [
      { id: 41, interno: true, origen: 'equipo', autor: 'u-yo', accion: 'cambios', texto: 'Más luz', creado: '2026-11-18T10:00:00Z' },
      { id: 42, interno: true, origen: 'equipo', autor: 'u-yo', accion: null, texto: 'Suelto', creado: '2026-11-18T11:00:00Z' },
    ]);
    expect(html).not.toContain('data-id="41"');
    expect(html).toContain('data-id="42"');
  });
});

describe('panelHTML', () => {
  it('Internos va primero y seleccionada; cada comentario dice dónde quedó', () => {
    const html = V.panelHTML(h.T.plan[0], [
      { id: 1, interno: true, origen: 'equipo', autor: 'u-otra', texto: 'Ojo interno', creado: '2026-11-18T10:00:00Z' },
      { id: 2, interno: false, origen: 'equipo', autor: 'u-yo', texto: 'Para el cliente', creado: '2026-11-18T11:00:00Z' },
    ]);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Internos/);
    expect(html).toContain('Ojo interno');
    expect(html).not.toContain('Para el cliente</p>');
    expect(html).toContain('Interno');
    expect(html).toContain('Otra Persona');
  });
  it('el link del borrador abre con rel="noopener noreferrer"', () => {
    expect(V.panelHTML(h.T.plan[0], [])).toMatch(/href="https:\/\/example\.com\/b" target="_blank" rel="noopener noreferrer"/);
  });
  it('Copiar para el creador, solo con un pedido de cambios', () => {
    const f = { ...h.T.plan[0], estado: 'cambios' };
    expect(V.panelHTML(f, [])).not.toContain('Copiar para el creador');
    expect(V.panelHTML(f, [{ id: 3, interno: false, origen: 'equipo', autor: 'u-yo', accion: 'cambios', texto: 'Más luz', creado: '2026-11-18T10:00:00Z' }]))
      .toContain('Copiar para el creador');
  });
  it('una publicada sin aprobar lo dice', () => {
    expect(V.panelHTML({ ...h.T.plan[0], estado: 'publicada', pieza_id: 5, extra: { sin_aprobar: true } }, []))
      .toContain('Publicada sin aprobación');
  });
});

// El panel con un DOM de mentira que recuerda lo pintado: cada repintado crea un campo de texto nuevo (como innerHTML).
const montarDom = () => {
  const cuerpo = { html: '', ta: { value: '' }, contains: () => false, querySelectorAll: () => [],
    get innerHTML() { return this.html; }, set innerHTML(v) { this.html = v; this.ta = { value: '', focus() {}, setAttribute() {},
      removeAttribute() {} }; },
    querySelector(s) { return s === '#pzTexto' ? this.ta : null; } };
  const dlg = { open: false, showModal() { this.open = true; }, close() { this.open = false; }, addEventListener() {} };
  h.nodos.piezaCuerpo = cuerpo; h.nodos.piezaPanel = dlg;
  return cuerpo;
};
const tick = () => new Promise(r => setTimeout(r, 0));

describe('S103 (P8): un borrador por pestaña', () => {
  it('lo escrito en Internos no pasa a "Con el cliente"; al volver a Internos sigue ahí', async () => {
    const cuerpo = montarDom();
    V.abrirPieza(1);
    await tick();
    cuerpo.ta.value = 'Siempre atrasa, no lo invitemos más';
    h.acciones['pieza-pestana']({ dataset: { pestana: 'cliente' } });
    expect(cuerpo.html).toContain('Comentario para el cliente');
    expect(cuerpo.ta.value).toBe('');
    h.acciones['pieza-pestana']({ dataset: { pestana: 'internos' } });
    expect(cuerpo.ta.value).toBe('Siempre atrasa, no lo invitemos más');
    V.cerrarPieza();
  });
  it('cada pestaña guarda el suyo', async () => {
    const cuerpo = montarDom();
    V.abrirPieza(1);
    await tick();
    cuerpo.ta.value = 'interno';
    h.acciones['pieza-pestana']({ dataset: { pestana: 'cliente' } });
    cuerpo.ta.value = 'para el cliente';
    h.acciones['pieza-pestana']({ dataset: { pestana: 'internos' } });
    expect(cuerpo.ta.value).toBe('interno');
    h.acciones['pieza-pestana']({ dataset: { pestana: 'cliente' } });
    expect(cuerpo.ta.value).toBe('para el cliente');
    V.cerrarPieza();
  });
  it('en la pestaña del cliente, junto a los botones: "Lo verá el cliente" (en Internos no)', () => {
    const cuerpo = montarDom();
    V.abrirPieza(1);
    h.acciones['pieza-pestana']({ dataset: { pestana: 'internos' } });
    expect(cuerpo.html).not.toContain('Lo verá el cliente');
    h.acciones['pieza-pestana']({ dataset: { pestana: 'cliente' } });
    expect(cuerpo.html).toContain('Lo verá el cliente');
    V.cerrarPieza();
  });
});

describe('S103 (C4): el link de una pieza aprobada', () => {
  it('junto a "Cambiar link" avisa que la vuelve a Por revisar (solo si está aprobada)', () => {
    expect(V.panelHTML({ ...h.T.plan[0], estado: 'aprobada' }, [])).toContain('Cambiar el link la vuelve a Por revisar');
    expect(V.panelHTML(h.T.plan[0], [])).not.toContain('Cambiar el link la vuelve a Por revisar');
  });
  it('cambiarlo avisa que vuelve a revisión y Deshacer devuelve el link y la deja aprobada', async () => {
    h.T.plan[0].estado = 'aprobada';
    montarDom();
    V.abrirPieza(1);
    await tick();
    const form = { elements: { namedItem: () => ({ value: 'https://example.com/b2', focus() {}, setAttribute() {}, removeAttribute() {} }) },
      querySelector: () => null };
    await V.guardarBorradorPieza(/** @type {any} */ (form));
    expect(h.T.plan[0]).toMatchObject({ borrador_link: 'https://example.com/b2', estado: 'por_revisar' });
    expect(h.avisos.map(a => a.t)).toEqual(['Link nuevo, vuelve a Por revisar: Reel de @sint_1']);
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.llamadas.slice(1)).toEqual([['borrador', 1, 'https://example.com/b'], ['volver', 1, 'por_revisar', 'aprobada', null]]);
    expect(h.T.plan[0]).toMatchObject({ borrador_link: 'https://example.com/b', estado: 'aprobada' });
    V.cerrarPieza();
  });
});

// Revisión v5.1: vaciar el link de una pieza Por revisar o Aprobada la dejaba sin borrador (en una aprobada, la base la
// pasaba a Por revisar sin link y el cliente la veía para aprobar nada). La base lo rechaza (VR014 falta_borrador) y el
// panel ni lo manda: lo dice al lado del campo.
describe('revisión v5.1: el link no se vacía en Por revisar ni en Aprobada', () => {
  const formVacio = () => {
    const attrs = {}; let enfocado = false;
    const inp = { value: '  ', focus() { enfocado = true; }, setAttribute(k, v) { attrs[k] = v; }, removeAttribute(k) { delete attrs[k]; } };
    const err = { textContent: '' };
    return { form: { elements: { namedItem: () => inp }, querySelector: () => err }, err, attrs, enfocado: () => enfocado };
  };
  for (const estado of ['por_revisar', 'aprobada']) {
    it(`en ${estado}: no lo manda y dice por qué junto al campo`, async () => {
      h.T.plan[0].estado = estado;
      montarDom();
      V.abrirPieza(1);
      await tick();
      const f = formVacio();
      await V.guardarBorradorPieza(/** @type {any} */ (f.form));
      expect(h.llamadas.filter(x => x[0] === 'borrador')).toEqual([]);
      expect(f.err.textContent).toBe('Una pieza por revisar o aprobada necesita su link: pega el nuevo en vez de borrarlo.');
      expect(f.attrs['aria-invalid']).toBe('true');
      expect(f.attrs['aria-describedby']).toMatch(/pzBorErr/);
      expect(f.enfocado()).toBe(true);
      expect(h.T.plan[0].borrador_link).toBe('https://example.com/b');
      V.cerrarPieza();
    });
  }
  it('en Cambios pedidos sí se puede vaciar', async () => {
    h.T.plan[0].estado = 'cambios';
    montarDom();
    V.abrirPieza(1);
    await tick();
    const f = formVacio();
    await V.guardarBorradorPieza(/** @type {any} */ (f.form));
    expect(h.llamadas.filter(x => x[0] === 'borrador')).toEqual([['borrador', 1, null]]);
    expect(f.err.textContent).toBe('');
    V.cerrarPieza();
  });
});

// Falla 4 de la tercera corrida de la CI de v5: el panel se repinta mientras se escribe el link (llegan los comentarios,
// un cambio en vivo) y el campo volvía al link guardado: "Guardar link" no guardaba nada y no avisaba.
describe('el link del borrador escrito y sin guardar sobrevive a un repintado', () => {
  const campo = (value, defaultValue, o = {}) => ({ value, defaultValue, readOnly: false, ...o });
  it('lo escrito se queda; sin cambios, o en un campo de solo lectura, manda lo de la base', () => {
    expect(V.borradorEscrito(campo('https://example.com/b', ''))).toBe('https://example.com/b');
    expect(V.borradorEscrito(campo('', 'https://example.com/a'))).toBe('');
    expect(V.borradorEscrito(campo('https://example.com/a', 'https://example.com/a'))).toBeNull();
    expect(V.borradorEscrito(campo('x', '', { readOnly: true }))).toBeNull();
    expect(V.borradorEscrito(null)).toBeNull();
  });
});
