// S62: el estado compartido cuando llega una carga completa (la real después de la copia local, el rearmado de los
// cambios en vivo, la vuelta tras un corte). Sin red ni DOM: el guardado y la base son de mentira, y los datos,
// filas sintéticas que pasan por el adaptador de verdad.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

// Lo que va a la base, controlado desde el test.
const base = vi.hoisted(() => ({ crearCampanas: null, guardarConfig: null }));
vi.mock('../datos/trabajo.js', () => ({ crearCampanas: (...a) => base.crearCampanas(...a) }));
vi.mock('../datos/config.js', () => ({ guardarConfig: (...a) => base.guardarConfig(...a) }));
vi.mock('../ui/guardado.js', () => ({
  guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })),
}));

import { fijarDatos, fijarFilas, filasActuales } from '../datos/memoria.js';
import { adaptar } from '../datos/adaptador.js';

const BENCH = { emv_imp: 10, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5 };
const campana = (id, extra = {}) => ({ id, nombre: `Campaña ${id}`, tipo: 'campana', origen: 'radar', version: 1,
  updated_at: '2026-11-01T00:00:00Z', created_by: 'u-otro', updated_by: 'u-otro', ...extra });
const propuesta = id => ({ id, owner: 'u-otro', nombre: `Propuesta ${id}`, estado: 'borrador', brief: {}, seleccion: [],
  version: 1, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', updated_by: 'u-otro' });
/** Las filas de una carga, con lo que se le pase encima. */
const filas = (o = {}) => ({
  personas: [{ id: 'p1', usuario: 'ficticia_1', nombre: null, tramo: 'Nano', seg: 1000, er: 0.05, origen: 'import',
    personalidad: [], extra: {}, updated_at: '2026-11-01' }],
  cuentas: [{ id: 1, persona_id: 'p1', red: 'INSTA', usuario: 'ficticia_1', seg: 1000, extra: {} }],
  contactos: [], campana_creadores: [], piezas: [], despachos: [], ediciones: [],
  campanas: [campana('c1'), campana('c2')],
  propuestas: [propuesta(1), propuesta(2)],
  config_equipo: [{ bench: { ...BENCH }, cfg: {}, formulas: {}, noticias: [], equipo: [], version: 3 }],
  ...o,
});

let E;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-09T12:00:00'));
  const f = filas();
  fijarDatos(adaptar(f), { email: 'equipo@vonraab.com', rol: 'admin', nombre: null, id: 'u-yo' });
  fijarFilas(f);
  E = await import('./estado.js');
});
afterAll(() => { vi.useRealTimers(); });

describe('fundirPorId', () => {
  it('pisa lo que tiene el mismo id, agrega lo nuevo y saca lo que la carga ya no trae', () => {
    const lista = [{ id: 1, n: 'a' }, { id: 2, n: 'b' }];
    E.fundirPorId(lista, [{ id: 1, n: 'a2' }, { id: 3, n: 'c' }]);
    expect(lista).toEqual([{ id: 1, n: 'a2' }, { id: 3, n: 'c' }]);
  });
  it('conserva lo que no tiene id todavía (se está creando) y lo de `conservar`', () => {
    const sinId = { n: 'nueva' }, abierta = { id: 2, n: 'abierta' };
    const lista = [{ id: 1 }, abierta, sinId];
    E.fundirPorId(lista, [{ id: 1 }], new Set([abierta]));
    expect(lista).toContain(sinId);
    expect(lista).toContain(abierta);
    expect(abierta.n).toBe('abierta');
  });
});

