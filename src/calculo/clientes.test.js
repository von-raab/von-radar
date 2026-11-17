import { describe, test, expect } from 'vitest';
import { claveCliente, agruparClientes, SIN_CLIENTE, PERIODOS_CLIENTE, rangoCliente, fechaCampana, resumenCliente,
  panelClientes, variacion, filasExcelCliente, nombreExcelCliente, MAX_MEJORES } from './clientes.js';
import { cifrasDeCampana } from './seguimiento.js';

// Todo sintético: clientes, campañas y creadores inventados.
const camp = (id, cliente, desde, extra = {}) => ({ id, nombre: 'Campaña ' + id, tipo: 'campana', cliente, desde,
  hasta: null, ...extra });
const persona = (id, hist = [], top_posts = []) => ({ id, u: 'sint_' + id, hist, top_posts });
const h = (cid, o = {}) => ({ cid, act: 1, pub: 2, imp: 1000, emv: 5000, ...o });

describe('claveCliente', () => {
  test('agrupa sin mayúsculas, acentos ni espacios de más', () => {
    expect(claveCliente('  Café  Ficticio ')).toBe('cafe ficticio');
    expect(claveCliente('CAFE FICTICIO')).toBe('cafe ficticio');
  });
  test('vacío, null o solo espacios: la clave vacía (Sin cliente)', () => {
    expect(claveCliente(null)).toBe('');
    expect(claveCliente('   ')).toBe('');
  });
});

describe('agruparClientes', () => {
  test('junta las variantes y muestra el nombre más frecuente', () => {
    const g = agruparClientes([camp('a', 'Café Ficticio', null), camp('b', 'cafe ficticio ', null),
      camp('c', 'Café Ficticio', null), camp('d', 'Otra Marca', null)]);
    expect(g.map(x => [x.clave, x.nombre, x.campanas.map(c => c.id)])).toEqual([
      ['cafe ficticio', 'Café Ficticio', ['a', 'b', 'c']],
      ['otra marca', 'Otra Marca', ['d']],
    ]);
  });
  test('las campañas sin cliente van a "Sin cliente", al final', () => {
    const g = agruparClientes([camp('a', '', null), camp('b', 'Zeta', null), camp('c', null, null)]);
    expect(g.map(x => x.nombre)).toEqual(['Zeta', SIN_CLIENTE]);
    expect(g[1].clave).toBe('');
  });
  test('un empate en frecuencia se queda con la primera forma vista', () => {
    expect(agruparClientes([camp('a', 'marca uno', null), camp('b', 'Marca Uno', null)])[0].nombre).toBe('marca uno');
  });
  test('los pools de scouting no son campañas: no cuentan', () => {
    expect(agruparClientes([camp('a', 'X', null, { tipo: 'pool_scouting' })])).toEqual([]);
  });
});

describe('fechaCampana', () => {
  test('el inicio; si no, el término; si no, la carga', () => {
    expect(fechaCampana({ desde: '2026-01-02', hasta: '2026-02-01' })).toBe('2026-01-02');
    expect(fechaCampana({ desde: null, hasta: '2026-02-01' })).toBe('2026-02-01');
    expect(fechaCampana({ carga: '2026-03-04T10:00:00Z' })).toBe('2026-03-04');
    expect(fechaCampana({})).toBe(null);
  });
});

describe('rangoCliente', () => {
  const hoy = '2026-11-05';
  test('los períodos que se ofrecen', () => {
    expect(PERIODOS_CLIENTE.map(p => p[0])).toEqual(['todo', '12m', 'anio', '90d']);
  });
  test('todo: sin límites ni período anterior', () => {
    expect(rangoCliente('todo', hoy)).toEqual({ desde: null, hasta: null, antes: null });
  });
  test('12 meses: hasta hoy, y el anterior son los 12 meses de antes', () => {
    expect(rangoCliente('12m', hoy)).toEqual({ desde: '2025-11-06', hasta: hoy,
      antes: { desde: '2024-11-06', hasta: '2025-11-05' } });
  });
  test('este año: desde el 1 de enero, comparado con el mismo tramo del año pasado', () => {
    expect(rangoCliente('anio', hoy)).toEqual({ desde: '2026-01-01', hasta: hoy,
      antes: { desde: '2025-01-01', hasta: '2025-11-05' } });
  });
  test('90 días: hoy cuenta como uno', () => {
    expect(rangoCliente('90d', hoy)).toEqual({ desde: '2026-08-08', hasta: hoy,
      antes: { desde: '2026-05-10', hasta: '2026-08-07' } });
  });
  test('un período desconocido es todo', () => {
    expect(rangoCliente('x', hoy)).toEqual({ desde: null, hasta: null, antes: null });
  });
});

