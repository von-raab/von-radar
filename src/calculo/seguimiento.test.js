import { describe, test, expect } from 'vitest';
import { ESTADOS, ESTADO_LBL, estadoDe, cifrasCampana, piezasDe, piezasTxt, pasosIniciales, creadoresDeCampana,
  cifrasDeCampana, piezasRegistradas, medidosDe, piezasDelReporte } from './seguimiento.js';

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
  test('los tres estados tienen su nombre', () => {
    expect(ESTADOS.map(e => ESTADO_LBL[e])).toEqual(['Invitado', 'Aceptó', 'Publicó']);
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
    expect(cifrasCampana([])).toMatchObject({ invitados: 0, piezas: null, comprometidas: 0, alcance: null, emv: null });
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