describe('reemplazarDatos', () => {
  it('las personas de la carga nueva quedan completas: campos vacíos, tier, % de Chile y el engagement revisado', () => {
    E.reemplazarDatos(adaptar(filas()));
    const p = E.PID.get('p1');
    expect(p).toMatchObject({ tier: 'bronce', chl: null, erOk: expect.any(Boolean), marcas: [], hist: [], top_posts: [] });
    expect(p.cuentas[0]).toMatchObject({ paises: [], ciudades: [] });
    expect(p.cuentas[0].edades).toHaveLength(6);
  });
  it('H-bug 8: una campaña y una propuesta que otro borró salen de las listas', () => {
    expect(E.cpsLeer().map(c => c.id).sort()).toEqual(['c1', 'c2']);
    E.reemplazarDatos(adaptar(filas({ campanas: [campana('c1')], propuestas: [propuesta(1)] })));
    expect(E.cpsLeer().map(c => c.id)).toEqual(['c1']);
    expect(E.T.campanas.map(c => c.id)).toEqual(['c1']);
    expect(E.T.propuestas.map(x => x.id)).toEqual([1]);
    expect(E.todasCampanas().some(c => c.id === 'c2')).toBe(false);
  });
  it('S81: los responsables se reemplazan con cada carga (lo que la base ya no trae, sale)', () => {
    const r = (id, campana_id, user_id) => ({ id, campana_id, propuesta_id: null, user_id, agregado_por: 'u-otro' });
    E.reemplazarDatos(adaptar(filas({ responsables: [r(1, 'c1', 'u-yo'), r(2, 'c1', 'u-otro')] })));
    expect(E.T.responsables.map(x => x.id)).toEqual([1, 2]);
    const lista = E.T.responsables;
    E.reemplazarDatos(adaptar(filas({ responsables: [r(2, 'c1', 'u-otro'), r(3, 'c2', 'u-yo')] })));
    expect(E.T.responsables).toBe(lista);
    expect(E.T.responsables.map(x => x.id)).toEqual([2, 3]);
    E.reemplazarDatos(adaptar(filas({ campanas: [campana('c1')], propuestas: [propuesta(1)] })));
    expect(E.T.responsables).toEqual([]);
  });
  it('S87: las piezas comprometidas se reemplazan con cada carga, en la misma lista (T.plan)', () => {
    const f = (id, fecha) => ({ id, campana_id: 'c1', persona_id: 'p1', formato: 'Reel', fecha, estado: 'pendiente' });
    E.reemplazarDatos(adaptar(filas({ piezas_plan: [f(1, '2027-03-01'), f(2, '2027-03-02')] })));
    const lista = E.T.plan;
    expect(lista.map(x => x.id)).toEqual([1, 2]);
    E.reemplazarDatos(adaptar(filas({ piezas_plan: [f(2, '2027-03-05'), f(3, null)] })));
    expect(E.T.plan).toBe(lista);
    expect(E.T.plan.map(x => [x.id, x.fecha])).toEqual([[2, '2027-03-05'], [3, null]]);
  });
  it('S89: los recordatorios se reemplazan con cada carga, en la misma lista (T.recordatorios)', () => {
    const r = (id, para) => ({ id, persona_id: 'p1', para, pospuesto: 0, hecho_en: null });
    E.reemplazarDatos(adaptar(filas({ recordatorios: [r(1, '2026-11-19T12:00:00Z')] })));
    const lista = E.T.recordatorios;
    expect(lista.map(x => x.id)).toEqual([1]);
    E.reemplazarDatos(adaptar(filas({ recordatorios: [r(1, '2026-11-20T12:00:00Z'), r(2, '2026-11-21T12:00:00Z')] })));
    expect(E.T.recordatorios).toBe(lista);
    expect(E.T.recordatorios.map(x => [x.id, x.para])).toEqual([[1, '2026-11-20T12:00:00Z'], [2, '2026-11-21T12:00:00Z']]);
  });
  it('S91: los favoritos se reemplazan con cada carga, en la misma lista (T.favoritos)', () => {
    const f = (tipo, ref, orden) => ({ owner: 'u-yo', tipo, ref, orden });
    E.reemplazarDatos(adaptar(filas({ favoritos: [f('persona', 'p1', 0)] })));
    const lista = E.T.favoritos;
    expect(lista.map(x => x.ref)).toEqual(['p1']);
    E.reemplazarDatos(adaptar(filas({ favoritos: [f('campana', 'c1', 1), f('persona', 'p2', 0)] })));
    expect(E.T.favoritos).toBe(lista);
    expect(E.T.favoritos.map(x => x.ref)).toEqual(['c1', 'p2']);
  });
  it('S92: los avisos sin leer se reemplazan con cada carga, en la misma lista (T.avisos)', () => {
    const a = (id, n) => ({ id, tipo: 'mencion', detalle: { n }, leido_en: null, creado: '2026-11-19T10:00:00Z' });
    E.reemplazarDatos(adaptar(filas({ avisos: [a(1, 1)] })));
    const lista = E.T.avisos;
    expect(lista.map(x => x.id)).toEqual([1]);
    E.reemplazarDatos(adaptar(filas({ avisos: [a(2, 3)] })));
    expect(E.T.avisos).toBe(lista);
    expect(E.T.avisos.map(x => [x.id, x.detalle.n])).toEqual([[2, 3]]);
  });
  // Fallas 3 y 17 de la CI de v5: el rearmado de lo que ya está en memoria (vivo, "Actualizar", la vuelta tras un
  // corte: adaptar(filasActuales())) trae el mismo objeto bench que BENCH, y vaciarEn lo borraba antes de copiarlo: sin
  // benchmark, el EMV por impresión quedaba en nada y el EMV de cada pieza en $0.
  it('rearmar con las mismas filas no vacía el benchmark ni la configuración medida', () => {
    const f = filasActuales();
    expect(f.config_equipo[0].bench).toBe(E.BENCH);   // el adaptador no copia: es el mismo objeto
    E.reemplazarDatos(adaptar(f));
    expect(E.BENCH).toEqual(BENCH);
    expect(E.CFG_DEF.emv_imp).toBe(10);
    expect(E.CFG.emv_imp).toBe(10);
  });
  it('H-bug 8: la campaña que esta sesión todavía está guardando no se pierde', async () => {
    let soltar;
    base.crearCampanas = () => new Promise(ok => { soltar = ok; });
    const nueva = { id: 'c-nueva', nombre: 'Nueva', tipo: 'campana' };
    const guardado = E.cpsAgregar(nueva);
    E.reemplazarDatos(adaptar(filas({ campanas: [campana('c1')] })));
    expect(E.cpsLeer()).toContain(nueva);
    soltar([{ id: 'c-nueva', version: 1 }]);
    expect((await guardado).ok).toBe(true);
  });
  it('H-bug 14: los valores por defecto (CFG_DEF) salen de la carga nueva, no de la copia', () => {
    E.reemplazarDatos(adaptar(filas({ config_equipo: [{ bench: { ...BENCH, emv_imp: 20 }, cfg: {}, version: 3 }] })));
    expect(E.CFG_DEF.emv_imp).toBe(20);
    expect(E.CFG.emv_imp).toBe(20);
    E.cfgRestablecer();
    expect(E.CFG.emv_imp).toBe(20);
  });
});

