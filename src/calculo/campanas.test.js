// estadoPropio y campanasDe (S31): el estado de una campaña propia por sus fechas, y cuáles son de quien entró.
import { describe, test, expect } from 'vitest';
import { estadoPropio, campanasDe, ultimaCampanaDe, ESTADO_PROPIO_LBL, estaArchivada, sinArchivadas, filtrarLista, FILTROS_LISTA, kpisCampanas,
  queArchivar, queCerrar, cerradaAMano, sePuedeCerrar, estadoEnLista, ESTADO_LBL, resumenLista, KPIS_LBL } from './campanas.js';

const HOY = '2026-10-29';

describe('estadoPropio', () => {
  test('terminada cuando la fecha de término ya pasó', () => {
    expect(estadoPropio({ desde: '2026-09-01', hasta: '2026-10-28' }, HOY)).toBe('terminada');
  });
  test('en curso el último día (hasta == hoy) y entre las dos fechas', () => {
    expect(estadoPropio({ desde: '2026-10-01', hasta: HOY }, HOY)).toBe('en_curso');
    expect(estadoPropio({ desde: HOY, hasta: '2026-11-28' }, HOY)).toBe('en_curso');
  });
  test('borrador si todavía no empieza o no tiene fecha de inicio', () => {
    expect(estadoPropio({ desde: '2026-11-02', hasta: '2026-12-01' }, HOY)).toBe('borrador');
    expect(estadoPropio({ desde: null, hasta: null }, HOY)).toBe('borrador');
    expect(estadoPropio({}, HOY)).toBe('borrador');
  });
  test('cada estado tiene su etiqueta', () => {
    for (const e of ['borrador', 'en_curso', 'terminada', 'cerrada']) expect(ESTADO_PROPIO_LBL[e]).toBeTruthy();
    expect(ESTADO_PROPIO_LBL.cerrada).toBe('Cerrada');
  });
  test('2026-11-18: cerrada a mano (extra.cerrada) es "cerrada", tenga las fechas que tenga; reabierta vuelve a sus fechas', () => {
    expect(estadoPropio({ desde: '2026-09-01', hasta: '2026-10-28', cerrada: true }, HOY)).toBe('cerrada');
    expect(estadoPropio({ desde: '2026-10-01', hasta: '2026-11-28', cerrada: true }, HOY)).toBe('cerrada');
    expect(estadoPropio({ desde: '2026-09-01', hasta: '2026-10-28', cerrada: false }, HOY)).toBe('terminada');
  });
});

describe('campanasDe', () => {
  const L = [
    { id: 'a', created_by: 'u1', updated_at: '2026-10-01T10:00:00Z' },
    { id: 'b', created_by: 'u2', updated_at: '2026-10-05T10:00:00Z' },
    { id: 'c', created_by: 'u1', updated_at: '2026-10-07T10:00:00Z' },
    { id: 'd', created_by: null, updated_at: '2026-10-09T10:00:00Z' },
  ];
  test('solo las creadas por esa persona, la más nueva primero', () => {
    expect(campanasDe(L, 'u1').map(c => c.id)).toEqual(['c', 'a']);
  });
  test('sin quien no hay ninguna, y una campaña sin autor no es de nadie', () => {
    expect(campanasDe(L, null)).toEqual([]);
    expect(campanasDe(L, undefined)).toEqual([]);
    expect(campanasDe(L, 'u3')).toEqual([]);
  });
  test('no cambia la lista que recibe', () => {
    const copia = L.map(c => ({ ...c }));
    campanasDe(L, 'u1');
    expect(L).toEqual(copia);
  });
  test('S81: con las que tiene a cargo, entran también las que no creó', () => {
    expect(campanasDe(L, 'u1', new Set(['b', 'x'])).map(c => c.id)).toEqual(['c', 'b', 'a']);
    expect(campanasDe(L, 'u3', new Set(['d'])).map(c => c.id)).toEqual(['d']);
    expect(campanasDe(L, null, new Set(['d']))).toEqual([]);
  });
  test('S68: una archivada no está entre "Tus campañas"', () => {
    const conArch = [...L, { id: 'e', created_by: 'u1', updated_at: '2026-10-10T10:00:00Z', archivada_en: '2026-10-11T10:00:00Z' }];
    expect(campanasDe(conArch, 'u1').map(c => c.id)).toEqual(['c', 'a']);
  });
});

