// El adaptador de S18, con la vuelta completa sobre el fixture SINTÉTICO del importador:
// JSON → filas de la base (importador/mapeo.js) → adaptar → las mismas personas que armaba el Radar.
// Las aserciones comparan estructuras sintéticas y conteos: si fallan, el log no muestra datos reales.
import { describe, test, expect } from 'vitest';
import { crearFixture } from '../../importador/fixtures/sintetico.js';
import { mapear } from '../../importador/mapeo.js';
import { agruparPersonas, personaDeCuenta } from '../calculo/personas.js';
import { campanaDeFila, adaptar, adaptarVivo, contactoDe, banderasDe } from './adaptador.js';

// Lo que la base no distingue: null y "no está" son lo mismo, y hist/top_posts vacíos también.
const normal = v => {
  if (Array.isArray(v)) return v.map(normal);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === null || x === undefined) continue;
      if (k === 'cid') continue;   // el id de la campaña en `hist`: el JSON no lo traía
      if (k === 'persona_id') continue;   // la fila de cada cuenta (revisión 2026-11-16, #3): el JSON no lo traía
      if (k === 'texto') continue;   // S94: lo que el importador saca del texto de cada post (extra.texto): el JSON no lo traía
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
    expect('er' in minimas).toBe(false);
    expect(minimas.cuentas[0].er).toBe(0.031);   // numeric que llega como texto → número
  });

  test('la participación en campañas vuelve a `hist` con el nombre de la campaña', () => {
    const conHist = personas.filter(p => p.hist?.length);
    expect(conHist.length).toBe(40);
    expect(conHist.every(p => p.hist.every(h => h.c === 'Campaña Sintética Uno' && (h.act === 0 || h.act === 1)))).toBe(true);
  });

  /** Una sola persona sintética, sin cuentas ni contacto; cada test pone sus campañas y piezas. */
  const conUna = tablas => adaptar({ personas: [{ id: 'x:1', usuario: 'prueba_uno', nombre: null, tramo: 'Micro', seg: 1,
    er: null, comuna: null, nicho: null, origen: 'manual', extra: {} }], cuentas: [], contactos: [], piezas: [], despachos: [],
    config_equipo: [], campana_creadores: [], ...tablas });

  test('cada participación guarda el id de su campaña (`cid`): dos campañas con el mismo nombre no se confunden', () => {
    const { personas: ps } = conUna({
      campanas: [{ id: 'c-nav-1', nombre: 'Navidad', tipo: 'campana', cliente: 'Cliente X', origen: 'radar', extra: {} },
        { id: 'c-nav-2', nombre: 'Navidad', tipo: 'campana', cliente: 'Cliente X', origen: 'radar', extra: {} }],
      campana_creadores: [{ campana_id: 'c-nav-1', persona_id: 'x:1', piezas: 1, activado: false, extra: { estado: 'publico' } },
        { campana_id: 'c-nav-2', persona_id: 'x:1', piezas: 2, activado: false, extra: {} }],
    });
    expect(ps[0].hist.map(h => [h.cid, h.c, h.estado ?? null])).toEqual([['c-nav-1', 'Navidad', 'publico'], ['c-nav-2', 'Navidad', null]]);
  });

  test('S84: el responsable del creador en la campaña va en su participación (`resp`), solo si tiene', () => {
    const { personas: ps } = conUna({
      campanas: [{ id: 'c-1', nombre: 'Uno', tipo: 'campana', origen: 'radar', extra: {} },
        { id: 'c-2', nombre: 'Dos', tipo: 'campana', origen: 'radar', extra: {} }],
      campana_creadores: [{ campana_id: 'c-1', persona_id: 'x:1', piezas: 1, activado: false, extra: {}, responsable: 'u-ana' },
        { campana_id: 'c-2', persona_id: 'x:1', piezas: 1, activado: false, extra: {}, responsable: null }],
    });
    expect(ps[0].hist.map(h => h.resp ?? null)).toEqual(['u-ana', null]);
    expect('resp' in ps[0].hist[1]).toBe(false);
  });

  test('S58: cada pieza guarda el id de su campaña (`cid`), para sumarla al cliente de esa campaña', () => {
    const { personas: ps } = conUna({
      campanas: [{ id: 'c-1', nombre: 'Uno', tipo: 'campana', cliente: 'Cliente X', origen: 'import', extra: {} }],
      piezas: [{ id: 1, persona_id: 'x:1', campana_id: 'c-1', red: 'INSTA', er: '0.05', extra: {} },
        { id: 2, persona_id: 'x:1', campana_id: null, red: 'INSTA', er: null, extra: {} }],
    });
    expect(ps[0].top_posts.map(t => t.cid)).toEqual(['c-1', null]);
  });
});

