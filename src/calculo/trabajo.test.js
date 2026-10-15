import { describe, it, expect } from 'vitest';
import { leerPaquete, migrarErV2, planImportar, resumenPlan, mismoBrief } from './trabajo.js';

// Un paquete de S11 sintético: la misma forma que arma "Exportar mis datos" (vistas/mas.js).
const paquete = (claves) => JSON.stringify({
  formato: 'radar-datos-locales', version: 1, exportado: '2026-10-01T12:00:00.000Z',
  claves: Object.fromEntries(Object.entries(claves).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])),
});

const vacio = () => ({
  ediciones: {}, ids: {}, personaIds: new Set(['ig:uno', 'ig:dos', 'tt:tres']), usuarios: new Set(['uno', 'dos', 'tres']),
  campanas: new Set(), propuestas: [], pers: {}, aud: {},
});

describe('leerPaquete', () => {
  it('lee cada tipo de trabajo del paquete', () => {
    const { trabajo, errores } = leerPaquete(paquete({
      radar_edits: { 'ig:uno': { nom: 'Nombre Ficticio', fecha: '1-10-2026' } },
      radar_manuales: [{ u: 'nueva', seg: '1200', red: 'INSTA' }],
      radar_campanas: [{ id: 'cli-camp', nombre: 'Camp' }],
      radar_propuestas: [{ cli: 'Cliente', camp: 'Camp', ids: ['ig:uno'], pres: 0, tramos: [] }],
      radar_pers: { 'ig:uno': ['Cercano'] },
      'radar_aud_ig:uno|INSTA': { edad_1: '10' },
      radar_er_v2: '1',
      radar_cfg: { er_tope: 0.3 },
    }));
    expect(errores).toEqual([]);
    expect(trabajo.ediciones).toEqual({ 'ig:uno': { nom: 'Nombre Ficticio' } });
    expect(trabajo.altas).toHaveLength(1);
    expect(trabajo.campanas).toHaveLength(1);
    expect(trabajo.propuestas).toHaveLength(1);
    expect(trabajo.pers).toEqual({ 'ig:uno': ['Cercano'] });
    expect(trabajo.aud).toEqual({ 'ig:uno|INSTA': { edad_1: '10' } });
  });

  it('rechaza lo que no es un paquete de "Exportar mis datos"', () => {
    expect(() => leerPaquete('no es json')).toThrow(/no es un archivo/i);
    expect(() => leerPaquete(JSON.stringify({ formato: 'otro', claves: {} }))).toThrow(/no es un archivo/i);
    expect(() => leerPaquete(JSON.stringify({ formato: 'radar-datos-locales', version: 9, claves: {} }))).toThrow(/versión/i);
  });

  it('una clave corrupta se avisa por su nombre y no rompe las demás', () => {
    const { trabajo, errores } = leerPaquete(paquete({ radar_campanas: '[{"id":', radar_pers: { 'ig:uno': ['Serio'] } }));
    expect(errores).toEqual(['radar_campanas']);
    expect(trabajo.campanas).toEqual([]);
    expect(trabajo.pers).toEqual({ 'ig:uno': ['Serio'] });
  });

  it('sin la marca radar_er_v2 aplica la regla de migración del engagement', () => {
    const { trabajo } = leerPaquete(paquete({
      radar_manuales: [{ u: 'a', er: '0.05' }],
      radar_edits: { 'ig:uno': { erpct: '0.8' } },
    }));
    expect(trabajo.altas[0].er).toBe('5');
    expect(trabajo.ediciones['ig:uno'].erpct).toBe('80');
  });

  it('con la marca radar_er_v2 no migra nada otra vez', () => {
    const { trabajo } = leerPaquete(paquete({ radar_manuales: [{ u: 'a', er: '0.05' }], radar_er_v2: '1' }));
    expect(trabajo.altas[0].er).toBe('0.05');
  });
});