// S68: archivar una campaña (campanas.archivada_en) la saca del Home, alertas, calendario, Clientes y el buscador.
describe('estaArchivada y sinArchivadas', () => {
  test('archivada si trae fecha de archivo; sin ella (null, vacía o sin la llave) no', () => {
    expect(estaArchivada({ archivada_en: '2026-11-09T12:00:00Z' })).toBe(true);
    expect(estaArchivada({ archivada_en: null })).toBe(false);
    expect(estaArchivada({ archivada_en: '' })).toBe(false);
    expect(estaArchivada({})).toBe(false);
  });
  test('sinArchivadas deja las demás, en el mismo orden, sin tocar la lista', () => {
    const L = [{ id: 'a' }, { id: 'b', archivada_en: '2026-11-01T00:00:00Z' }, { id: 'c', archivada_en: null }];
    const copia = L.map(c => ({ ...c }));
    expect(sinArchivadas(L).map(c => c.id)).toEqual(['a', 'c']);
    expect(L).toEqual(copia);
  });
});

describe('ultimaCampanaDe ("Seguir donde quedaste" del Home)', () => {
  const L = [
    { id: 'arch', updated_by: 'yo', updated_at: '2026-11-11T10:00:00Z', archivada_en: '2026-11-11T10:00:00Z' },
    { id: 'ajena', updated_by: 'otra', updated_at: '2026-11-10T10:00:00Z' },
    { id: 'mia', updated_by: 'yo', updated_at: '2026-11-09T10:00:00Z' },
    { id: 'vieja', updated_by: 'yo', updated_at: '2026-11-01T10:00:00Z' },
    { id: 'sin', updated_at: '2026-11-12T10:00:00Z' },
  ];
  test('la última que guardó esta persona, sin las archivadas (U4)', () => {
    expect(ultimaCampanaDe(L, 'yo')?.id).toBe('mia');
  });
  test('no importa el orden en que lleguen', () => {
    expect(ultimaCampanaDe([...L].reverse(), 'yo')?.id).toBe('mia');
  });
  test('sin nada suyo, o sin quién: null', () => {
    expect(ultimaCampanaDe(L, 'nadie')).toBeNull();
    expect(ultimaCampanaDe(L, null)).toBeNull();
    expect(ultimaCampanaDe([L[0]], 'yo')).toBeNull();
  });
});

describe('filtrarLista (la lista de Campañas)', () => {
  const est = c => c.e;
  const L = [{ id: 'a', e: 'activa' }, { id: 'f', e: 'fin' }, { id: 'p', e: 'pool' },
    { id: 'x', e: 'activa', archivada_en: '2026-11-01T00:00:00Z' }, { id: 'y', e: 'fin', archivada_en: '2026-11-02T00:00:00Z' }];
  test('"Todas" y los filtros por estado no traen las archivadas', () => {
    expect(filtrarLista(L, '', est).map(c => c.id)).toEqual(['a', 'f', 'p']);
    expect(filtrarLista(L, 'activa', est).map(c => c.id)).toEqual(['a']);
    expect(filtrarLista(L, 'fin', est).map(c => c.id)).toEqual(['f']);
  });
  test('"Archivadas" trae solo las archivadas, de cualquier estado', () => {
    expect(filtrarLista(L, 'archivada', est).map(c => c.id)).toEqual(['x', 'y']);
  });
  test('los filtros terminan en Archivadas', () => {
    expect(FILTROS_LISTA.map(([v]) => v)).toEqual(['', 'activa', 'fin', 'pool', 'archivada']);
  });
});

describe('kpisCampanas (los KPI del Home, S75)', () => {
  const estado = c => c.estado;
  test('cuenta activas y finalizadas sin las archivadas', () => {
    const cs = [
      { estado: 'activa' }, { estado: 'activa', archivada_en: '2026-11-01T00:00:00Z' },
      { estado: 'fin' }, { estado: 'fin' }, { estado: 'fin', archivada_en: '2026-10-01T00:00:00Z' },
      { estado: 'pool' },
    ];
    expect(kpisCampanas(cs, estado)).toEqual({ activas: 1, finalizadas: 2 });
  });
  test('sin campañas, ceros', () => {
    expect(kpisCampanas([], estado)).toEqual({ activas: 0, finalizadas: 0 });
  });
});