// C3 (v5.1, S108): un creador fundido (dos filas del mismo usuario) se encuentra con cualquiera de sus ids. Lo guardado
// con el id de la otra fila (un favorito, un recordatorio, las etiquetas) apunta a la misma persona.
describe('C3: PID con todos los ids de una fundida', () => {
  const fila = (id, red, seg) => ({ id, usuario: 'fundida_sintetica', nombre: null, tramo: 'Nano', seg, er: 0.05,
    origen: 'import', personalidad: [], extra: {}, updated_at: '2026-11-01' });
  const cuenta = (n, id, red, seg) => ({ id: n, persona_id: id, red, usuario: 'fundida_sintetica', seg, extra: {} });
  const fundida = (segIg, segTt) => filas({
    personas: [fila('ig:fundida_sintetica', 'INSTA', segIg), fila('tt:fundida_sintetica', 'TIK_TOK', segTt)],
    cuentas: [cuenta(1, 'ig:fundida_sintetica', 'INSTA', segIg), cuenta(2, 'tt:fundida_sintetica', 'TIK_TOK', segTt)],
  });

  it('PID.get con el id de la otra fila devuelve la persona fundida, con el mismo id antes y después del import', () => {
    E.reemplazarDatos(adaptar(fundida(50000, 48000)));
    const p = E.PID.get('ig:fundida_sintetica');
    expect(p.fundida).toBe(2);
    expect(E.PID.get('tt:fundida_sintetica')).toBe(p);
    expect(p.id).toBe('ig:fundida_sintetica');
    // el import siguiente da vuelta los seguidores: el id no cambia y los dos siguen llevando a la persona
    E.reemplazarDatos(adaptar(fundida(50000, 52000)));
    const q = E.PID.get('tt:fundida_sintetica');
    expect(q.id).toBe('ig:fundida_sintetica');
    expect(E.PID.get('ig:fundida_sintetica')).toBe(q);
  });
  it('agregarPersona y quitarPersona ponen y sacan todos sus ids', () => {
    E.reemplazarDatos(adaptar(filas()));
    const nueva = { id: 'man:nueva_sintetica', ids: ['man:nueva_sintetica', 'ig:nueva_sintetica'], u: 'nueva_sintetica',
      cuentas: [] };
    E.agregarPersona(nueva);
    expect(E.PID.get('ig:nueva_sintetica')).toBe(nueva);
    E.quitarPersona(nueva);
    expect(E.PID.has('man:nueva_sintetica')).toBe(false);
    expect(E.PID.has('ig:nueva_sintetica')).toBe(false);
  });
});

