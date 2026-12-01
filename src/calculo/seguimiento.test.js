import { describe, test, expect } from 'vitest';
import { ESTADOS, ESTADO_LBL, estadoDe, cifrasCampana, piezasDe, piezasTxt, pasosIniciales, creadoresDeCampana,
  cifrasDeCampana, piezasRegistradas, medidosDe, piezasDelReporte, noAcepto, rechazosTxt, motivoNoQuitar, queCambioEstado,
  queQuitarCreador, comprometidasPorPlan } from './seguimiento.js';

describe('estadoDe', () => {
  test('manda el estado que guardó el equipo', () => {
    expect(estadoDe({ estado: 'acepto', act: 1 })).toBe('acepto');
    expect(estadoDe({ estado: 'publico' })).toBe('publico');
  });
  test('sin estado (o uno inválido): publicó si el export dice que publicó, si no invitado', () => {
    expect(estadoDe({ act: 1 })).toBe('publico');
    expect(estadoDe({ act: 0 })).toBe('invitado');
    expect(estadoDe({ estado: 'otro' })).toBe('invitado');
    expect(estadoDe({})).toBe('invitado');
  });
  test('los cuatro estados tienen su nombre; "No aceptó" va al final del selector', () => {
    expect(ESTADOS.map(e => ESTADO_LBL[e])).toEqual(['Invitado', 'Aceptó', 'Publicó', 'No aceptó']);
  });
  test('2026-11-17: "No aceptó" (rechazo) es un estado válido y manda, aunque el export diga que publicó', () => {
    expect(estadoDe({ estado: 'rechazo' })).toBe('rechazo');
    expect(estadoDe({ estado: 'rechazo', act: 1 })).toBe('rechazo');
    expect(noAcepto({ estado: 'rechazo' })).toBe(true);
    expect(noAcepto({ estado: 'invitado' })).toBe(false);
    expect(noAcepto({ act: 0 })).toBe(false);
  });
});

describe('cifrasCampana', () => {
  test('cuenta invitados, aceptaron (incluye a quien publicó) y publicaron según el estado', () => {
    const c = cifrasCampana([
      { estado: 'invitado', piezas_por_formato: { Reel: 2 }, pub: 2 },
      { estado: 'acepto', piezas_por_formato: { Reel: 1 }, pub: 1 },
      { estado: 'publico', piezas_por_formato: { Reel: 3 }, pub: 3 },
    ]);
    expect(c).toMatchObject({ invitados: 3, aceptaron: 2, publicaron: 1, alcance: null, emv: null });
  });
  test('las comprometidas salen de las piezas por formato (o de las piezas de la invitación sin formatos)', () => {
    const c = cifrasCampana([
      { piezas_por_formato: { Reel: 1, Story: 2 }, pub: 3 },
      { piezas_por_formato: {}, pub: 2 },
    ]);
    expect(c.comprometidas).toBe(5);
  });
  test('marcar "publicó" en una invitación del Radar no suma lo comprometido como publicado: sin medir es null', () => {
    const filas = [{ estado: 'invitado', piezas_por_formato: { Reel: 2 }, pub: 2 }, { estado: 'invitado', piezas_por_formato: { Reel: 1 }, pub: 1 }];
    filas[0].estado = 'publico';
    expect(cifrasCampana(filas)).toMatchObject({ publicaron: 1, piezas: null, comprometidas: 3 });
  });
  test('las publicadas son las medidas por el export (pub de una fila cargada, sin piezas por formato)', () => {
    const c = cifrasCampana([{ act: 1, pub: 2, imp: 1000, emv: 5000 }, { act: 0, pub: 0, imp: null }]);
    expect(c).toMatchObject({ publicaron: 1, piezas: 2, comprometidas: 0, alcance: 1000, emv: 5000 });
    expect(cifrasCampana([])).toMatchObject({ invitados: 0, rechazaron: 0, piezas: null, comprometidas: 0, alcance: null, emv: null });
  });
  test('2026-11-17: quien no aceptó no cuenta en invitados, aceptaron ni comprometidas; se cuenta aparte', () => {
    const c = cifrasCampana([
      { estado: 'invitado', piezas_por_formato: { Reel: 2 }, pub: 2 },
      { estado: 'acepto', piezas_por_formato: { Reel: 1 }, pub: 1 },
      { estado: 'rechazo', piezas_por_formato: { Reel: 3, Story: 2 }, pub: 5 },
      { estado: 'rechazo', piezas_por_formato: {}, pub: 4 },
    ]);
    expect(c).toMatchObject({ invitados: 2, rechazaron: 2, aceptaron: 1, publicaron: 0, comprometidas: 3, piezas: null });
  });
  test('2026-11-17: lo medido de quien quedó en "No aceptó" se cuenta igual (si se midió, pasó)', () => {
    const c = cifrasCampana([{ estado: 'rechazo', act: 1, pub: 2, imp: 1000, emv: 5000 }, { act: 1, pub: 1, imp: 10, emv: 20 }]);
    expect(c).toMatchObject({ invitados: 1, rechazaron: 1, publicaron: 1, piezas: 3, alcance: 1010, emv: 5020 });
  });
});

