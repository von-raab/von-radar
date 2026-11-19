// S100: "Historias capturadas" en la vista de una campaña (solo B), sin navegador: el DOM es de mentira (solo lo que se
// toca) y la base y la función `captura`, funciones de mentira. Sin token o apagada, la sección no existe. Todo sintético.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ acciones: {}, dom: new Map(), esB: true, estado: { configurado: false }, filas: [], urls: new Map(),
  lecturas: [], firmas: [], campana: null, falla: false }));
const nodo = id => {
  if (!h.dom.has(id)) {
    const n = { id, innerHTML: '', hidden: true, attrs: {}, toggleAttribute: (a, on) => { if (a === 'hidden') n.hidden = on; } };
    h.dom.set(id, n);
  }
  return h.dom.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => nodo(id) }));
vi.mock('../ui/version.js', () => ({ esB: () => h.esB }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../datos/captura.js', () => ({ estadoCaptura: async () => h.estado, estadoCapturaGuardado: () => h.estado }));
vi.mock('../datos/historias-capturadas.js', () => ({
  leerHistorias: async cid => { h.lecturas.push(cid); if (h.falla) throw new Error('red'); return h.filas.map(f => ({ ...f })); },
  urlsFirmadas: async rutas => { h.firmas.push(rutas); return new Map([...h.urls].filter(([r]) => rutas.includes(r))); },
}));

const ENCENDIDA = { configurado: true, encendida: true, tipos: { historias: true } };
const espera = ms => new Promise(r => setTimeout(r, ms));
const historia = (o = {}) => ({ id: 1, persona_id: 'p1', cuenta_id: 11, publicada_en: '2026-11-17T20:06:40.000Z',
  creada: '2026-11-17T23:00:00Z', tipo: 'imagen', menciona_marca: true, hashtag_campana: false, enlace_campana: false,
  pagada: false, imagen: 'c1/p1/3500000000000000001.jpg', pieza_id: 9, ...o });
const seccion = () => nodo('cvHistorias');
let n = 0;

let V;
beforeAll(async () => {
  V = await import('./historias-capturadas.js');
  V.montarHistoriasCapturadas({
    campana: () => h.campana,
    creadores: () => [{ p: { id: 'p1', u: 'sintetica_01' } }, { p: { id: 'p2', u: '@sintetica_02' } }],
  });
});
beforeEach(() => {
  h.dom.clear(); h.lecturas.length = 0; h.firmas.length = 0; h.esB = true; h.falla = false;
  h.estado = { configurado: false }; h.filas = [historia()]; h.urls = new Map([['c1/p1/3500000000000000001.jpg', 'https://sintetico.supabase.co/firmada/1']]);
  n++;
  h.campana = { id: `c${n}`, extra: { cuentas_marca: ['marca_ficticia'], keywords: ['verano ficticio'] } };
});

/** Pinta la sección como lo hace la vista de la campaña y deja llegar el estado y las filas. */
const pintar = async () => {
  seccion().innerHTML = V.historiasCapturadasHTML();
  await espera(5);
  return seccion();
};

describe('sin token o apagada, la sección no existe', () => {
  it('sin APIFY_TOKEN: escondida, vacía y sin leer la base', async () => {
    const s = await pintar();
    expect(s.hidden).toBe(true);
    expect(s.innerHTML).toBe('');
    expect(h.lecturas).toEqual([]);
  });
  it('configurada pero apagada: tampoco', async () => {
    h.estado = { configurado: true, encendida: false };
    const s = await pintar();
    expect(s.hidden).toBe(true);
    expect(h.lecturas).toEqual([]);
  });
  it('encendida y sin ninguna historia: tampoco', async () => {
    h.estado = ENCENDIDA; h.filas = [];
    const s = await pintar();
    expect(s.hidden).toBe(true);
    expect(s.innerHTML).toBe('');
  });
  it('en A (Diseño clásico) no se pinta nada', async () => {
    h.estado = ENCENDIDA; h.esB = false;
    expect(V.historiasCapturadasHTML()).toBe('');
    await espera(5);
    expect(h.lecturas).toEqual([]);
  });
  it('si no se pudo leer, no se muestra (sin un error a la vista: es una ayuda)', async () => {
    h.estado = ENCENDIDA; h.falla = true;
    const s = await pintar();
    expect(s.hidden).toBe(true);
  });
});

describe('con historias', () => {
  beforeEach(() => { h.estado = ENCENDIDA; });
  it('la nota, la miniatura firmada con creador, fecha y hora, y qué coincidió', async () => {
    const s = await pintar();
    expect(s.hidden).toBe(false);
    const html = s.innerHTML;
    expect(html).toContain('Historias capturadas');
    expect(html).toContain('Capturadas automáticamente: pueden faltar historias (cuentas privadas, días en que el servicio falló).');
    expect(html).toContain('src="https://sintetico.supabase.co/firmada/1"');
    expect(html).toContain('@sintetica_01');
    expect(html).toContain('17 nov, 17:06');
    expect(html).toContain('Menciona @marca_ficticia');
    expect(html).toMatch(/alt="Historia de @sintetica_01, 17 nov, 17:06"/);
    expect(h.firmas).toEqual([['c1/p1/3500000000000000001.jpg']]);
  });
  it('sin imagen (o sin firma): el recuadro con la fecha', async () => {
    h.filas = [historia({ id: 2, imagen: null, persona_id: 'p2', pagada: true, menciona_marca: false })];
    const html = (await pintar()).innerHTML;
    expect(html).not.toContain('<img');
    expect(html).toContain('hc-sinimg');
    expect(html).toContain('17 nov, 17:06');
    expect(html).toContain('@sintetica_02');
    expect(html).toContain('Colaboración pagada');
  });
  it('una de video lo dice; una sin fecha de publicación usa la de captura', async () => {
    h.filas = [historia({ id: 3, tipo: 'video', publicada_en: null })];
    const html = (await pintar()).innerHTML;
    expect(html).toContain('Video');
    expect(html).toContain('17 nov, 20:00');
  });
  it('cuenta cuántas hay y muestra las 12 más nuevas; "Ver las 14" muestra todas', async () => {
    h.filas = Array.from({ length: 14 }, (_, i) => historia({ id: i + 1, imagen: null,
      publicada_en: `2026-11-${String(i + 1).padStart(2, '0')}T15:00:00.000Z` }));
    let html = (await pintar()).innerHTML;
    expect(html).toContain('14 historias');
    expect((html.match(/class="hc-item"/g) || []).length).toBe(12);
    expect(html).toContain('data-accion="cv-his-todas"');
    expect(html.indexOf('14 nov')).toBeLessThan(html.indexOf('13 nov'));   // la más nueva primero
    h.acciones['cv-his-todas']();
    html = seccion().innerHTML;
    expect((html.match(/class="hc-item"/g) || []).length).toBe(14);
    expect(html).not.toContain('data-accion="cv-his-todas"');
  });
  it('lee una vez por campaña; releerHistorias vuelve a leer', async () => {
    await pintar();
    await pintar();
    expect(h.lecturas).toEqual([h.campana.id]);
    V.releerHistorias(h.campana.id);
    await espera(5);
    expect(h.lecturas).toEqual([h.campana.id, h.campana.id]);
  });
});
