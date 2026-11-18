// La revisión previa del JSON (mejoras 2026-11-18, docs/formato-json.md): se detiene solo si falta lo esencial y
// cuenta como avisos lo que se carga pero probablemente está mal escrito. Fixtures sintéticos, sin datos reales.
import { describe, test, expect } from 'vitest';
import { revisar, textoBloqueos, lineasAvisos } from './revision.js';
import { mapear } from './mapeo.js';
import { crearFixture } from './fixtures/sintetico.js';
import { RED } from '../src/ui/redes.js';
import { readFileSync } from 'node:fs';

const cuenta = (extra = {}) => ({ red: 'INSTA', u: 'ana', link: 'https://example.com/ana', seg: 12000, er: 0.045, ...extra });
const persona = (extra = {}) => ({ id: 'p1', u: 'ana', seg: 12000, er: 0.045, cuentas: [cuenta()], ...extra });
const sinAvisos = { er_100: 0, seguidores_0: 0, numeros_texto: 0, fechas_raras: 0 };
const sinBloqueos = { personas_sin_id: 0, personas_sin_usuario: 0, cuentas_sin_red: 0, cuentas_red_desconocida: 0 };

describe('revisar: lo esencial (detiene la carga)', () => {
  test('un JSON bien escrito no tiene bloqueos ni avisos', () => {
    expect(revisar({ personas: [persona()] })).toEqual({ bloqueos: sinBloqueos, avisos: sinAvisos });
  });

  test('cuenta las personas sin id (también null o vacío) y sin usuario', () => {
    const { bloqueos } = revisar({ personas: [
      persona({ id: undefined }), persona({ id: null, u: 'beto' }), persona({ id: '  ', u: 'carla' }),
      persona({ id: 'p4', u: '' }), persona({ id: 'p5', u: '@' }), persona({ id: 'p6', u: undefined }),
    ] });
    expect(bloqueos).toMatchObject({ personas_sin_id: 3, personas_sin_usuario: 3 });
  });

  test('cuenta las cuentas sin red y las de una red que la base no acepta', () => {
    const { bloqueos } = revisar({ personas: [persona({ cuentas: [cuenta({ red: undefined }), cuenta({ red: '' }),
      cuenta({ red: 'instagram' }), cuenta({ red: 'TIK_TOK' })] })] });
    expect(bloqueos).toMatchObject({ cuentas_sin_red: 2, cuentas_red_desconocida: 1 });
  });

  test('las redes válidas son las de RED (ui/redes.js), las mismas que acepta la base', () => {
    const { bloqueos } = revisar({ personas: [persona({ cuentas: Object.keys(RED).map(red => cuenta({ red, u: `u_${red}` })) })] });
    expect(bloqueos.cuentas_red_desconocida).toBe(0);
  });

  test('textoBloqueos: null sin bloqueos; con bloqueos, solo conteos y dónde está el formato', () => {
    expect(textoBloqueos(sinBloqueos)).toBeNull();
    const t = textoBloqueos({ ...sinBloqueos, personas_sin_id: 2, personas_sin_usuario: 1, cuentas_sin_red: 1 });
    expect(t).toMatch(/2 personas sin id/);
    expect(t).toMatch(/1 persona sin usuario/);
    expect(t).toMatch(/1 cuenta sin red/);
    expect(t).toMatch(/docs\/formato-json\.md/);
    expect(t).toMatch(/No se escribió nada/);
  });
});