describe('rechazosTxt', () => {
  test('"1 no aceptó", "2 no aceptaron" y nada con cero', () => {
    expect(rechazosTxt(0)).toBe('');
    expect(rechazosTxt(1)).toBe('1 no aceptó');
    expect(rechazosTxt(2)).toBe('2 no aceptaron');
    expect(rechazosTxt(1200)).toBe('1.200 no aceptaron');
  });
});

describe('motivoNoQuitar (2026-11-17: "Quitar de la campaña")', () => {
  const radar = { id: 'c-r', origen: 'radar' };
  const p = { id: 'p1', ids: ['p1', 'p1b'], top_posts: [] };
  const h = { cid: 'c-r', estado: 'invitado', piezas_por_formato: { Reel: 2 }, pub: 2, act: 0, imp: 0, emv: 0 };
  test('una invitación del Radar sin publicaciones se puede quitar', () => {
    expect(motivoNoQuitar(radar, { p, h })).toBeNull();
    // otra campaña con piezas no cuenta, y las comprometidas o el formulario respondido tampoco
    expect(motivoNoQuitar(radar, { p: { ...p, top_posts: [{ cid: 'otra', link: 'x' }] },
      h: { ...h, formulario: { respuesta: 'si' }, estado: 'acepto' } })).toBeNull();
  });
  test('con publicaciones de la campaña (registradas o del export) no: hay datos que se perderían', () => {
    expect(motivoNoQuitar(radar, { p: { ...p, top_posts: [{ cid: 'c-r', link: 'x', origen: 'radar' }] }, h })).toBe('publicaciones');
    expect(motivoNoQuitar(radar, { p, h: { ...h, imp: 300 } })).toBe('publicaciones');
    expect(motivoNoQuitar(radar, { p, h: { ...h, emv: 10 } })).toBe('publicaciones');
    expect(motivoNoQuitar(radar, { p, h: { ...h, act: 1 } })).toBe('publicaciones');
  });
  test('en una campaña del Radar las piezas de la fila son lo comprometido, nunca lo publicado: no lo impiden', () => {
    expect(motivoNoQuitar(radar, { p, h: { cid: 'c-r', pub: 2, act: 0 } })).toBeNull();
  });
  test('una campaña del export no: la próxima importación lo volvería a poner', () => {
    expect(motivoNoQuitar({ id: 'c-i', origen: 'import' }, { p, h: { ...h, cid: 'c-i' } })).toBe('importada');
    expect(motivoNoQuitar({ id: 'c-i' }, { p, h: { ...h, cid: 'c-i' } })).toBe('importada');
  });
});

describe('piezasDe', () => {
  test('una invitación del Radar: comprometidas por formato o en total, publicadas sin medir', () => {
    expect(piezasDe({ piezas_por_formato: { Reel: 1, Story: 2 }, pub: 3, estado: 'publico' })).toEqual({ comprometidas: 3, publicadas: null });
    expect(piezasDe({ piezas_por_formato: {}, pub: 2 })).toEqual({ comprometidas: 2, publicadas: null });
  });
  test('una fila del export: publicadas medidas, comprometidas desconocidas', () => {
    expect(piezasDe({ act: 1, pub: 4 })).toEqual({ comprometidas: null, publicadas: 4 });
    expect(piezasDe({ act: 0 })).toEqual({ comprometidas: null, publicadas: 0 });
  });
});