describe('resumenCliente', () => {
  const c1 = camp('c1', 'Marca', '2026-08-01');
  const c2 = camp('c2', 'Marca', '2026-10-15');
  const personas = [
    persona('p1', [h('c1', { emv: 9000, imp: 3000, pub: 3 }), h('c2', { emv: 1000, imp: 500, pub: 1 })],
      [{ cid: 'c1', er: 0.04 }, { cid: 'c2', er: 0.06 }, { cid: 'otra', er: 0.9 }, { cid: 'c1', er: null }]),
    persona('p2', [h('c1', { emv: 2000, imp: 1000, pub: 1 })]),
    persona('p3', [h('c2', { act: 0, pub: 0, imp: 0, emv: 0, estado: 'invitado' })]),
    persona('p4', [h('otra', { emv: 99999 })]),
  ];

  test('suma las cifras de sus campañas: las mismas que la lista de Campañas', () => {
    const r = resumenCliente({ campanas: [c1, c2], personas });
    const k1 = cifrasDeCampana(personas, c1), k2 = cifrasDeCampana(personas, c2);
    expect(r.campanas).toBe(2);
    expect(r.piezas).toBe(k1.piezas + k2.piezas);
    expect(r.impresiones).toBe(k1.alcance + k2.alcance);
    expect(r.emv).toBe(k1.emv + k2.emv);
    expect(r.filas.map(f => [f.c.id, f.k.emv])).toEqual([['c2', k2.emv], ['c1', k1.emv]]);
  });
  test('los creadores se cuentan una vez aunque estén en dos campañas', () => {
    expect(resumenCliente({ campanas: [c1, c2], personas }).creadores).toBe(3);
  });
  test('2026-11-17: quien no aceptó no cuenta como creador del cliente ni como invitado de su campaña', () => {
    const conRechazo = [...personas, persona('p5', [h('c2', { act: 0, pub: 0, imp: 0, emv: 0, estado: 'rechazo' })])];
    const r = resumenCliente({ campanas: [c1, c2], personas: conRechazo });
    expect(r.creadores).toBe(3);
    expect(r.filas.find(f => f.c.id === 'c2').k).toMatchObject({ invitados: 2, rechazaron: 1 });
  });
  test('el ER medio es el promedio de las piezas con ER de sus campañas', () => {
    expect(resumenCliente({ campanas: [c1, c2], personas }).er).toBeCloseTo(0.05);
  });
  test('sin nada medido: piezas, impresiones, EMV y ER son null (se muestran "—")', () => {
    const r = resumenCliente({ campanas: [camp('c9', 'Marca', '2026-01-01')], personas });
    expect(r).toMatchObject({ campanas: 1, creadores: 0, piezas: null, impresiones: null, emv: null, er: null });
  });
  test('filtra por período con la fecha de la campaña', () => {
    const r = resumenCliente({ campanas: [c1, c2], personas, desde: '2026-10-01', hasta: '2026-10-31' });
    expect(r.campanas).toBe(1);
    expect(r.filas[0].c.id).toBe('c2');
    expect(r.emv).toBe(1000);
  });
  test('con período, una campaña sin fecha queda fuera', () => {
    const r = resumenCliente({ campanas: [camp('c0', 'Marca', null)], personas, desde: '2026-01-01', hasta: '2026-12-31' });
    expect(r.campanas).toBe(0);
  });
  test('la evolución mensual, mes a mes y sin huecos', () => {
    const r = resumenCliente({ campanas: [c1, c2], personas });
    expect(r.meses.map(m => [m.mes, m.emv])).toEqual([['2026-08', 11000], ['2026-09', 0], ['2026-10', 1000]]);
  });
  test('con período, los meses van del inicio al fin del período', () => {
    const r = resumenCliente({ campanas: [c1, c2], personas, desde: '2026-09-10', hasta: '2026-11-05' });
    expect(r.meses.map(m => m.mes)).toEqual(['2026-09', '2026-10', '2026-11']);
  });
  test('los mejores creadores, por EMV, con lo que sumaron en el cliente', () => {
    const r = resumenCliente({ campanas: [c1, c2], personas });
    expect(r.mejores.map(m => [m.p.id, m.emv, m.impresiones, m.piezas, m.campanas])).toEqual([
      ['p1', 10000, 3500, 4, 2], ['p2', 2000, 1000, 1, 1]]);
  });
  // S56: las piezas registradas en el Radar (top_posts con origen radar) suman como en la lista y la vista. S61: las de
  // un creador que el export ya trae medido (pub > 0) no se suman encima, tampoco a sus mejores creadores
  test('suma las piezas registradas en el Radar, igual que cifrasDeCampana, también a sus mejores creadores', () => {
    const conReg = personas.map(p => p.id === 'p3' ? { ...p, top_posts: [
      { cid: 'c2', origen: 'radar', impresiones: 400, emv_clp: 600, link: 'https://x.example/r1' }] }
      : p.id === 'p2' ? { ...p, top_posts: [
        { cid: 'c1', origen: 'radar', impresiones: 700, emv_clp: 900, link: 'https://x.example/r2' }] } : p);
    const r = resumenCliente({ campanas: [c1, c2], personas: conReg });
    const k1 = cifrasDeCampana(conReg, c1), k2 = cifrasDeCampana(conReg, c2);
    expect(k1).toEqual(cifrasDeCampana(personas, c1));   // p2 ya está medido: su pieza no suma
    expect(k2.emv).toBe(cifrasDeCampana(personas, c2).emv + 600);
    expect(r.emv).toBe(k1.emv + k2.emv);
    expect(r.impresiones).toBe(k1.alcance + k2.alcance);
    expect(r.piezas).toBe(k1.piezas + k2.piezas);
    expect(r.filas.find(f => f.c.id === 'c1').k).toEqual(k1);
    expect(r.mejores.find(m => m.p.id === 'p2')).toMatchObject({ emv: 2000, impresiones: 1000, piezas: 1 });
    expect(r.mejores.find(m => m.p.id === 'p3')).toMatchObject({ emv: 600, impresiones: 400, piezas: 1 });
  });
  // Revisión de código 2026-11-16, #12: en una invitación del Radar `pub` son las piezas comprometidas, no las publicadas
  // (piezasDe). Un creador con 3 comprometidas y 1 pieza registrada salía con 4 piezas en "Mejores creadores" mientras la
  // campaña decía 1 de 3.
  test('en "Mejores creadores" no cuenta como publicadas las piezas comprometidas de una invitación del Radar', () => {
    const cr = camp('cr', 'Marca', '2026-10-05');
    const invitado = persona('pi', [h('cr', { act: 0, pub: 3, imp: 0, emv: 0, piezas_por_formato: { Reel: 2, Story: 1 } })],
      [{ cid: 'cr', origen: 'radar', impresiones: 800, emv_clp: 1200, link: 'https://x.example/inv' }]);
    const k = cifrasDeCampana([invitado], cr);
    expect(k).toMatchObject({ piezas: 1, comprometidas: 3 });
    const r = resumenCliente({ campanas: [cr], personas: [invitado] });
    expect(r.piezas).toBe(1);
    expect(r.mejores).toHaveLength(1);
    expect(r.mejores[0]).toMatchObject({ emv: 1200, impresiones: 800, piezas: 1, campanas: 1 });
  });
  test('los mejores son a lo más MAX_MEJORES', () => {
    const muchos = Array.from({ length: MAX_MEJORES + 3 }, (_, i) => persona('m' + i, [h('c1', { emv: 100 + i })]));
    expect(resumenCliente({ campanas: [c1], personas: muchos }).mejores.length).toBe(MAX_MEJORES);
  });
});