// 2026-11-17: el nombre de archivar y desarchivar en el historial de Deshacer
describe('cerrar a mano (2026-11-18)', () => {
  test('cerradaAMano: solo con cerrada === true (los resultados del export no cuentan acá)', () => {
    expect(cerradaAMano({ cerrada: true })).toBe(true);
    expect(cerradaAMano({ cerrada: false })).toBe(false);
    expect(cerradaAMano({ piezas: 12 })).toBe(false);
    expect(cerradaAMano(null)).toBe(false);
  });
  test('sePuedeCerrar: solo las armadas en el Radar y no archivadas (las del export se cierran solas)', () => {
    expect(sePuedeCerrar({ origen: 'radar' })).toBe(true);
    expect(sePuedeCerrar({ origen: 'radar', cerrada: true })).toBe(true);   // para reabrirla
    expect(sePuedeCerrar({ origen: 'base' })).toBe(false);
    expect(sePuedeCerrar({ origen: 'radar', archivada_en: '2026-11-18T10:00:00Z' })).toBe(false);
    expect(sePuedeCerrar(null)).toBe(false);
  });
  test('queCerrar: cómo se nombra en el historial de Deshacer', () => {
    expect(queCerrar('Navidad', true)).toBe('cerrar «Navidad»');
    expect(queCerrar('Navidad', false)).toBe('reabrir «Navidad»');
    expect(queCerrar('  ', true)).toBe('cerrar la campaña');
  });
});

describe('queArchivar', () => {
  test('dice qué se hizo y con qué campaña', () => {
    expect(queArchivar('Navidad', true)).toBe('archivar «Navidad»');
    expect(queArchivar('Navidad', false)).toBe('desarchivar «Navidad»');
    expect(queArchivar('', true)).toBe('archivar la campaña');
  });
});

// UX-13 (S117): la lista decía "Activa" y "Finalizada" donde el Home, la vista de la campaña y el calendario dicen "En
// curso" y "Terminada". Cada campaña lleva la palabra de su estado (ESTADO_PROPIO_LBL) en todas partes; los dos grupos
// de la lista y del Home (las que no terminaron y las que sí) se llaman "Sin terminar" y "Terminadas", sin otra palabra
// que parezca un estado. "1 pool", no "1 pools".
describe('UX-13: una palabra por estado', () => {
  test('en la lista, cada campaña con el estado que le da el Home; un pool de scouting, pool', () => {
    for (const c of [{ desde: '2026-10-01', hasta: '2026-11-30' }, { desde: '2026-11-01', hasta: '2026-11-30' },
      { desde: '2026-09-01', hasta: '2026-10-01' }, { desde: '2026-10-01', hasta: '2026-11-30', cerrada: true }, {}])
      expect(estadoEnLista({ tipo: 'campana', ...c }, HOY)).toBe(estadoPropio(c, HOY));
    expect(estadoEnLista({ tipo: 'pool_scouting' }, HOY)).toBe('pool');
  });
  test('ESTADO_LBL: las palabras de ESTADO_PROPIO_LBL y la del pool', () => {
    expect(ESTADO_LBL).toEqual({ ...ESTADO_PROPIO_LBL, pool: 'Pool de scouting' });
  });
  test('los grupos se llaman "Sin terminar" y "Terminadas" en los filtros y en los KPI del Home', () => {
    expect(FILTROS_LISTA).toEqual([['', 'Todas'], ['activa', 'Sin terminar'], ['fin', 'Terminadas'], ['pool', 'Pools'],
      ['archivada', 'Archivadas']]);
    expect(KPIS_LBL).toEqual({ activas: 'Campañas sin terminar', finalizadas: 'Campañas terminadas' });
    const palabras = [...Object.values(ESTADO_LBL), ...FILTROS_LISTA.map(([, l]) => l), ...Object.values(KPIS_LBL)].join(' ');
    expect(palabras).not.toMatch(/activa|finalizada/i);
  });
  test('resumenLista: singular y plural, también "1 pool"', () => {
    expect(resumenLista({ activas: 1, finalizadas: 1, pools: 1, total: 3 })).toBe('1 sin terminar · 1 terminada · 1 pool · 3 en total');
    expect(resumenLista({ activas: 2, finalizadas: 0, pools: 4, total: 6 })).toBe('2 sin terminar · 0 terminadas · 4 pools · 6 en total');
  });
});