describe('creadoresDeCampana', () => {
  const persona = (id, u, hist) => ({ id, u, hist });
  const navidad1 = { id: 'c-nav-1', nombre: 'Navidad', cliente: 'Cliente X' };
  const navidad2 = { id: 'c-nav-2', nombre: 'Navidad', cliente: 'Cliente X' };
  const P = [
    persona('p-b', 'beto', [{ cid: 'c-nav-2', c: 'Navidad', cli: 'Cliente X', estado: 'acepto' }]),
    persona('p-a', 'ana', [{ cid: 'c-nav-1', c: 'Navidad', cli: 'Cliente X' }]),
    persona('p-c', 'carla', [{ cid: 'otra', c: 'Otra', cli: 'Cliente X' }]),
  ];
  test('dos campañas con el mismo nombre y cliente no se mezclan: manda el id', () => {
    expect(creadoresDeCampana(P, navidad1).map(f => f.p.id)).toEqual(['p-a']);
    const dos = creadoresDeCampana(P, navidad2);
    expect(dos.map(f => f.p.id)).toEqual(['p-b']);
    expect(dos[0].h.cid).toBe('c-nav-2');
  });
  test('quien tiene las dos campañas aparece en cada una con su propia participación', () => {
    const ambas = [persona('p-d', 'dani', [{ cid: 'c-nav-1', c: 'Navidad', estado: 'publico' }, { cid: 'c-nav-2', c: 'Navidad', estado: 'invitado' }])];
    expect(creadoresDeCampana(ambas, navidad1)[0].h.estado).toBe('publico');
    expect(creadoresDeCampana(ambas, navidad2)[0].h.estado).toBe('invitado');
  });
  test('datos viejos sin id: por nombre (y cliente si los dos lo dicen), ordenados por usuario', () => {
    const viejos = [persona('p-z', 'zoe', [{ c: 'Navidad', cli: 'Cliente X' }]), persona('p-e', 'eli', [{ c: 'Navidad' }]),
      persona('p-f', 'flor', [{ c: 'Navidad', cli: 'Cliente Y' }])];
    expect(creadoresDeCampana(viejos, navidad1).map(f => f.p.id)).toEqual(['p-e', 'p-z']);
  });
});

describe('piezasTxt', () => {
  test('por formato, o el total, o una raya', () => {
    expect(piezasTxt({ piezas_por_formato: { Reel: 1, Story: 2, Post: 0 } })).toBe('1 Reel · 2 Story');
    expect(piezasTxt({ pub: 1 })).toBe('1 pieza');
    expect(piezasTxt({ pub: 3, piezas_por_formato: {} })).toBe('3 piezas');
    expect(piezasTxt({})).toBe('—');
  });
});

describe('pasosIniciales', () => {
  test('seguimiento al inicio y despacho 3 días después', () => {
    expect(pasosIniciales({ desde: '2026-11-10', hasta: '2026-12-10' }, '2026-11-03')).toEqual([
      { paso: 'Dejar la campaña bajo seguimiento en Lefty', vence: '2026-11-10' },
      { paso: 'Despachar los productos', vence: '2026-11-13' },
    ]);
  });
  test('una campaña que ya empezó parte hoy; nada vence después del término', () => {
    expect(pasosIniciales({ desde: '2026-10-01', hasta: '2026-11-04' }, '2026-11-03').map(p => p.vence))
      .toEqual(['2026-11-03', '2026-11-04']);
    expect(pasosIniciales({ desde: '2026-12-30', hasta: '2027-01-01' }, '2026-11-03').map(p => p.vence))
      .toEqual(['2026-12-30', '2027-01-01']);
  });
  test('sin fechas: hoy y hoy + 3 (cruza meses y años)', () => {
    expect(pasosIniciales({}, '2026-12-30').map(p => p.vence)).toEqual(['2026-12-30', '2027-01-02']);
  });
});