describe('configGuardar', () => {
  it('H-bug 3: deja la fila cruda de config_equipo al día, así un rearmado no vuelve a la versión vieja', async () => {
    base.guardarConfig = async () => ({ version: 4 });
    const r = await E.configGuardar({ cfg: { er_tope: 0.3 } });
    expect(r.ok).toBe(true);
    expect(filasActuales().config_equipo[0].version).toBe(4);
    expect(filasActuales().config_equipo[0].cfg).toEqual({ er_tope: 0.3 });
    // Un cambio en vivo de otra persona rearma desde las filas: la versión y lo guardado siguen.
    E.reemplazarDatos(adaptar(filasActuales()));
    expect(E.CONF.version).toBe(4);
    expect(E.CFG.er_tope).toBe(0.3);
  });
});

// Hallazgo datos-y-calculos-4 (2026-11-18): la referencia de alcance por tamaño vive en cfg.ref_tramo.
describe('la referencia por tamaño (cfg.ref_tramo)', () => {
  it('llega a CFG saneada: lo fuera de rango o desconocido no entra', () => {
    E.reemplazarDatos(adaptar(filas({ config_equipo: [{ bench: BENCH, version: 5,
      cfg: { ref_tramo: { Macro: { imp_seg_INSTA: 0.05, imp_seg_TIK_TOK: 80 }, Otro: { imp_seg_INSTA: 0.1 } } } }] })));
    expect(E.CFG.ref_tramo).toEqual({ Macro: { imp_seg_INSTA: 0.05 } });
  });
  it('guardar los valores generales no borra los ajustes por tamaño', async () => {
    let guardado;
    base.guardarConfig = async c => { guardado = c; return { version: 6 }; };
    E.reemplazarDatos(adaptar(filas({ config_equipo: [{ bench: BENCH, version: 5,
      cfg: { ref_tramo: { Celebrity: { imp_seg_TIK_TOK: 0.02 } } } }] })));
    E.CFG.emv_imp = 12;
    expect((await E.cfgGuardar()).ok).toBe(true);
    expect(guardado.cfg).toEqual({ emv_imp: 12, ref_tramo: { Celebrity: { imp_seg_TIK_TOK: 0.02 } } });
  });
  it('sin ajustes por tamaño no guarda un ref_tramo vacío', async () => {
    let guardado;
    base.guardarConfig = async c => { guardado = c; return { version: 7 }; };
    E.reemplazarDatos(adaptar(filas({ config_equipo: [{ bench: BENCH, version: 6, cfg: {} }] })));
    E.CFG.er_tope = 0.4;
    await E.cfgGuardar();
    expect(guardado.cfg).toEqual({ er_tope: 0.4 });
  });
});

// S88: los tres días de "Mi día" son ajustes del equipo, con su valor por defecto en CFG_DEF.
describe('los días de Mi día (cfg)', () => {
  it('tienen su valor por defecto y lo guardado los cambia; un decimal o algo fuera de rango no entra', () => {
    E.reemplazarDatos(adaptar(filas({ config_equipo: [{ bench: BENCH, version: 8,
      cfg: { dias_entrega: 4, dias_publicar: 2.5, dias_sin_respuesta: 400 } }] })));
    expect([E.CFG_DEF.dias_sin_respuesta, E.CFG_DEF.dias_entrega, E.CFG_DEF.dias_publicar]).toEqual([3, 5, 7]);
    expect([E.CFG.dias_sin_respuesta, E.CFG.dias_entrega, E.CFG.dias_publicar]).toEqual([3, 4, 7]);
    expect(E.cfgEnRango('dias_publicar', 0)).toBe(true);
    expect(E.cfgEnRango('dias_publicar', 1.5)).toBe(false);
  });
  it('se guarda solo el que cambió', async () => {
    let guardado;
    base.guardarConfig = async c => { guardado = c; return { version: 10 }; };
    E.reemplazarDatos(adaptar(filas({ config_equipo: [{ bench: BENCH, version: 9, cfg: {} }] })));
    E.CFG.dias_entrega = 6;
    await E.cfgGuardar();
    expect(guardado.cfg).toEqual({ dias_entrega: 6 });
  });
});

