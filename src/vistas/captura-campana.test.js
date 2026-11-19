// S102: la línea de captura de una campaña (solo admin, en B): "Captura: US$1,20 de US$6 este mes" y "Tope propio para
// esta campaña". Sin navegador: el DOM, la base y la función son de mentira. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  esB: true, admin: true, estado: { configurado: true }, gasto: 1.2, general: 6, acciones: {}, avisos: [], ediciones: [],
  campanas: [], dom: new Map(), oyentes: {}, falla: false,
}));
const nodo = id => {
  if (!h.dom.has(id)) h.dom.set(id, { id, value: '', innerHTML: '', textContent: '', dataset: { num: 'monto' },
    setAttribute() {}, removeAttribute() {}, focus() {} });
  return h.dom.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => nodo(id) }));
vi.mock('../ui/version.js', () => ({ esB: () => h.esB }));
vi.mock('../ui/acciones.js', () => ({ acciones: m => Object.assign(h.acciones, m) }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => Promise.resolve(p).then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../ui/campos-num.js', () => ({ prepararCamposNum: () => {}, revisarCampoNum: () => true,
  leerCampoNum: el => (el.value.trim() === '' ? NaN : Number(el.value.replace(',', '.'))) }));
vi.mock('../estado.js', () => ({
  esAdmin: () => h.admin,
  todasCampanas: () => h.campanas,
  cpsCambiar: fila => { const c = h.campanas.find(x => x.id === fila.id); Object.assign(c, fila); return c; },
}));
vi.mock('../datos/trabajo.js', () => ({
  editarCampana: async (id, cambios, version) => {
    h.ediciones.push({ id, cambios, version });
    if (h.falla) throw Object.assign(new Error('conflicto'), { tipo: 'conflicto' });
    return { id, version: version + 1, tope_captura_usd: cambios.extra.tope_captura_usd };
  },
}));
vi.mock('../datos/captura.js', () => ({
  estadoCapturaGuardado: () => h.estado,
  gastoCampana: async () => h.gasto,
  leerConfigCaptura: async () => ({ topes: { mes: 20, campana: h.general, corrida: 2 } }),
}));

import { capturaCampanaHTML, montarCapturaCampana, repintarCapturaCampana, releerGastoCampana } from './captura-campana.js';

const listo = () => new Promise(r => setTimeout(r, 0));
let c;
beforeEach(async () => {
  Object.assign(h, { esB: true, admin: true, estado: { configurado: true }, gasto: 1.2, falla: false });
  h.avisos.length = 0; h.ediciones.length = 0; h.dom.clear();
  c = { id: 'c1', nombre: 'Campaña sintética', version: 3 };
  h.campanas = [c];
  globalThis.document = { addEventListener: (t, f) => { h.oyentes[t] = f; } };
  montarCapturaCampana({ campana: () => c });
  releerGastoCampana('c1');
  capturaCampanaHTML(c);   // pide el gasto (y el tope general la primera vez)
  await listo();
});

describe('la línea de captura de la campaña', () => {
  it('admin con la captura configurada: lo gastado este mes contra el tope general', () => {
    const html = capturaCampanaHTML(c);
    expect(html).toContain('Captura: US$1,20 de US$6 este mes');
    expect(html).toContain('Tope propio para esta campaña');
  });
  it('no existe para el equipo, en A ni sin la captura configurada', () => {
    h.admin = false; expect(capturaCampanaHTML(c)).toBe('');
    h.admin = true; h.esB = false; expect(capturaCampanaHTML(c)).toBe('');
    h.esB = true; h.estado = { configurado: false }; expect(capturaCampanaHTML(c)).toBe('');
  });
  it('con tope propio lo dice', () => {
    c.tope_captura_usd = 3;
    expect(capturaCampanaHTML(c)).toContain('Captura: US$1,20 de US$3 este mes (tope propio)');
  });
});

describe('Tope propio para esta campaña', () => {
  const enviar = async valor => {
    h.acciones['cv-cap-tope']();
    nodo('cvCapTope').value = valor;
    await h.oyentes.submit({ target: { id: 'cvCapTopeForm' }, preventDefault() {} });
    await listo();
  };
  it('guarda extra.tope_captura_usd con la versión leída, avisa y Deshacer lo quita', async () => {
    await enviar('2,5');
    expect(h.ediciones).toEqual([{ id: 'c1', cambios: { extra: { tope_captura_usd: 2.5 } }, version: 3 }]);
    expect(h.avisos[0].t).toBe('Tope de captura de la campaña: US$2,50');
    expect(h.avisos[0].o.que).toBe('tope de captura de Campaña sintética');
    expect(await h.avisos[0].o.deshacer()).toBe(true);
    expect(h.ediciones[1]).toEqual({ id: 'c1', cambios: { extra: { tope_captura_usd: null } }, version: 4 });
  });
  it('vacío lo quita (vuelve al general); fuera de rango no guarda y lo dice', async () => {
    c.tope_captura_usd = 3;
    await enviar('');
    expect(h.ediciones[0].cambios).toEqual({ extra: { tope_captura_usd: null } });
    expect(h.avisos[0].t).toBe('Tope de captura de la campaña: el general');
    h.ediciones.length = 0;
    await enviar('150');
    expect(h.ediciones).toEqual([]);
    expect(nodo('cvCapTopeMsg').textContent).toBe('Escribe un monto entre US$0 y US$100, o déjalo vacío para usar el general.');
  });
  it('si la base no lo guarda, no avisa', async () => {
    h.falla = true;
    await enviar('4');
    expect(h.avisos).toEqual([]);
    repintarCapturaCampana();
  });
});