describe('cifrasDeCampana (S40: la lista de Campañas y la vista cuentan lo mismo)', () => {
  const camp = { id: 'c-1', nombre: 'Venus', cliente: 'Cliente X', influencers: 41, activos: 28 };
  const P = [
    { id: 'p1', u: 'ana', hist: [{ cid: 'c-1', act: 1, pub: 2, imp: 1000, emv: 5000 }] },
    { id: 'p2', u: 'beto', hist: [{ cid: 'c-1', act: 0, pub: 0, estado: 'acepto' }] },
    { id: 'p3', u: 'carla', hist: [{ cid: 'otra', act: 1, pub: 1 }] },
    { id: 'p4', u: 'dani', hist: [{ c: 'Venus', cli: 'Cliente X', act: 1, pub: 1, imp: 500 }] },
  ];
  test('sale de los creadores de la campaña (campana_creadores en p.hist), no del resumen del export', () => {
    expect(cifrasDeCampana(P, camp)).toEqual(cifrasCampana(creadoresDeCampana(P, camp).map(f => f.h)));
    expect(cifrasDeCampana(P, camp)).toMatchObject({ invitados: 3, aceptaron: 3, publicaron: 2, piezas: 3,
      alcance: 1500, emv: 5000 });
  });
  test('2026-11-17: quien no aceptó sale de los invitados de la lista y de la vista por igual', () => {
    const conRechazo = [...P, { id: 'p5', u: 'eva', hist: [{ cid: 'c-1', act: 0, pub: 0, estado: 'rechazo' }] }];
    expect(cifrasDeCampana(conRechazo, camp)).toMatchObject({ invitados: 3, rechazaron: 1, aceptaron: 3 });
  });
  test('una campaña recién creada sin invitados guardados cuenta cero, como su vista', () => {
    expect(cifrasDeCampana(P, { id: 'nueva', nombre: 'Nueva', influencers: 5 })).toMatchObject({ invitados: 0, publicaron: 0 });
  });
  // S56: las piezas registradas en "Publicaciones" (top_posts con la campaña y origen radar) se suman ahí mismo, así
  // la lista de Campañas, la vista y el panel de Clientes dicen lo mismo
  const conPiezas = [
    { ...P[0], top_posts: [
      { cid: 'c-1', origen: 'radar', impresiones: 300, emv_clp: 700, link: 'https://x.example/1' },
      { cid: 'c-1', impresiones: 9999, emv_clp: 9999, link: 'https://x.example/importada' },   // del export: no se suma
      { cid: 'otra', origen: 'radar', impresiones: 5, emv_clp: 5, link: 'https://x.example/2' },
    ] },
    { ...P[1], top_posts: [{ cid: 'c-1', origen: 'radar', impresiones: null, emv_clp: null, link: 'https://x.example/3' }] },
    P[2], P[3],
  ];
  test('piezasRegistradas: las del Radar de esa campaña, con quién las publicó', () => {
    expect(piezasRegistradas(conPiezas, 'c-1')).toEqual([
      { persona_id: 'p1', link: 'https://x.example/1', impresiones: 300, emv: 700 },
      { persona_id: 'p2', link: 'https://x.example/3', impresiones: null, emv: null },
    ]);
    expect(piezasRegistradas(P, 'c-1')).toEqual([]);
  });
  test('cifrasDeCampana suma las piezas registradas en el Radar (y no las del export)', () => {
    // S61: p1 ya trae del export 2 piezas medidas (pub > 0): su pieza registrada no se suma encima; la de p2 sí
    expect(cifrasDeCampana(conPiezas, camp)).toMatchObject({ invitados: 3, piezas: 4, alcance: 1500, emv: 5000 });
  });
  test('S61 (H-bug 10): medidosDe son los creadores cuya fila del export ya trae piezas publicadas medidas', () => {
    const filas = creadoresDeCampana(conPiezas, camp);
    expect([...medidosDe(filas)].sort()).toEqual(['p1', 'p4']);
    // una invitación del Radar (con piezas_por_formato) dice lo comprometido, no lo medido
    expect([...medidosDe([{ p: { id: 'px' }, h: { pub: 3, piezas_por_formato: { reel: 3 } } }])]).toEqual([]);
  });
  test('S61: sin nada medido en el export, las piezas registradas suman todas', () => {
    const sinMedir = conPiezas.map(p => p.id === 'p1' ? { ...p, hist: [{ cid: 'c-1', act: 1, pub: 0 }] } : p);
    expect(cifrasDeCampana(sinMedir, camp)).toMatchObject({ piezas: 3, alcance: 800, emv: 700 });
  });
});