describe('adaptar: meta', () => {
  test('S88: un despacho con fecha la conserva (Mi día); sin fecha, no agrega la llave', () => {
    const d = adaptar({ ...comoBase(tablas), despachos: [
      { id: 1, persona_id: 'x1', archivo: 'a.xlsx', hoja: 'H', fecha: '2026-11-03', extra: {} },
      { id: 2, persona_id: 'x2', archivo: 'a.xlsx', hoja: 'H', fecha: null, extra: {} }] }).meta.despachos.filas;
    expect(d[0].fecha).toBe('2026-11-03');
    expect('fecha' in d[1]).toBe(false);
  });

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
    expect(meta.despachos.por_producto).toEqual(d.por_producto);
    expect(meta.despachos.archivos).toEqual(d.archivos);
    // 2026-11-18: el teléfono de quien recibe no se carga ni se muestra (datos/cargar.js): no queda en memoria.
    const sinTelefono = d.filas.map(f => { const c = { ...f }; delete c.telefono; return c; });
    expect(normal(meta.despachos.filas.map(f => { const c = { ...f }; delete c.persona_id; return c; }))).toEqual(normal(sinTelefono));
  });

  test('las filas de Despacho no traen el teléfono aunque la fila lo tenga (2026-11-18)', () => {
    expect(tablas.despachos.some(f => f.telefono)).toBe(true);   // el fixture sí lo trae
    expect(meta.despachos.filas.some(f => 'telefono' in f)).toBe(false);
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

// S19: el trabajo del equipo llega de la base y vuelve con la forma que usan las vistas.
describe('adaptar: el trabajo del equipo (S19)', () => {
  const A = '5eed0000-0000-4000-8000-00000000000a', B = '5eed0000-0000-4000-8000-00000000000b';
  const base = comoBase(tablas);
  const id = base.personas[0].id;
  const red = base.cuentas.find(c => c.persona_id === id).red;
  const filas = {
    ...base,
    personas: [
      ...base.personas.map((f, i) => (i === 0 ? { ...f, personalidad: ['Cercano', 'Serio'] } : f)),
      { id: 'man:alta_ficticia', usuario: 'alta_ficticia', nombre: null, tramo: 'Nano', seg: 10, er: null, comuna: null,
        nicho: null, origen: 'manual', personalidad: [], extra: {}, created_by: A,
        updated_at: '2026-10-03T10:00:00+00:00' },
    ],
    cuentas: base.cuentas.map(c => (c.persona_id === id && c.red === red ? { ...c, audiencia_manual: { edad_1: '10' } } : c)),
    campanas: [...base.campanas, { id: 'radar-camp', nombre: 'Del Radar', tipo: 'campana', origen: 'radar', version: 2,
      updated_at: '2026-10-04T10:00:00+00:00', created_by: A, updated_by: B, extra: {} }],
    propuestas: [{ id: 7, owner: A, nombre: 'P', estado: 'borrador', brief: { cli: 'C' }, seleccion: [id], version: 3,
      updated_at: '2026-10-05T10:00:00+00:00', updated_by: B }],
    ediciones: [
      { id: 1, persona_id: id, campo: 'nom', valor: 'Uno', autor: A, creado: '2026-10-01T10:00:00+00:00' },
      { id: 2, persona_id: id, campo: 'nom', valor: 'Dos', autor: B, creado: '2026-10-02T10:00:00+00:00' },
      { id: 3, persona_id: id, campo: 'comuna', valor: 'C', autor: A, creado: '2026-10-02T09:00:00+00:00' },
      { id: 4, persona_id: id, campo: 'comuna', valor: null, autor: B, creado: '2026-10-02T11:00:00+00:00' },
    ],
  };
  const r = adaptar(filas);

  test('la edición vigente de cada campo es la última; null la borra', () => {
    expect(r.trabajo.ediciones[id]).toEqual({ nom: 'Dos' });
  });
  test('cada plantilla editada sabe quién la tocó por última vez y cuándo', () => {
    expect(r.trabajo.firmas[id]).toEqual({ autor: B, fecha: '2026-10-02T11:00:00+00:00' });
  });
  test('la personalidad y la audiencia manual salen por persona y por cuenta', () => {
    expect(r.trabajo.pers[id]).toEqual(['Cercano', 'Serio']);
    expect(r.trabajo.aud[id + '|' + red]).toEqual({ edad_1: '10' });
    expect(Object.keys(r.trabajo.aud)).toHaveLength(1);
  });
  test('las campañas armadas en el Radar van aparte de las cargadas', () => {
    expect(r.meta.campanas.some(c => c.id === 'radar-camp')).toBe(false);
    expect(r.trabajo.campanas).toEqual([expect.objectContaining({ id: 'radar-camp', nombre: 'Del Radar', version: 2,
      updated_by: B, updated_at: '2026-10-04T10:00:00+00:00' })]);
  });
  test('las propuestas llegan con su versión, para guardar sin pisar', () => {
    expect(r.trabajo.propuestas).toEqual([expect.objectContaining({ id: 7, version: 3, seleccion: [id], updated_by: B })]);
  });
  test('un alta manual vuelve marcada como manual', () => {
    expect(r.personas.find(p => p.id === 'man:alta_ficticia')).toEqual(expect.objectContaining({ manual: 1 }));
  });
  test('sin las tablas de trabajo el adaptador no falla', () => {
    expect(adaptar(base).trabajo).toEqual({ ediciones: {}, firmas: {}, pers: {}, aud: {}, campanas: [], propuestas: [],
      responsables: [], plan: [], recordatorios: [], favoritos: [], avisos: [] });
  });
  test('S81: los responsables llegan como filas (copias), para saber quién está a cargo de qué', () => {
    const fila = { id: 5, campana_id: 'radar-camp', propuesta_id: null, user_id: B, agregado_por: A, created_at: '2026-11-16T10:00:00+00:00' };
    const t = adaptar({ ...filas, responsables: [fila] }).trabajo;
    expect(t.responsables).toEqual([fila]);
    expect(t.responsables[0]).not.toBe(fila);
  });
  test('S87: las piezas comprometidas llegan como filas (copias) en trabajo.plan', () => {
    const fila = { id: 9, campana_id: 'radar-camp', persona_id: id, red: 'INSTA', formato: 'Reel', fecha: '2027-03-10',
      estado: 'pendiente', pieza_id: null, orden: 0, created_by: A, updated_by: A, updated_at: '2026-11-18T10:00:00+00:00' };
    const t = adaptar({ ...filas, piezas_plan: [fila] }).trabajo;
    expect(t.plan).toEqual([fila]);
    expect(t.plan[0]).not.toBe(fila);
  });
  test('S89: los recordatorios llegan como filas (copias) en trabajo.recordatorios', () => {
    const fila = { id: 3, owner: A, persona_id: id, campana_id: null, propuesta_id: null, texto: 'Escribirle',
      para: '2026-11-19T12:00:00+00:00', pospuesto: 1, hecho_en: null, updated_at: '2026-11-18T10:00:00+00:00' };
    const t = adaptar({ ...filas, recordatorios: [fila] }).trabajo;
    expect(t.recordatorios).toEqual([fila]);
    expect(t.recordatorios[0]).not.toBe(fila);
  });
});

describe('adaptar: los favoritos (S91)', () => {
  test('llegan como filas (copias) en trabajo.favoritos', () => {
    const fila = { owner: 'u-a', tipo: 'campana', ref: 'c1', orden: 2 };
    const t = adaptar({ ...comoBase(tablas), favoritos: [fila] }).trabajo;
    expect(t.favoritos).toEqual([fila]);
    expect(t.favoritos[0]).not.toBe(fila);
  });
});

describe('adaptar: los avisos (S92)', () => {
  test('llegan como filas (copias) en trabajo.avisos', () => {
    const fila = { id: 4, para: 'u-a', tipo: 'mencion', de: 'u-b', persona_id: 'p1', nota_id: 2, detalle: { n: 1 },
      leido_en: null, archivado_en: null, creado: '2026-11-19T10:00:00+00:00' };
    const t = adaptar({ ...comoBase(tablas), avisos: [fila] }).trabajo;
    expect(t.avisos).toEqual([fila]);
    expect(t.avisos[0]).not.toBe(fila);
  });
});

describe('adaptar: la foto (S21)', () => {
  const con = (foto, ediciones = []) => {
    const base = comoBase(tablas);
    const id = base.personas[0].id;
    base.personas[0] = { ...base.personas[0], foto };
    return { id, salida: adaptar({ ...base, ediciones: ediciones.map((e, i) => ({ id: i + 1, persona_id: id, campo: 'foto', autor: null, creado: '2026-10-02T10:00:00+00:00', ...e })) }) };
  };
  test('la ruta de Storage llega como p.foto, y sin foto la clave no está', () => {
    const { id, salida } = con(`personas/${comoBase(tablas).personas[0].id}.webp`);
    expect(salida.personas.find(p => p.id === id).foto).toBe(`personas/${id}.webp`);
    expect(salida.personas.filter(p => p.foto)).toHaveLength(1);
  });
  test('una foto en base64 de las ediciones de antes se sigue mostrando, y la de Storage manda', () => {
    const data = 'data:image/webp;base64,AAAA';
    const sola = con(null, [{ valor: data }]);
    expect(sola.salida.personas.find(p => p.id === sola.id).foto).toBe(data);
    const ambas = con('personas/x.webp', [{ valor: data }]);
    expect(ambas.salida.personas.find(p => p.id === ambas.id).foto).toBe('personas/x.webp');
  });
});

describe('adaptar: la configuración del equipo (S20)', () => {
  const vacia = { personas: [], cuentas: [], contactos: [], campanas: [], campana_creadores: [], piezas: [], despachos: [] };

  test('trae los valores, las fórmulas, las noticias, el equipo y la versión de config_equipo', () => {
    const { config } = adaptar({ ...vacia, config_equipo: [{ bench: {}, cfg: { er_tope: 0.3 }, formulas: { emv: 'impresiones * 2' },
      noticias: [{ tipo: 'dato', tit: 'Una noticia' }], equipo: [{ n: 'Perfil', rol: 'Hace algo', acceso: 'Total' }], version: 7 }] });
    expect(config).toEqual({ cfg: { er_tope: 0.3 }, formulas: { emv: 'impresiones * 2' },
      noticias: [{ tipo: 'dato', tit: 'Una noticia' }], equipo: [{ n: 'Perfil', rol: 'Hace algo', acceso: 'Total' }], version: 7 });
  });

  test('sin fila, o con columnas que no tienen la forma esperada, quedan vacías', () => {
    expect(adaptar({ ...vacia, config_equipo: [] }).config).toEqual({ cfg: {}, formulas: {}, noticias: [], equipo: [], version: null });
    expect(adaptar({ ...vacia, config_equipo: [{ cfg: [], formulas: 'x', noticias: {}, equipo: null, version: 2 }] }).config)
      .toEqual({ cfg: {}, formulas: {}, noticias: [], equipo: [], version: 2 });
  });
});

// S68: una campaña guardada (editar o archivar) vuelve a la forma de las campañas en memoria, como en la carga.
describe('campanaDeFila', () => {
  test('columnas, extra encima, versión, firma y si está archivada', () => {
    const c = campanaDeFila({ id: 'c68', nombre: 'Campaña S68', tipo: 'campana', cliente: 'Marca', desde: '2026-11-01',
      hasta: '2026-11-30', redes: 'Instagram', origen: 'radar', extra: { dos: ['Sí'], formatos: ['Reel'] }, version: 4,
      updated_at: '2026-11-09T10:00:00Z', created_by: 'u1', updated_by: 'u2', archivada_en: '2026-11-09T11:00:00Z' });
    expect(c).toMatchObject({ id: 'c68', nombre: 'Campaña S68', cliente: 'Marca', desde: '2026-11-01', dos: ['Sí'],
      formatos: ['Reel'], version: 4, updated_at: '2026-11-09T10:00:00Z', created_by: 'u1', updated_by: 'u2',
      archivada_en: '2026-11-09T11:00:00Z' });
  });
  test('sin archivar ni versión: null y 1', () => {
    expect(campanaDeFila({ id: 'x', nombre: 'X', tipo: 'campana', extra: {} })).toMatchObject({ archivada_en: null, version: 1 });
  });
});

// Revisión de código 2026-11-16, #3: la audiencia manual y la corrección del usuario de la red que no es de la plantilla
// base de un creador fundido fallaban con "La base no te dejó guardar" (se buscaba la cuenta con el id de la base) y el
// análisis que ya existía para esa cuenta no se veía. Cada cuenta trae su `persona_id`.
describe('creador fundido: cada cuenta sabe de qué fila de personas es', () => {
  const persona = (id, usuario, seg) => ({ id, usuario, nombre: null, tramo: null, seg, er: null, comuna: null, nicho: null,
    origen: 'import', extra: {} });
  const cuenta = (persona_id, red, seg, audiencia_manual = {}) => ({ persona_id, red, usuario: 'ana_fundida', link: null,
    seg, er: null, tramo: null, audiencia: {}, audiencia_manual, extra: {} });
  const filas = {
    personas: [persona('m1', 'ana_fundida', 150000), persona('m2', 'Ana_Fundida', 900000)],
    cuentas: [cuenta('m1', 'INSTA', 150000), cuenta('m2', 'TIK_TOK', 900000, { mujeres: '60' })],
    contactos: [], campanas: [], campana_creadores: [], piezas: [], despachos: [], config_equipo: [],
  };
  test('cuentaDe conserva la persona_id de la fila', () => {
    const { personas } = adaptar(filas);
    expect(personas.map(p => p.cuentas.map(c => c.persona_id))).toEqual([['m1'], ['m2']]);
  });
  test('ya fundido, el análisis de la cuenta de TikTok se busca y se guarda en la fila m2, donde está', () => {
    const { personas, trabajo } = adaptar(filas);
    const [p] = agruparPersonas(personas);
    expect(p.id).toBe('m1');   // la base es la de menor id (C3, S108), no la de más seguidores
    const tt = p.cuentas.find(c => c.red === 'TIK_TOK');
    const clave = personaDeCuenta(p, tt) + '|' + tt.red;
    expect(clave).toBe('m2|TIK_TOK');
    expect(trabajo.aud[clave]).toEqual({ mujeres: '60' });
  });
});

// 2026-11-17: un cambio en vivo de campañas, participaciones, propuestas o responsables ya no rearma las 6.504
// personas: adaptarVivo trae solo lo que cambia, y tiene que ser lo mismo que armaría adaptar con esas filas.
describe('adaptarVivo: lo que cambia con un cambio en vivo, igual que adaptar', () => {
  const base = comoBase(tablas);
  const filas = {
    ...base,
    campanas: [...base.campanas, { id: 'c-radar', nombre: 'Del Radar', tipo: 'campana', cliente: 'Cliente Ficticio', origen: 'radar',
      version: 2, updated_at: '2026-11-10T00:00:00Z', created_by: 'u-otro', updated_by: 'u-otro', extra: {} }],
    campana_creadores: [...base.campana_creadores,
      { campana_id: 'c-radar', persona_id: base.personas[0].id, piezas: 1, activado: false, publico: false, extra: { estado: 'invitado' } },
      { campana_id: 'no-esta', persona_id: base.personas[1].id, piezas: 1, activado: false, publico: false, extra: {} }],
    propuestas: [{ id: 7, owner: 'u-otro', nombre: 'Propuesta ficticia', estado: 'borrador', brief: {}, seleccion: [], version: 3 }],
    responsables: [{ id: 1, campana_id: 'c-radar', propuesta_id: null, user_id: 'u-otro', agregado_por: 'u-otro' }],
  };
  const completo = adaptar(filas);
  const conHist = [...new Set(filas.campana_creadores.map(f => f.persona_id))];
  const sinHist = filas.personas.find(f => !conHist.includes(f.id)).id;

  test('el historial de cada persona pedida es el que arma adaptar (vacío si no tiene)', () => {
    const ids = [...conHist.slice(0, 6), sinHist];
    const v = adaptarVivo(filas, { tablas: ['campana_creadores'], ids });
    expect(v.hist.size).toBe(ids.length);
    ids.forEach(id => expect(v.hist.get(String(id))).toEqual(completo.personas.find(p => p.id === id).hist || []));
    // la participación de una campaña que no está en memoria no entra, como en adaptar
    expect(v.hist.get(String(filas.personas[1].id)).some(h => h.cid === 'no-esta')).toBe(false);
  });
  test('lo de meta que sale de las campañas es lo que arma adaptar', () => {
    const v = adaptarVivo(filas, { tablas: ['campanas'], ids: [] });
    ['campanas', 'eficiencia', 'sin_publicar', 'fuentes', 'generado'].forEach(k => expect(v.meta[k]).toEqual(completo.meta[k]));
    expect(v.meta.eficiencia.length).toBeGreaterThan(0);
  });
  test('el trabajo (campañas del Radar, propuestas y responsables) es el que arma adaptar', () => {
    const v = adaptarVivo(filas, { tablas: ['propuestas'], ids: [] });
    ['campanas', 'propuestas', 'responsables'].forEach(k => expect(v.trabajo[k]).toEqual(completo.trabajo[k]));
  });
  test('propuestas y responsables no traen historial ni meta: las personas y meta no cambian', () => {
    const v = adaptarVivo(filas, { tablas: ['propuestas', 'responsables'] });
    expect(v.hist.size).toBe(0);
    expect(v.meta).toBeNull();
  });
  test('dice que es un cambio en vivo y de qué tablas', () => {
    const v = adaptarVivo(filas, { tablas: ['campanas', 'campana_creadores'], ids: new Set(['x']) });
    expect(v.vivo).toBe(true);
    expect(v.tablas).toEqual(['campanas', 'campana_creadores']);
  });
});

describe('S112 (SEG-1): contactoDe no pone extra.corregido en el contacto', () => {
  test('la marca del importador queda en la base; el contacto trae lo de la planilla y los datos', async () => {
    const { contactoDe } = await import('./adaptador.js');
    expect(contactoDe({ persona_id: 'p1', telefono: 'tel', extra: { nota_equipo: 'n', corregido: ['telefono'] } }, null))
      .toEqual({ nota_equipo: 'n', telefono: 'tel' });
  });
});

describe('banderasDe y contactoDe (revisión 2026-12-03): lo corregido en contactos manda sobre la planilla', () => {
  const completa = o => ({ persona_id: 'p', rut: null, telefono: null, direccion: null, email: null, tarifa: null, extra: {}, ...o });
  const fila = (id, extra) => ({ id, usuario: 'prueba_' + id, nombre: null, tramo: 'Micro', seg: 1, er: null, comuna: null,
    nicho: null, origen: 'import', extra });

  test('la fila de la carga: las columnas calculadas de la base (null sin corrección: sin opinión)', () => {
    expect(banderasDe(undefined)).toBe(null);
    expect(banderasDe({ persona_id: 'p', tarifa: 1, ficha_envio: null, tiene_email: null })).toBe(null);
    expect(banderasDe({ persona_id: 'p', tarifa: null, ficha_envio: true, tiene_email: false })).toEqual({ ficha_envio: 1, tiene_email: 0 });
  });

  test('la fila completa (contacto_de, guardar_contacto): la misma regla que la base, solo con algo corregido', () => {
    const llena = { rut: 'FICTICIO-1', direccion: 'Calle Ficticia 1', telefono: '+00 0 0000 0001' };
    expect(banderasDe(completa({ ...llena, email: 'ficticio1@example.com' }))).toBe(null);
    expect(banderasDe(completa({ ...llena, extra: { corregido: ['telefono'] } }))).toEqual({ ficha_envio: 1, tiene_email: 0 });
    expect(banderasDe(completa({ ...llena, direccion: '', email: 'ficticio1@example.com', extra: { corregido: ['email'] } })))
      .toEqual({ ficha_envio: 0, tiene_email: 1 });
  });

  test('fundida con la de la carga (anotarContactos): mandan los campos, no las columnas viejas', () => {
    expect(banderasDe(completa({ ficha_envio: true, tiene_email: true, email: 'ficticio1@example.com', extra: { corregido: ['rut'] } })))
      .toEqual({ ficha_envio: 0, tiene_email: 1 });
  });

  test('adaptar pone las de la carga en la persona; sin opinión quedan las de la planilla', () => {
    const { personas: ps } = adaptar({
      personas: [fila('x:1', { ficha_envio: 1, tiene_email: 0 }), fila('x:2', { ficha_envio: 1 })],
      contactos: [{ persona_id: 'x:1', tarifa: null, ficha_envio: false, tiene_email: true },
        { persona_id: 'x:2', tarifa: 5, ficha_envio: null, tiene_email: null }],
      cuentas: [], piezas: [], despachos: [], config_equipo: [], campanas: [], campana_creadores: [],
    });
    expect(ps.map(p => [p.ficha_envio, p.tiene_email])).toEqual([[0, 1], [1, undefined]]);
  });

  test('contactoDe: con el RUT corregido, el rut_ok de la planilla (del RUT viejo) no va; con otro campo corregido sí', () => {
    expect(contactoDe(completa({ rut: 'FICTICIO-1', extra: { rut_ok: false, corregido: ['rut'] } }), undefined)).toEqual({ rut: 'FICTICIO-1' });
    expect(contactoDe(completa({ rut: 'FICTICIO-1', extra: { rut_ok: false, corregido: ['email'] } }), undefined))
      .toEqual({ rut: 'FICTICIO-1', rut_ok: false });
  });
});