describe('panelClientes', () => {
  const personas = [persona('p1', [h('a1', { emv: 4000 }), h('a0', { emv: 1000 })]), persona('p2', [h('b1', { emv: 500 })])];
  const campanas = [camp('a1', 'Alfa', '2026-10-01'), camp('a0', 'alfa', '2025-10-01'), camp('b1', 'Beta', '2026-09-01'),
    camp('pool', 'Gama', '2026-10-01', { tipo: 'pool_scouting' })];

  test('un cliente por nombre normalizado, ordenados por EMV del período', () => {
    const l = panelClientes({ campanas, personas, periodo: 'todo', hoy: '2026-11-05' });
    expect(l.map(x => [x.clave, x.nombre, x.r.emv])).toEqual([['alfa', 'Alfa', 5000], ['beta', 'Beta', 500]]);
    expect(l[0].antes).toBe(null);
  });
  test('con período: las cifras del período y las del anterior para comparar', () => {
    const l = panelClientes({ campanas, personas, periodo: '12m', hoy: '2026-11-05' });
    expect(l[0].r.emv).toBe(4000);
    expect(l[0].antes.emv).toBe(1000);
  });
  test('S68: las campañas archivadas no cuentan (y un cliente con solo archivadas no aparece)', () => {
    const conArch = [...campanas.slice(0, 2), { ...campanas[2], archivada_en: '2026-10-01T00:00:00Z' },
      { ...camp('a2', 'Alfa', '2026-10-02'), archivada_en: '2026-10-03T00:00:00Z' }];
    const l = panelClientes({ campanas: conArch, personas, periodo: 'todo', hoy: '2026-11-05' });
    expect(l.map(x => [x.clave, x.todas, x.r.campanas])).toEqual([['alfa', 2, 2]]);
  });
  test('un cliente sin campañas en el período no aparece', () => {
    const l = panelClientes({ campanas, personas, periodo: '90d', hoy: '2026-11-05' });
    expect(l.map(x => x.clave)).toEqual(['alfa', 'beta']);
    const l2 = panelClientes({ campanas, personas, periodo: '90d', hoy: '2027-06-01' });
    expect(l2).toEqual([]);
  });
});

