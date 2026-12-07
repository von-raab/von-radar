// S99: "Actualizar cifras" en Publicaciones de una campaña (solo en B), sin navegador: el DOM es de mentira (solo lo que
// se toca), la función `captura` y la base, funciones de mentira. Sin APIFY_TOKEN el botón no existe; con la captura
// encendida, pide la corrida, espera sus filas de `capturas`, relee las piezas y dice cuánto costó. Todo sintético.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  acciones: {}, oyentes: {}, dom: new Map(), avisos: [], base: [], fallas: [], ediciones: [],
  estado: { configurado: false }, pedidos: [], respuesta: null, oyenteCapturas: null, paradas: 0, filasCapturas: [],
  campana: null, releidas: [], enCurso: [],
}));
const nodo = id => {
  if (!h.dom.has(id)) h.dom.set(id, { id, value: '', innerHTML: '', textContent: '', setAttribute() {},
    addEventListener: (tipo, f) => { h.oyentes[tipo] = f; }, querySelector: () => null });
  return h.dom.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => nodo(id) }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardando: (p, que) => Promise.resolve(p).then(valor => ({ ok: true, valor }),
  error => { h.fallas.push({ que, error }); return { ok: false, error }; }) }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../ui/esqueleto.js', () => ({ barra: () => '', esqueleto: () => '', errorBloque: () => '' }));
vi.mock('./formulas.js', () => ({ formCalc: () => 0 }));
vi.mock('../datos/piezas.js', () => ({
  leerPiezas: async cid => h.base.filter(f => f.campana_id === cid).map(f => ({ ...f, extra: { ...f.extra } })),
  crearPiezas: async () => [], registrarPiezas: async () => ({}), soltarPiezas: async () => 0,
  editarPieza: async (id, cambios) => { h.ediciones.push({ id, cambios }); const f = h.base.find(x => x.id === id); Object.assign(f, cambios);
    return { ...f, updated_at: '2026-11-17T15:00:00Z' }; },
  borrarPiezas: async ids => ids.length,
}));
vi.mock('../datos/captura.js', () => ({
  estadoCaptura: async () => h.estado,
  estadoCapturaGuardado: () => h.estado,
  actualizarCifras: async cid => { h.pedidos.push(cid); if (h.respuesta instanceof Error) throw h.respuesta; return h.respuesta; },
  leerCapturas: async () => h.filasCapturas,
  capturasEnCurso: async cid => { h.releidas.push(cid); if (h.enCurso instanceof Error) throw h.enCurso; return h.enCurso; },
  escucharCapturas: (ids, f) => { h.oyenteCapturas = f; return () => { h.paradas++; }; },
}));
// S102: la línea de captura de la campaña (solo admin) tiene su propio test (captura-campana.test.js)
vi.mock('./captura-campana.js', () => ({ capturaCampanaHTML: () => '', repintarCapturaCampana: () => {} }));
vi.mock('../app/estado.js', () => ({ CFG: {}, P: [], PID: new Map(), todasCampanas: () => [{ id: 'c1', nombre: 'Campaña sintética' }] }));

const LINK = 'https://www.instagram.com/p/SINT02foto/';
let nCampana = 0;
const pieza = (o = {}) => ({ id: 7, persona_id: 'p1', campana_id: `c${nCampana}`, red: 'INSTA', tipo: 'post', fecha: null, link: LINK,
  impresiones: null, alcance: null, likes: 10, comentarios: 1, compartidos: null, er: null, emv: null,
  extra: { origen: 'radar' }, updated_at: '2026-11-03T15:00:00Z', ...o });
const espera = ms => new Promise(r => setTimeout(r, ms));
const ENCENDIDA = { configurado: true, encendida: true, tipos: { posts: true }, enfriar_horas: 6 };
const html = () => h.dom.get('cvPzAuto')?.innerHTML ?? '';

let V;
beforeAll(async () => {
  vi.stubGlobal('window', { setTimeout, setInterval: () => 1, clearInterval: () => {} });
  vi.stubGlobal('HTMLTextAreaElement', class {});
  vi.stubGlobal('HTMLSelectElement', class {});
  vi.stubGlobal('HTMLInputElement', class { matches() { return false; } });
  V = await import('./publicaciones.js');
  V.montarPublicaciones({ campana: () => h.campana, creadores: () => [], marcarPublico: async () => null,
    volverEstado: async () => {}, repintarCifras: () => {} });
});
beforeEach(() => {
  h.dom.clear(); h.avisos.length = 0; h.fallas.length = 0; h.pedidos.length = 0; h.ediciones.length = 0;
  nCampana++;
  h.base.length = 0; h.base.push(pieza()); h.estado = { configurado: false }; h.respuesta = null;
  h.oyenteCapturas = null; h.paradas = 0; h.filasCapturas = []; h.releidas.length = 0; h.enCurso = [];
  h.campana = { id: `c${nCampana}` };
});