// Revisión de código 2026-11-16, #13: Reportes → "Reporte de campaña" emparejaba a los creadores por el nombre de la
// campaña y tomaba todas sus piezas del período: si un creador estuvo en la campaña A (Marca A) y en la B (Marca B) el
// mismo mes, el reporte de A mostraba su pieza de B, de otro cliente.
describe('piezasDelReporte', () => {
  const campA = { id: 'c-a', nombre: 'Verano', cliente: 'Marca A', desde: '2026-10-01', hasta: '2026-10-31' };
  const campB = { id: 'c-b', nombre: 'Verano', cliente: 'Marca B', desde: '2026-10-01', hasta: '2026-10-31' };
  const pieza = (link, cid, fecha, emv_clp = 1000) => ({ link, cid, fecha, emv_clp });
  const ana = { id: 'p-ana', u: 'ana', hist: [{ cid: 'c-a', c: 'Verano', cli: 'Marca A', act: 1 }, { cid: 'c-b', c: 'Verano', cli: 'Marca B', act: 1 }],
    top_posts: [pieza('a1', 'c-a', '2026-10-05'), pieza('b1', 'c-b', '2026-10-06', 900000), pieza('x1', null, '2026-10-07'),
      pieza('x2', null, '2026-09-20'), pieza('a2', 'c-a', '2026-11-02')] };
  const beto = { id: 'p-beto', u: 'beto', hist: [{ cid: 'c-b', c: 'Verano', cli: 'Marca B', act: 1 }],
    top_posts: [pieza('b2', 'c-b', '2026-10-08')] };
  test('las de esta campaña (aunque salgan después del término), las sin campaña dentro del período y nunca las de otra', () => {
    const filas = creadoresDeCampana([ana, beto], campA);
    expect(filas.map(f => f.p.id)).toEqual(['p-ana']);   // dos campañas con el mismo nombre: manda el id
    const l = piezasDelReporte(filas, campA);
    expect(l.map(t => t.link)).toEqual(['a1', 'x1', 'a2']);
    expect(l.every(t => t.u === 'ana')).toBe(true);
  });
  test('la otra campaña homónima, de otro cliente, tiene sus propias piezas', () => {
    expect(piezasDelReporte(creadoresDeCampana([ana, beto], campB), campB).map(t => t.link).sort()).toEqual(['b1', 'b2', 'x1']);
  });
  test('una campaña sin período: las suyas y las sin campaña, en cualquier fecha', () => {
    const sinFechas = { ...campA, desde: null, hasta: null };
    expect(piezasDelReporte(creadoresDeCampana([ana], sinFechas), sinFechas).map(t => t.link)).toEqual(['a1', 'x1', 'x2', 'a2']);
  });
});

// 2026-11-17: el nombre de cada cosa en el historial de Deshacer ("Deshacer: <que> · ⌘Z")
describe('queCambioEstado y queQuitarCreador', () => {
  test('dicen a quién y a qué estado, con el usuario con una sola @', () => {
    expect(queCambioEstado('ana', 'acepto')).toBe('estado de @ana a Aceptó');
    expect(queCambioEstado('@beto', 'rechazo')).toBe('estado de @beto a No aceptó');
    expect(queCambioEstado('carla', 'invitado')).toBe('estado de @carla a Invitado');
    expect(queQuitarCreador('ana')).toBe('quitar a @ana de la campaña');
    expect(queQuitarCreador('@@dani')).toBe('quitar a @dani de la campaña');
  });
  test('sin usuario no queda una @ suelta', () => {
    expect(queCambioEstado('', 'publico')).toBe('estado de un creador a Publicó');
    expect(queQuitarCreador(null)).toBe('quitar a un creador de la campaña');
  });
});

