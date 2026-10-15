// El adaptador de S18, con la vuelta completa sobre el fixture SINTÉTICO del importador:
// JSON → filas de la base (importador/mapeo.js) → adaptar → las mismas personas que armaba el Radar.
// Las aserciones comparan estructuras sintéticas y conteos: si fallan, el log no muestra datos reales.
import { describe, test, expect } from 'vitest';
import { crearFixture } from '../../importador/fixtures/sintetico.js';
import { mapear } from '../../importador/mapeo.js';
import { agruparPersonas } from '../calculo/personas.js';
import { adaptar } from './adaptador.js';

// Lo que la base no distingue: null y "no está" son lo mismo, y hist/top_posts vacíos también.
const normal = v => {
  if (Array.isArray(v)) return v.map(normal);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === null || x === undefined) continue;
      if ((k === 'hist' || k === 'top_posts') && Array.isArray(x) && !x.length) continue;
      o[k] = normal(x);
    }
    return o;
  }
  return v;
};

// Las filas como las devuelve PostgREST: con las columnas que pone la base y que el importador no escribe.
const comoBase = tablas => ({
  ...tablas,
  personas: tablas.personas.map(f => ({ ...f, personalidad: [], foto: null, version: 1, updated_at: '2026-10-02T10:00:00+00:00' })),
  cuentas: tablas.cuentas.map((f, i) => ({ id: i + 1, ...f, audiencia_manual: {} })),
  piezas: tablas.piezas.map((f, i) => ({ id: i + 1, campana_id: null, ...f })),
  despachos: tablas.despachos.map((f, i) => ({ id: i + 1, fecha: null, ...f })),
});

const fixture = crearFixture();
const { tablas } = mapear(fixture);
const { meta, personas } = adaptar(comoBase(tablas));

describe('adaptar: las personas', () => {
  test('vuelven las mismas personas que el Radar armaba con el JSON (fusionadas)', () => {
    const antes = agruparPersonas(crearFixture().personas);
    expect(personas.length).toBe(antes.length);
    const porId = new Map(personas.map(p => [p.id, p]));
    const distintas = antes.filter(p => !porId.has(p.id) || !isEqual(normal(porId.get(p.id)), normal(p)));
    expect(distintas.map(p => p.id)).toEqual([]);
  });

  test('todas traen contacto, iniciales, redes y la etiqueta del tramo, aunque la base no los tenga', () => {
    const minimas = adaptar({
      personas: [{ id: 'x:1', usuario: 'Prueba_uno', nombre: null, tramo: 'Micro', seg: 20000, er: null,
        comuna: null, nicho: null, origen: 'manual', extra: {} }],
      cuentas: [{ persona_id: 'x:1', red: 'INSTA', usuario: 'prueba_uno', link: null, seg: 20000, er: '0.031',
        tramo: 'Micro', audiencia: {}, extra: {} }],
      contactos: [], campanas: [], campana_creadores: [], piezas: [], despachos: [], config_equipo: [],
    }).personas[0];
    expect(minimas.contacto).toEqual({});
    expect(minimas.ini).toBe('PR');
    expect(minimas.redes).toEqual(['INSTA']);
    expect(minimas.tramo_lbl).toBe('MICRO-INFLUENCER');
    expect('er' in minimas).toBe(false);
    expect(minimas.cuentas[0].er).toBe(0.031);   // numeric que llega como texto → número
  });

  test('la participación en campañas vuelve a `hist` con el nombre de la campaña', () => {
    const conHist = personas.filter(p => p.hist?.length);
    expect(conHist.length).toBe(40);
    expect(conHist.every(p => p.hist.every(h => h.c === 'Campaña Sintética Uno' && (h.act === 0 || h.act === 1)))).toBe(true);
  });
});

describe('adaptar: meta', () => {
  test('las campañas y el benchmark vuelven tal cual', () => {
    expect(normal(meta.campanas)).toEqual(normal(fixture.meta.campanas));
    expect(meta.bench).toEqual(fixture.meta.bench);
  });

  test('los despachos vuelven con los mismos agregados que traía el JSON', () => {
    const d = fixture.meta.despachos;
    expect(meta.despachos.n).toBe(d.n);
    expect(meta.despachos.bultos).toBe(d.bultos);
    expect(meta.despachos.cruzados).toBe(d.cruzados);
    expect(meta.despachos.rut_malos).toBe(d.rut_malos);
    expect(meta.despachos.por_comuna).toEqual(d.por_comuna);
    expect(meta.despachos.por_planilla).toEqual(d.por_planilla);
    expect(meta.despachos.por_producto).toEqual(d.por_producto);
    expect(meta.despachos.archivos).toEqual(d.archivos);
    expect(normal(meta.despachos.filas.map(f => { const c = { ...f }; delete c.persona_id; return c; }))).toEqual(normal(d.filas));
  });

  test('el universo de Estadística tiene una entrada por pieza medida', () => {
    expect(meta.universo.length).toBe(fixture.meta.universo.length);
    expect(meta.universo.every(x => x.followers > 0 && x.impresiones > 0)).toBe(true);
    expect(meta.eficiencia_red.reduce((a, x) => a + x.piezas, 0)).toBe(meta.universo.length);
  });

  test('la eficiencia por tramo sale de la campaña base del benchmark', () => {
    expect(meta.eficiencia.reduce((a, x) => a + x.invitados, 0)).toBe(40);
    expect(meta.eficiencia.every(x => x.publicaron <= x.invitados)).toBe(true);
    expect(meta.sin_publicar).toBe(tablas.campana_creadores.filter(f => !f.publico).length);
  });

  test('las fuentes son los archivos de las campañas y de los despachos', () => {
    expect(meta.fuentes.map(f => f.archivo)).toEqual([
      ...fixture.meta.campanas.map(c => c.archivo), ...fixture.meta.despachos.archivos]);
    expect(meta.generado).toBe('2026-10-02');
  });
});

// toEqual sin depender del orden de las claves, devolviendo booleano.
function isEqual(a, b) {
  try { expect(a).toEqual(b); return true; } catch { return false; }
}