describe('revisar: avisos (se carga igual)', () => {
  test('un ER de 100 % o más en una persona o una cuenta (el ER va en fracción)', () => {
    const { avisos, bloqueos } = revisar({ personas: [persona({ er: 4, cuentas: [cuenta({ er: 1 })] }), persona({ id: 'p2', u: 'beto', er: 0.99 })] });
    expect(avisos.er_100).toBe(2);
    expect(bloqueos).toEqual(sinBloqueos);
  });

  test('0 seguidores, o sin el dato (se carga como 0), en una persona o una cuenta', () => {
    const { avisos } = revisar({ personas: [persona({ seg: 0, cuentas: [cuenta({ seg: undefined })] }), persona({ id: 'p2', u: 'beto' })] });
    expect(avisos.seguidores_0).toBe(2);
  });

  test('números escritos como texto, como "15.000": en personas, cuentas, piezas, campañas, hist y despachos', () => {
    const { avisos } = revisar({
      meta: { campanas: [{ id: 'c1', nombre: 'C', emv: '1.000' }], despachos: { filas: [{ archivo: 'a', hoja: 'h', bultos: '2' }] } },
      personas: [persona({ seg: '15.000', cuentas: [cuenta({ er: '4,5' })],
        top_posts: [{ link: 'https://example.com/p', impresiones: '12.000', fecha: '2026-08-10' }],
        hist: [{ c: 'C', imp: '3.000' }], contacto: { tarifa: '90.000' } })],
    });
    expect(avisos.numeros_texto).toBe(7);
  });

  test('fechas raras: las que no son AAAA-MM-DD o no existen, en piezas y en campañas; sin fecha no es raro', () => {
    const { avisos } = revisar({
      meta: { campanas: [{ id: 'c1', nombre: 'C', desde: '01/08/2026', hasta: '2026-08-31', carga: null }] },
      personas: [persona({ top_posts: [{ link: 'https://example.com/a', fecha: '2026-02-30' }, { link: 'https://example.com/b', fecha: 'ayer' },
        { link: 'https://example.com/c', fecha: '2026-08-10T12:00:00Z' }, { link: 'https://example.com/d' }] })],
    });
    expect(avisos.fechas_raras).toBe(3);
  });

  test('lineasAvisos: una línea por aviso con su conteo; nada si no hay avisos', () => {
    expect(lineasAvisos(sinAvisos)).toEqual([]);
    const l = lineasAvisos({ er_100: 72, seguidores_0: 1, numeros_texto: 3, fechas_raras: 2 }).join('\n');
    expect(l).toMatch(/Aviso: 72 ER de 100 % o más .*fracción/);
    expect(l).toMatch(/Aviso: 1 persona o cuenta con 0 seguidores/);
    expect(l).toMatch(/Aviso: 3 números escritos como texto .*"15\.000"/);
    expect(l).toMatch(/Aviso: 2 fechas raras/);
  });
});

describe('mapear usa la revisión', () => {
  test('se detiene si falta lo esencial, sin citar datos', () => {
    expect(() => mapear({ personas: [persona({ id: undefined, u: 'ana_secreta' })] })).toThrow(/1 persona sin id/);
    expect(() => mapear({ personas: [persona({ u: '' })] })).toThrow(/1 persona sin usuario/);
    expect(() => mapear({ personas: [persona({ cuentas: [cuenta({ red: null })] })] })).toThrow(/1 cuenta sin red/);
    try { mapear({ personas: [persona({ id: undefined, u: 'ana_secreta' })] }); } catch (e) { expect(e.message).not.toMatch(/ana/); }
  });

  test('una persona sin id ya no queda con id "undefined"', () => {
    expect(() => mapear({ personas: [persona({ id: undefined })] })).toThrow();
  });

  test('los avisos no detienen: la carga sale igual que antes y los avisos van con conteos', () => {
    const r = mapear({ personas: [persona({ er: 4, seg: '15.000' })] });
    expect(r.tablas.personas[0]).toMatchObject({ er: 4, seg: 0 });
    expect(r.avisos).toMatchObject({ er_100: 1, numeros_texto: 1 });
  });

  test('el fixture sintético no tiene bloqueos', () => {
    expect(revisar(crearFixture()).bloqueos).toEqual(sinBloqueos);
  });
});

describe('docs/formato-json.md', () => {
  const doc = readFileSync(new URL('../docs/formato-json.md', import.meta.url), 'utf8');
  const ejemplo = JSON.parse(doc.match(/```json\n([\s\S]*?)\n```/)[1]);

  test('el ejemplo mínimo se carga sin bloqueos ni avisos, con una fila en cada tabla que trae', () => {
    expect(revisar(ejemplo)).toEqual({ bloqueos: sinBloqueos, avisos: sinAvisos });
    const { tablas } = mapear(ejemplo);
    expect(Object.fromEntries(Object.entries(tablas).map(([n, f]) => [n, f.length]))).toEqual({
      personas: 1, cuentas: 1, contactos: 1, campanas: 1, campana_creadores: 1, piezas: 1, despachos: 1, config_equipo: 1 });
  });

  test('el ejemplo es sintético: solo example.com y datos FICTICIO', () => {
    expect(ejemplo.meta.sintetico).toBe(true);
    for (const url of JSON.stringify(ejemplo).match(/https?:\/\/[^"]+/g) || []) expect(url).toMatch(/^https:\/\/example\.com\//);
  });

  test('nombra las redes válidas y los avisos de la revisión', () => {
    for (const red of Object.keys(RED)) expect(doc).toContain(`\`${red}\``);
    expect(doc).toMatch(/fracción/);
    expect(doc).toMatch(/15\.000/);
  });
});