describe('S87: las comprometidas de un creador con piezas comprometidas son las de su plan', () => {
  const filas = [
    { estado: 'acepto', piezas_por_formato: { Reel: 2 }, pub: 2 },
    { estado: 'acepto', piezas_por_formato: { Reel: 1 }, pub: 1 },
    { estado: 'rechazo', piezas_por_formato: { Reel: 4 }, pub: 4 },
  ];
  test('con plan, cuenta sus filas; sin plan, lo de la invitación', () => {
    expect(cifrasCampana(filas, [3, null, null]).comprometidas).toBe(4);
    expect(cifrasCampana(filas, [0, null, null]).comprometidas).toBe(3);
  });
  test('quien no aceptó sigue sin contar, tenga o no plan', () => {
    expect(cifrasCampana(filas, [null, null, 5]).comprometidas).toBe(3);
  });
  test('sin plan, las cifras son exactamente las de siempre', () => {
    expect(cifrasCampana(filas, [])).toEqual(cifrasCampana(filas));
    expect(cifrasCampana(filas, [null, null, null])).toEqual(cifrasCampana(filas));
  });
  test('comprometidasPorPlan: cuántas filas del plan tiene cada creador en esa campaña (null si ninguna)', () => {
    const gente = [{ p: { id: 'a' } }, { p: { id: 'b1', ids: ['b1', 'b2'] } }, { p: { id: 'c' } }];
    const plan = [
      { campana_id: 'k', persona_id: 'a', formato: 'Reel' }, { campana_id: 'k', persona_id: 'a', formato: 'Story' },
      { campana_id: 'k', persona_id: 'b2', formato: 'Reel' }, { campana_id: 'otra', persona_id: 'c', formato: 'Reel' },
    ];
    expect(comprometidasPorPlan(gente, plan, 'k')).toEqual([2, 1, null]);
    expect(comprometidasPorPlan(gente, [], 'k')).toEqual([null, null, null]);
  });
  test('cifrasDeCampana con el plan; sin plan de esa campaña, igual que antes', () => {
    const camp = { id: 'k1', nombre: 'K1' };
    const P = [
      { id: 'a', u: 'a', hist: [{ cid: 'k1', estado: 'acepto', piezas_por_formato: { Reel: 1 }, pub: 1 }] },
      { id: 'b', u: 'b', hist: [{ cid: 'k1', estado: 'acepto', piezas_por_formato: { Reel: 2 }, pub: 2 }] },
    ];
    const plan = [{ campana_id: 'k1', persona_id: 'a', formato: 'Reel' }, { campana_id: 'k1', persona_id: 'a', formato: 'Post' }];
    expect(cifrasDeCampana(P, camp, plan).comprometidas).toBe(4);
    expect(cifrasDeCampana(P, camp, [{ campana_id: 'otra', persona_id: 'a', formato: 'Reel' }])).toEqual(cifrasDeCampana(P, camp));
  });
});

/* ---------- S84: el lote en la campaña ---------- */
import { gruposDeLote, textoLoteEstado, textoLoteQuitar, textoCambiadosDespues } from './seguimiento.js';

describe('gruposDeLote (S84)', () => {
  const filas = [
    { p: { id: 'a', u: 'ana' }, h: {} },
    { p: { id: 'b', u: 'beto', ids: ['b', 'b2'] }, h: {} },
    { p: { id: 'c', u: 'caro', ids: [] }, h: {} },
  ];
  test('un grupo por elegido, con todos los ids de la persona fundida, en el orden de la tabla', () => {
    expect(gruposDeLote(filas, new Set(['c', 'b']))).toEqual([['b', 'b2'], ['c']]);
  });
  test('quien no está en la campaña no forma grupo; sin elegidos, ninguno', () => {
    expect(gruposDeLote(filas, ['a', 'zeta'])).toEqual([['a']]);
    expect(gruposDeLote(filas, [])).toEqual([]);
  });
  test('devuelve copias: cambiar un grupo no cambia la persona', () => {
    const g = gruposDeLote(filas, ['b']);
    g[0].push('x');
    expect(filas[1].p.ids).toEqual(['b', 'b2']);
  });
});