describe('migrarErV2', () => {
  it('solo convierte lo que tiene la forma del campo numérico viejo', () => {
    const t = migrarErV2({ altas: [{ er: '0.05' }, { er: '4,5' }, { er: '3%' }, { er: '' }, { er: 'abc' }, { er: '12' }],
      ediciones: { x: { erpct: '1e-2' } } });
    expect(t.altas.map(m => m.er)).toEqual(['5', '4,5', '3%', '', 'abc', '12']);
    expect(t.ediciones.x.erpct).toBe('1');
  });
  // Los casos de los E2E de S3 (I3) que probaban la migración al cargar: desde S19 corre al importar.
  // Lo que guardaba el campo numérico viejo y el % que el equipo veía con eso; "0.07" por 100 da
  // 7.000000000000001 en coma flotante y tiene que quedar en 7.
  it('reescribe lo viejo como el % que se veía, sin ruido de coma flotante', () => {
    const viejos = ['0.05', '0.045', '4.567', '1', '0.8', '0.008', '0.07'];
    const t = migrarErV2({ altas: viejos.map(er => ({ er })),
      ediciones: Object.fromEntries(viejos.map((er, i) => ['man:x' + i, { erpct: er }])) });
    const pct = ['5', '4.5', '4.567', '100', '80', '0.8', '7'];
    expect(t.altas.map(m => m.er)).toEqual(pct);
    expect(Object.values(t.ediciones).map(e => e.erpct)).toEqual(pct);
  });
  it('lo ya escrito con coma o con % no se toca, y migrar lo migrado no lo multiplica otra vez', () => {
    expect(migrarErV2({ altas: [{ er: '0,8' }, { er: '4,5 %' }, { er: '0.8%' }] }).altas.map(m => m.er))
      .toEqual(['0,8', '4,5 %', '0.8%']);
    const { trabajo } = leerPaquete(paquete({ radar_manuales: [{ u: 'a', er: '0.008' }], radar_er_v2: '1' }));
    expect(trabajo.altas[0].er).toBe('0.008');
  });
  it('no cambia el objeto que recibe', () => {
    const orig = { altas: [{ er: '0.05' }], ediciones: {} };
    migrarErV2(orig);
    expect(orig.altas[0].er).toBe('0.05');
  });
});