describe('variacion', () => {
  test('el cambio relativo frente al período anterior', () => {
    expect(variacion(150, 100)).toBeCloseTo(0.5);
    expect(variacion(50, 100)).toBeCloseTo(-0.5);
  });
  test('sin base para comparar: null', () => {
    expect(variacion(10, 0)).toBe(null);
    expect(variacion(10, null)).toBe(null);
    expect(variacion(null, 10)).toBe(null);
  });
});

describe('filasExcelCliente', () => {
  test('la cabecera en negrita y una fila por campaña con sus cifras', () => {
    const c = camp('c1', 'Marca', '2026-08-01', { hasta: '2026-08-31' });
    const r = resumenCliente({ campanas: [c], personas: [persona('p1', [h('c1')])] });
    const f = filasExcelCliente(r);
    expect(f[0].every(x => x.fontWeight === 'bold')).toBe(true);
    expect(f[0].map(x => x.value)).toEqual(['Campaña', 'Desde', 'Hasta', 'Creadores', 'Publicaron', 'Piezas',
      'Impresiones', 'EMV']);
    expect(f[1].map(x => x.value)).toEqual(['Campaña c1', '2026-08-01', '2026-08-31', 1, 1, 2, 1000, 5000]);
    expect(f.length).toBe(2);
  });
  test('lo que no se midió queda como celda vacía, no como cero', () => {
    const r = resumenCliente({ campanas: [camp('c1', 'Marca', null)], personas: [] });
    expect(filasExcelCliente(r)[1].slice(5)).toEqual([{}, {}, {}]);
  });
  test('el nombre del archivo lleva el cliente y la fecha, sin caracteres raros', () => {
    expect(nombreExcelCliente('Marca / Uno', '2026-11-05')).toBe('Cliente Marca Uno 2026-11-05.xlsx');
  });
});