describe('textoLoteEstado (S84)', () => {
  test('cuántos pasaron y a qué estado', () => {
    expect(textoLoteEstado(5, 'acepto')).toBe('5 pasaron a «Aceptó»');
    expect(textoLoteEstado(1, 'rechazo')).toBe('1 pasó a «No aceptó»');
    expect(textoLoteEstado(1200, 'publico')).toBe('1.200 pasaron a «Publicó»');
  });
  test('y cuántos ya estaban', () => {
    expect(textoLoteEstado(3, 'acepto', 2)).toBe('3 pasaron a «Aceptó»; 2 ya estaban');
    expect(textoLoteEstado(3, 'acepto', 1)).toBe('3 pasaron a «Aceptó»; 1 ya estaba');
  });
  test('sin ninguno que cambiar', () => {
    expect(textoLoteEstado(0, 'invitado', 4)).toBe('Ninguno cambió: los 4 ya estaban en «Invitado»');
    expect(textoLoteEstado(0, 'invitado', 1)).toBe('Ninguno cambió: ya estaba en «Invitado»');
  });
});

describe('textoLoteQuitar (S84)', () => {
  test('cuántos salieron', () => {
    expect(textoLoteQuitar({ quitados: 8 })).toBe('8 quitados de la campaña');
    expect(textoLoteQuitar({ quitados: 1 })).toBe('1 quitado de la campaña');
  });
  test('los que tienen publicaciones no salen y se dice qué hacer', () => {
    expect(textoLoteQuitar({ quitados: 8, conPublicaciones: 2 }))
      .toBe('8 quitados de la campaña. 2 tienen publicaciones: cámbialos a «No aceptó»');
    expect(textoLoteQuitar({ quitados: 0, conPublicaciones: 1 }))
      .toBe('No se quitó ninguno. 1 tiene publicaciones: cámbialo a «No aceptó»');
  });
  test('los que no salieron por otra razón', () => {
    expect(textoLoteQuitar({ quitados: 3, otros: 2 })).toBe('3 quitados de la campaña. 2 no se pudieron quitar: vuelve a intentarlo');
    expect(textoLoteQuitar({ quitados: 3, otros: 1 })).toBe('3 quitados de la campaña. 1 no se pudo quitar: vuelve a intentarlo');
  });
});

describe('textoCambiadosDespues (S84)', () => {
  test('lo que otra persona cambió después de un lote no se pisa al deshacer', () => {
    expect(textoCambiadosDespues(0)).toBe('');
    expect(textoCambiadosDespues(1)).toBe('1 lo cambió otra persona después: queda como lo dejó.');
    expect(textoCambiadosDespues(3)).toBe('3 los cambió otra persona después: quedan como los dejó.');
  });
});

// Pulido v5: quitar a un creador se lleva sus piezas comprometidas; si Deshacer devuelve al creador pero no ellas, lo dice.
import { textoSinPlan } from './seguimiento.js';
describe('textoSinPlan (pulido v5)', () => {
  test('nada que decir si todas volvieron', () => { expect(textoSinPlan(0)).toBe(''); });
  test('uno o varios, con qué hacer', () => {
    expect(textoSinPlan(1)).toBe('Volvió sin sus piezas comprometidas: ármalas de nuevo.');
    expect(textoSinPlan(3)).toBe('3 volvieron sin sus piezas comprometidas: ármalas de nuevo.');
  });
});

import { textosNoVolvieron } from './seguimiento.js';
// BUG-5 (S117): Deshacer "Quitar" en lote con la red cortada para algunos.
describe('textosNoVolvieron', () => {
  test('uno', () => {
    expect(textosNoVolvieron(1)).toEqual({ nota: '1 no volvió: falló la conexión. Deshacer lo vuelve a intentar.',
      aviso: '1 sigue fuera de la campaña: falló la conexión', que: '1 quitado de la campaña' });
  });
  test('varios, con miles', () => {
    expect(textosNoVolvieron(1200)).toEqual({ nota: '1.200 no volvieron: falló la conexión. Deshacer los vuelve a intentar.',
      aviso: '1.200 siguen fuera de la campaña: falló la conexión', que: '1.200 quitados de la campaña' });
  });
});