describe('planImportar', () => {
  const trabajo = () => leerPaquete(paquete({
    radar_edits: { 'ig:uno': { nom: 'Nombre Ficticio', seg: '1500' }, 'ig:viejo': { comuna: 'Comuna Ficticia' },
      'ig:nadie': { nom: 'x' } },
    radar_manuales: [{ u: '@Nueva', seg: '1200', red: 'INSTA' }, { u: 'UNO', seg: '10' }],
    radar_campanas: [{ id: 'cli-camp', nombre: 'Camp' }],
    radar_propuestas: [{ cli: 'Cliente', camp: 'Camp', ids: ['ig:uno', 'ig:viejo'], pres: 0, tramos: ['Micro'],
      fecha: '1-10-2026' }],
    radar_pers: { 'ig:uno': ['Cercano'] },
    'radar_aud_ig:uno|INSTA': { edad_1: '10' },
    radar_er_v2: '1',
  })).trabajo;
  const existente = () => ({ ...vacio(), ids: { 'ig:viejo': 'ig:dos' } });

  it('arma una fila por campo editado, con el id vigente de las personas fundidas', () => {
    const plan = planImportar(trabajo(), existente());
    expect(plan.ediciones).toEqual([
      { persona_id: 'ig:uno', campo: 'nom', valor: 'Nombre Ficticio' },
      { persona_id: 'ig:uno', campo: 'seg', valor: '1500' },
      { persona_id: 'ig:dos', campo: 'comuna', valor: 'Comuna Ficticia' },
    ]);
    expect(plan.sinPersona).toBe(1);   // ig:nadie no está en la base
  });

  it('un alta cuyo usuario ya existe, con otras mayúsculas o con @, cuenta como repetida', () => {
    const plan = planImportar(trabajo(), existente());
    expect(plan.altas.map(m => m.u)).toEqual(['Nueva']);
    expect(plan.repetidos.altas).toBe(1);
  });

  it('las ediciones de un alta que entra en la misma importación sí se importan', () => {
    const t = leerPaquete(paquete({ radar_manuales: [{ u: 'nueva', seg: '1' }], radar_edits: { 'man:nueva': { nom: 'N' } },
      radar_er_v2: '1' })).trabajo;
    const plan = planImportar(t, vacio());
    expect(plan.ediciones).toEqual([{ persona_id: 'man:nueva', campo: 'nom', valor: 'N' }]);
  });

  it('la propuesta pasa con su brief y la selección con los ids vigentes', () => {
    const plan = planImportar(trabajo(), existente());
    expect(plan.propuestas).toEqual([{
      nombre: 'Cliente · Camp',
      brief: { cli: 'Cliente', camp: 'Camp', pres: 0, tramos: ['Micro'] },
      seleccion: ['ig:uno', 'ig:dos'],
    }]);
  });

  it('personalidad y audiencia van con el id vigente', () => {
    const plan = planImportar(trabajo(), existente());
    expect(plan.pers).toEqual([{ persona_id: 'ig:uno', personalidad: ['Cercano'] }]);
    expect(plan.aud).toEqual([{ persona_id: 'ig:uno', red: 'INSTA', audiencia_manual: { edad_1: '10' } }]);
  });

  it('la personalidad se suma a la que ya hay, sin repetir', () => {
    const plan = planImportar(trabajo(), { ...existente(), pers: { 'ig:uno': ['Serio'] } });
    expect(plan.pers).toEqual([{ persona_id: 'ig:uno', personalidad: ['Serio', 'Cercano'] }]);
  });

  it('una segunda importación de lo mismo no trae nada nuevo', () => {
    const t = trabajo();
    const ya = {
      ...existente(),
      ediciones: { 'ig:uno': { nom: 'Nombre Ficticio', seg: '1500' }, 'ig:dos': { comuna: 'Comuna Ficticia' } },
      personaIds: new Set([...existente().personaIds, 'man:Nueva']),
      usuarios: new Set([...existente().usuarios, 'nueva']),
      campanas: new Set(['cli-camp']),
      propuestas: [{ brief: { tramos: ['Micro'], pres: 0, camp: 'Camp', cli: 'Cliente' }, seleccion: ['ig:uno', 'ig:dos'] }],
      pers: { 'ig:uno': ['Cercano'] },
      aud: { 'ig:uno|INSTA': { edad_1: '10' } },
    };
    const plan = planImportar(t, ya);
    expect(plan.altas).toEqual([]);
    expect(plan.ediciones).toEqual([]);
    expect(plan.campanas).toEqual([]);
    expect(plan.propuestas).toEqual([]);
    expect(plan.pers).toEqual([]);
    expect(plan.aud).toEqual([]);
    expect(plan.repetidos).toEqual({ altas: 2, ediciones: 3, campanas: 1, propuestas: 1, pers: 1, aud: 1 });
  });

  it('una audiencia que el equipo ya cargó distinta no se pisa: cuenta como ya existente', () => {
    const plan = planImportar(trabajo(), { ...existente(), aud: { 'ig:uno|INSTA': { edad_1: '99' } } });
    expect(plan.aud).toEqual([]);
    expect(plan.repetidos.aud).toBe(1);
  });
});

describe('resumenPlan', () => {
  it('dice cuánto entra de cada tipo, como la vista previa', () => {
    expect(resumenPlan({ ediciones: [{ persona_id: 'a' }, { persona_id: 'a' }, { persona_id: 'b' }],
      altas: [{}], campanas: [{}, {}], propuestas: [], pers: [], aud: [] }))
      .toBe('2 ediciones, 1 alta, 2 campañas, 0 propuestas');
  });
});

describe('mismoBrief', () => {
  it('no depende del orden de las claves', () => {
    expect(mismoBrief({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })).toBe(true);
    expect(mismoBrief({ a: 1 }, { a: 2 })).toBe(false);
  });
});