/** Pinta la sección y deja que lleguen las piezas y el estado de la captura. */
const pintar = async () => {
  const s = V.publicacionesHTML();
  await espera(5);
  return s;
};

describe('sin APIFY_TOKEN, Publicaciones se ve como antes', () => {
  it('no configurada: el botón no existe y la nota dice que las cifras se escriben a mano', async () => {
    const s = await pintar();
    expect(s).not.toContain('Actualizar cifras');
    expect(html()).toBe('');
    expect(s).toContain('Las cifras se escriben a mano');
  });
  it('configurada pero apagada (o con los posts apagados): tampoco', async () => {
    h.estado = { ...ENCENDIDA, encendida: false };
    await pintar();
    expect(html()).toBe('');
    h.estado = { ...ENCENDIDA, tipos: { posts: false } };
    expect(await pintar()).not.toContain('Actualizar cifras');
  });
});

describe('configurada y encendida', () => {
  beforeEach(() => { h.estado = ENCENDIDA; });
  it('aparece "Actualizar cifras" y la nota de "a mano" ya no', async () => {
    const s = await pintar();
    expect(s).toContain('data-accion="cv-pz-actualizar"');
    expect(s).toContain('>Actualizar cifras<');
    expect(s).not.toContain('Las cifras se escriben a mano');
  });
  it('al apretar: "Pidiendo cifras…", espera sus corridas, relee las piezas y dice el costo, con Deshacer', async () => {
    await pintar();
    h.respuesta = { ok: true, capturas: [41, 42], piezas: 1, sin_resolver: 0 };
    await h.acciones['cv-pz-actualizar']();
    expect(h.pedidos).toEqual([h.campana.id]);
    expect(html()).toContain('Pidiendo cifras… (tarda unos minutos)');
    expect(html()).toContain('disabled');
    expect(html()).toContain('>Actualizar cifras<');   // el botón no repite el texto: solo se apaga
    // llega la primera corrida: todavía falta la otra
    h.oyenteCapturas({ id: 41, estado: 'terminada', costo_usd: 0.03 });
    await espera(5);
    expect(h.avisos).toEqual([]);
    // Apify escribió en la base mientras tanto
    Object.assign(h.base[0], { likes: 800, comentarios: 20, er: 0.08, fecha: '2026-11-03',
      extra: { origen: 'radar', captura: { fecha: '2026-11-17', captura_id: 41, actor: 'apify/instagram-scraper' } } });
    h.oyenteCapturas({ id: 42, estado: 'terminada', costo_usd: 0.0112 });
    await espera(10);
    expect(h.paradas).toBe(1);
    expect(h.avisos.at(-1).t).toBe('Cifras actualizadas · US$0,04');
    expect(html()).toContain('Cifras actualizadas · US$0,04');
    expect(html()).toContain('>Actualizar cifras<');
    // la tabla muestra de dónde es la cifra
    expect(h.dom.get('cvPzTabla').innerHTML).toContain('Apify, ');
    // Deshacer: una sola entrada, que vuelve la pieza a como estaba (sin la marca de Apify)
    expect(h.avisos.at(-1).o.que).toBe('cifras de Apify (1)');
    expect(await h.avisos.at(-1).o.deshacer()).toBe(true);
    expect(h.ediciones).toHaveLength(1);
    expect(h.ediciones[0].cambios).toEqual({ likes: 10, comentarios: 1, er: null, fecha: null, extra: { origen: 'radar' } });
    expect(h.base[0].likes).toBe(10);
  });
  it('Deshacer no pisa una cifra que alguien editó después', async () => {
    await pintar();
    h.respuesta = { ok: true, capturas: [43] };
    await h.acciones['cv-pz-actualizar']();
    Object.assign(h.base[0], { likes: 800, extra: { origen: 'radar', captura: { fecha: '2026-11-17', captura_id: 43 } } });
    h.oyenteCapturas({ id: 43, estado: 'terminada', costo_usd: 0.01 });
    await espera(10);
    V.piezasDeCampana(h.campana.id)[0].likes = 900;   // otra persona la cambió
    await h.avisos.at(-1).o.deshacer();
    expect(h.ediciones).toEqual([]);
  });
  it('muy seguido: dice desde qué hora de Chile se puede, sin esperar nada', async () => {
    await pintar();
    h.respuesta = { ok: false, motivo: 'muy_seguido', vuelve: new Date(Date.now() + 2 * 3600 * 1000).toISOString() };
    await h.acciones['cv-pz-actualizar']();
    expect(html()).toMatch(/Ya se pidieron hace menos de 6 h; vuelve (mañana )?a las \d\d:\d\d/);
    expect(h.oyenteCapturas).toBe(null);
  });
  it('Deshacer vuelve solo lo que escribió esta captura (no lo que otra persona cambió mientras tanto)', async () => {
    await pintar();
    h.respuesta = { ok: true, capturas: [45] };
    await h.acciones['cv-pz-actualizar']();
    Object.assign(h.base[0], { likes: 15 });   // a mano, mientras se esperaba: sin la marca de esta captura
    h.oyenteCapturas({ id: 45, estado: 'terminada', costo_usd: 0.01 });
    await espera(10);
    expect(h.avisos.at(-1).o.deshacer).toBe(null);
  });
  it('si todas las corridas fallan, lo dice', async () => {
    await pintar();
    h.respuesta = { ok: true, capturas: [44] };
    await h.acciones['cv-pz-actualizar']();
    h.oyenteCapturas({ id: 44, estado: 'fallida', costo_usd: 0.004 });
    await espera(10);
    expect(h.avisos.at(-1).t).toBe('No se pudieron traer las cifras. Vuelve a intentar más tarde');
    expect(h.avisos.at(-1).o.deshacer).toBe(null);
  });
  // S109 (R5): el corte (60 s) no dice si el pedido llegó: no se ofrece reintentarlo (sería otra corrida pagada); se
  // mira si su corrida ya existe
  it('tras el corte no ofrece Reintentar: "Las cifras pueden estar en camino" y espera la corrida que sí llegó', async () => {
    await pintar();
    h.respuesta = Object.assign(new Error('No pudimos conectar con el servidor.'), { name: 'ErrorGuardado', tipo: 'red' });
    h.enCurso = [{ id: 51, estado: 'corriendo' }];
    await h.acciones['cv-pz-actualizar']();
    expect(h.fallas).toEqual([]);   // la barra no dice "no se guardó" ni ofrece reintentar
    expect(h.pedidos).toEqual([h.campana.id]);   // un solo pedido
    expect(h.releidas).toEqual([h.campana.id]);
    expect(html()).toContain('Las cifras pueden estar en camino');
    expect(html()).toContain('disabled');
    h.oyenteCapturas({ id: 51, estado: 'terminada', costo_usd: 0.02 });
    await espera(10);
    expect(h.avisos.at(-1).t).toBe('Cifras actualizadas · US$0,02');
    expect(html()).not.toContain('disabled');
  });
  it('tras el corte, si no hay ninguna corrida en vuelo, el pedido no llegó: lo dice y el botón vuelve', async () => {
    await pintar();
    h.respuesta = Object.assign(new Error('No pudimos conectar con el servidor.'), { name: 'ErrorGuardado', tipo: 'red' });
    await h.acciones['cv-pz-actualizar']();
    expect(h.fallas).toEqual([]);
    expect(html()).toContain('El pedido no llegó. Vuelve a intentar');
    expect(html()).toContain('>Actualizar cifras<');
    expect(html()).not.toContain('disabled');
    expect(h.oyenteCapturas).toBe(null);
  });
  it('tras el corte, si tampoco se pueden leer las corridas: que vuelva a abrir la campaña en un rato', async () => {
    await pintar();
    h.respuesta = Object.assign(new Error('No pudimos conectar con el servidor.'), { name: 'ErrorGuardado', tipo: 'red' });
    h.enCurso = new Error('sin red');
    await h.acciones['cv-pz-actualizar']();
    expect(h.fallas).toEqual([]);
    expect(html()).toContain('Las cifras pueden estar en camino: vuelve a abrir la campaña en un rato');
    expect(html()).not.toContain('disabled');
  });
  it('otro error de la función (no el corte) sigue en la barra de guardado', async () => {
    await pintar();
    h.respuesta = Object.assign(new Error('No se pudieron pedir las cifras.'), { name: 'ErrorGuardado', tipo: 'base' });
    await h.acciones['cv-pz-actualizar']();
    expect(h.fallas.map(f => f.que)).toEqual(['el pedido de cifras']);
    expect(h.releidas).toEqual([]);
    expect(html()).not.toContain('disabled');
  });
  it('si la función dice que se apagó, el botón desaparece', async () => {
    await pintar();
    h.respuesta = { ok: false, motivo: 'apagada' };
    h.estado = { configurado: true, encendida: false, tipos: { posts: true } };
    await h.acciones['cv-pz-actualizar']();
    expect(html()).not.toContain('Actualizar cifras');
  });
});

describe('de dónde es cada cifra', () => {
  it('con la captura configurada, cada pieza con cifras dice su origen y su fecha', async () => {
    h.estado = { ...ENCENDIDA, encendida: false };   // apagada: igual puede tener cifras de Apify de antes
    await pintar();
    expect(h.dom.get('cvPzTabla').innerHTML).toContain('a mano, 3 nov');
  });
  it('sin APIFY_TOKEN, la tabla queda como antes (sin el origen)', async () => {
    await pintar();
    expect(h.dom.get('cvPzTabla').innerHTML).not.toContain('a mano');
    expect(h.dom.get('cvPzTabla').innerHTML).not.toContain('cv-pz-origen');
  });
});