// S94: los días de gracia para publicar y cómo se declara la publicidad (el cruce con el export).
describe('el cruce con el export (cfg)', () => {
  it('días de gracia: 1 por defecto, entero de 0 a 90; las palabras de la publicidad, las de siempre o las guardadas', () => {
    E.reemplazarDatos(adaptar(filas({ config_equipo: [{ bench: BENCH, version: 11, cfg: {} }] })));
    expect(E.CFG_DEF.dias_gracia_post).toBe(1);
    expect(E.CFG.divulgacion).toEqual(['ad', 'publicidad', 'publi', 'colaboracion', 'colab', 'patrocinado', 'sponsored']);
    expect(E.cfgEnRango('dias_gracia_post', 1.5)).toBe(false);
    E.reemplazarDatos(adaptar(filas({ config_equipo: [{ bench: BENCH, version: 12,
      cfg: { dias_gracia_post: 3, divulgacion: ['#AD', 'publi'] } }] })));
    expect([E.CFG.dias_gracia_post, E.CFG.divulgacion]).toEqual([3, ['ad', 'publi']]);
  });
  it('se guardan solo si cambian, y "Volver a los valores medidos" las deja como siempre', async () => {
    let guardado;
    base.guardarConfig = async c => { guardado = c; return { version: 14 }; };
    E.reemplazarDatos(adaptar(filas({ config_equipo: [{ bench: BENCH, version: 13, cfg: {} }] })));
    E.CFG.er_tope = 0.3;
    await E.cfgGuardar();
    expect(guardado.cfg).toEqual({ er_tope: 0.3 });
    E.CFG.divulgacion = ['ad'];
    E.CFG.dias_gracia_post = 2;
    await E.cfgGuardar();
    expect(guardado.cfg).toEqual({ er_tope: 0.3, dias_gracia_post: 2, divulgacion: ['ad'] });
    E.cfgRestablecer();
    expect(E.CFG.divulgacion).toEqual(['ad', 'publicidad', 'publi', 'colaboracion', 'colab', 'patrocinado', 'sponsored']);
  });
});

describe('estadoCamp', () => {
  it('H-bug 13: "hoy" es el de cada llamada: pasada la medianoche, la que terminó ayer ya es finalizada', () => {
    const c = { tipo: 'campana', hasta: '2026-11-09' };
    expect(E.estadoCamp(c)).toBe('activa');
    // las 00:30 en Chile (desde S108 "hoy" es el día de America/Santiago): con la hora local del runner (UTC), las
    // 00:30 todavía eran el 9 en Chile y la campaña seguía activa
    vi.setSystemTime(new Date('2026-11-10T00:30:00-03:00'));
    expect(E.estadoCamp(c)).toBe('fin');
  });
  it('2026-11-18: una campaña cerrada a mano es finalizada aunque su fecha de término no haya llegado', () => {
    vi.setSystemTime(new Date('2026-11-10T12:00:00'));
    expect(E.estadoCamp({ tipo: 'campana', hasta: '2026-12-01', cerrada: true })).toBe('fin');
    expect(E.estadoCamp({ tipo: 'campana', hasta: '2026-12-01', cerrada: false })).toBe('activa');
  });
});

describe('T al cargar', () => {
  it('S81–S92: una copia vieja sin responsables, plan, recordatorios, favoritos ni avisos los deja como listas vacías', async () => {
    vi.resetModules();
    const mem = await import('../datos/memoria.js');
    const d = adaptar(filas());
    mem.fijarDatos({ ...d, trabajo: { ...d.trabajo, responsables: undefined, plan: null, recordatorios: undefined,
      favoritos: 'x', avisos: undefined } }, { email: 'equipo@vonraab.com', rol: 'admin', nombre: null, id: 'u-yo' });
    mem.fijarFilas(filas());
    const { T } = await import('./estado.js');
    for (const k of ['responsables', 'plan', 'recordatorios', 'favoritos', 'avisos']) expect(T[k]).toEqual([]);
  });
});
