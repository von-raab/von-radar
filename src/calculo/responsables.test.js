// S81: lo puro de los responsables de campañas y propuestas.
import { describe, test, expect } from 'vitest';
import { responsablesDe, idsACargo, puedeCambiarResponsables, personasACargo, porAsignar, nombreDe,
  efectoAsignacion, textoAsignacion, recursoDe, panelEquipo, ALGUIEN_EQUIPO, VISTA_EQUIPO } from './responsables.js';

const EQUIPO = [
  { user_id: 'u-ana', nombre: 'Ana' }, { user_id: 'u-beto', nombre: 'Beto' }, { user_id: 'u-caro', nombre: 'Caro' },
];
const FILAS = [
  { id: 1, campana_id: 'c1', propuesta_id: null, user_id: 'u-ana', agregado_por: 'u-ana' },
  { id: 2, campana_id: 'c1', propuesta_id: null, user_id: 'u-beto', agregado_por: 'u-ana' },
  { id: 3, campana_id: null, propuesta_id: 7, user_id: 'u-beto', agregado_por: 'u-beto' },
  { id: 4, campana_id: 'c2', propuesta_id: null, user_id: 'u-caro', agregado_por: 'u-caro' },
];

describe('responsablesDe', () => {
  test('las filas de una campaña o de una propuesta, comparando el id como texto', () => {
    expect(responsablesDe(FILAS, { campana: 'c1' }).map(f => f.id)).toEqual([1, 2]);
    expect(responsablesDe(FILAS, { propuesta: '7' }).map(f => f.id)).toEqual([3]);
    expect(responsablesDe(FILAS, { propuesta: 7 }).map(f => f.id)).toEqual([3]);
  });
  test('sin recurso o sin filas, ninguna', () => {
    expect(responsablesDe(FILAS, {})).toEqual([]);
    expect(responsablesDe(undefined, { campana: 'c1' })).toEqual([]);
    expect(responsablesDe(FILAS, { campana: null })).toEqual([]);
  });
});

describe('idsACargo', () => {
  test('las campañas y propuestas donde esa persona es responsable', () => {
    const a = idsACargo(FILAS, 'u-beto');
    expect([...a.campanas]).toEqual(['c1']);
    expect([...a.propuestas]).toEqual(['7']);
  });
  test('sin quien, nada', () => {
    const a = idsACargo(FILAS, null);
    expect(a.campanas.size + a.propuestas.size).toBe(0);
  });
});

describe('puedeCambiarResponsables', () => {
  test('un admin siempre; quien creó la campaña o es dueño de la propuesta, también', () => {
    expect(puedeCambiarResponsables({ created_by: 'u-ana' }, { id: 'u-caro', rol: 'admin' })).toBe(true);
    expect(puedeCambiarResponsables({ created_by: 'u-ana' }, { id: 'u-ana', rol: 'equipo' })).toBe(true);
    expect(puedeCambiarResponsables({ owner: 'u-beto' }, { id: 'u-beto', rol: 'equipo' })).toBe(true);
  });
  test('un responsable que no la creó, no; ni nadie en una importada (sin autor) salvo el admin', () => {
    expect(puedeCambiarResponsables({ created_by: 'u-ana' }, { id: 'u-beto', rol: 'equipo' })).toBe(false);
    expect(puedeCambiarResponsables({ created_by: null }, { id: 'u-beto', rol: 'equipo' })).toBe(false);
    expect(puedeCambiarResponsables({ created_by: null }, { id: undefined, rol: 'equipo' })).toBe(false);
    expect(puedeCambiarResponsables(null, { id: 'u-ana', rol: 'equipo' })).toBe(false);
  });
});

describe('personasACargo y porAsignar', () => {
  test('quien la creó va primero y marcado; el resto por nombre', () => {
    const filas = [...responsablesDe(FILAS, { campana: 'c1' }), { id: 9, campana_id: 'c1', user_id: 'u-caro' }];
    expect(personasACargo(filas, EQUIPO, 'u-beto')).toEqual([
      { id: 2, user_id: 'u-beto', nombre: 'Beto', creo: true },
      { id: 1, user_id: 'u-ana', nombre: 'Ana', creo: false },
      { id: 9, user_id: 'u-caro', nombre: 'Caro', creo: false },
    ]);
  });
  test('alguien que no está en la lista del equipo sale como "Alguien del equipo"', () => {
    expect(personasACargo([{ id: 5, user_id: 'u-x' }], EQUIPO, null)[0].nombre).toBe(ALGUIEN_EQUIPO);
    expect(nombreDe(EQUIPO, 'u-x')).toBe(ALGUIEN_EQUIPO);
    expect(nombreDe([{ user_id: 'u-y', nombre: '  ' }], 'u-y')).toBe(ALGUIEN_EQUIPO);
    expect(nombreDe(EQUIPO, 'u-ana')).toBe('Ana');
  });
  test('candidatos: el equipo que todavía no está a cargo, por nombre', () => {
    expect(porAsignar(EQUIPO, responsablesDe(FILAS, { campana: 'c1' }))).toEqual([{ user_id: 'u-caro', nombre: 'Caro' }]);
    expect(porAsignar(EQUIPO, []).map(m => m.nombre)).toEqual(['Ana', 'Beto', 'Caro']);
    expect(porAsignar(undefined, [])).toEqual([]);
  });
});

describe('efectoAsignacion y textoAsignacion', () => {
  const ins = (nueva) => ({ tabla: 'responsables', tipo: 'INSERT', nueva, vieja: null });
  test('otra persona me agregó: asignado', () => {
    expect(efectoAsignacion(ins({ id: 10, campana_id: 'c9', user_id: 'u-beto', agregado_por: 'u-ana' }), 'u-beto', FILAS)).toBe('asignado');
  });
  test('lo que hice yo (agregar a otro, o quedar al crear) es propio', () => {
    expect(efectoAsignacion(ins({ id: 10, campana_id: 'c9', user_id: 'u-beto', agregado_por: 'u-ana' }), 'u-ana', FILAS)).toBe('propio');
    expect(efectoAsignacion(ins({ id: 11, campana_id: 'c9', user_id: 'u-ana', agregado_por: 'u-ana' }), 'u-ana', FILAS)).toBe('propio');
  });
  test('alguien agregó a un tercero en algo que veo: otro', () => {
    expect(efectoAsignacion(ins({ id: 10, campana_id: 'c1', user_id: 'u-caro', agregado_por: 'u-ana' }), 'u-beto', FILAS)).toBe('otro');
  });
  test('un DELETE trae solo el id: quitado si la fila en memoria era mía, otro si era de alguien más, nada si no la tenía', () => {
    const del = id => ({ tabla: 'responsables', tipo: 'DELETE', nueva: null, vieja: { id } });
    expect(efectoAsignacion(del(2), 'u-beto', FILAS)).toBe('quitado');
    expect(efectoAsignacion(del(1), 'u-beto', FILAS)).toBe('otro');
    expect(efectoAsignacion(del(99), 'u-beto', FILAS)).toBe('nada');
  });
  test('recursoDe dice de qué es la fila', () => {
    expect(recursoDe(FILAS[0])).toEqual({ tipo: 'campana', id: 'c1' });
    expect(recursoDe(FILAS[2])).toEqual({ tipo: 'propuesta', id: 7 });
    expect(recursoDe(null)).toBe(null);
  });
  test('el aviso nombra el recurso, o dice de qué tipo es si no hay nombre', () => {
    expect(textoAsignacion('asignado', 'campana', 'Verano')).toBe('Te asignaron a «Verano»');
    expect(textoAsignacion('asignado', 'propuesta', null)).toBe('Te asignaron a una propuesta');
    expect(textoAsignacion('asignado', 'campana', '')).toBe('Te asignaron a una campaña');
    expect(textoAsignacion('quitado', 'campana', 'Verano')).toBe('Ya no eres responsable de «Verano»');
    expect(textoAsignacion('otro', 'campana', 'Verano')).toBe('');
  });
});

describe('panelEquipo', () => {
  const HOY = '2026-11-16';
  const campanas = [
    { id: 'c1', nombre: 'Uno', cliente: 'Marca', hasta: '2026-12-01', created_by: 'u-ana' },
    { id: 'c2', nombre: 'Dos', hasta: '2026-11-01', created_by: 'u-caro' },                 // terminó
    { id: 'c3', nombre: 'Tres', hasta: null, created_by: 'u-caro', archivada_en: '2026-11-02T00:00:00Z' },
    { id: 'c4', nombre: 'Cuatro', hasta: null, created_by: 'u-caro' },                      // sin fila en responsables
    { id: 'imp', nombre: 'Importada', hasta: null, created_by: null },
  ];
  const propuestas = [
    { id: 7, nombre: 'P siete', estado: 'enviada', owner: 'u-beto' },
    { id: 8, nombre: 'P ocho', estado: 'aprobada', owner: 'u-beto' },
    { id: 9, nombre: 'P nueve', estado: 'borrador', owner: 'u-ana' },
  ];
  const pasos = [
    { id: 1, campana_id: 'c1', paso: 'Despachar', vence: '2026-11-10', hecho_at: null, responsable: null },
    { id: 2, campana_id: 'c1', paso: 'Seguimiento', vence: '2026-11-20', hecho_at: null, responsable: 'u-caro' },
    { id: 3, campana_id: 'c1', paso: 'Hecho', vence: '2026-11-01', hecho_at: '2026-11-01T10:00:00Z', responsable: null },
    { id: 4, campana_id: 'c3', paso: 'De una archivada', vence: null, hecho_at: null, responsable: null },
  ];
  const panel = panelEquipo({ equipo: EQUIPO, responsables: FILAS, campanas, propuestas, pasos, hoy: HOY });
  const de = id => panel.find(x => x.user_id === id);

  test('una entrada por persona del equipo, por nombre', () => {
    expect(panel.map(x => x.nombre)).toEqual(['Ana', 'Beto', 'Caro']);
  });
  test('campañas activas: donde es responsable o que creó, sin las terminadas ni las archivadas', () => {
    expect(de('u-ana').campanas.map(c => c.id)).toEqual(['c1']);
    expect(de('u-beto').campanas.map(c => c.id)).toEqual(['c1']);
    expect(de('u-caro').campanas.map(c => c.id)).toEqual(['c4']);
    expect(de('u-beto').campanas[0]).toMatchObject({ nombre: 'Uno', cliente: 'Marca', hasta: '2026-12-01', asignada: true });
    expect(de('u-ana').campanas[0].asignada).toBe(false);
  });
  test('propuestas abiertas: borrador o enviada, propias o a cargo', () => {
    expect(de('u-beto').propuestas.map(x => x.id)).toEqual([7]);
    expect(de('u-ana').propuestas.map(x => x.id)).toEqual([9]);
    expect(de('u-caro').propuestas).toEqual([]);
  });
  test('tareas pendientes: las asignadas a esa persona y, sin asignar, las de sus campañas activas; lo vencido primero', () => {
    expect(de('u-ana').tareas.map(t => t.id)).toEqual([1]);
    expect(de('u-beto').tareas.map(t => t.id)).toEqual([1]);
    expect(de('u-caro').tareas.map(t => t.id)).toEqual([2]);
    expect(de('u-ana').tareas[0]).toMatchObject({ paso: 'Despachar', campana: 'Uno', campana_id: 'c1', vencida: true });
    expect(de('u-caro').tareas[0].vencida).toBe(false);
  });
  test('los totales de arriba', () => {
    expect(de('u-beto').totales).toEqual({ campanas: 1, propuestas: 1, tareas: 1, vencidas: 1 });
  });
  test('sin datos no falla', () => {
    expect(panelEquipo({ equipo: [], responsables: [], campanas: [], propuestas: [], pasos: [], hoy: HOY })).toEqual([]);
    expect(panelEquipo({ equipo: EQUIPO, hoy: HOY }).every(x => x.totales.campanas === 0)).toBe(true);
  });
});

test('la vista Equipo se llama así y es solo para admin (S79 la integra con permisos.js)', () => {
  expect(VISTA_EQUIPO).toEqual({ vista: 'equipo', soloAdmin: true });
});

/* ---------- S84: el responsable de cada creador en la campaña ---------- */
import { responsableDeCreador, soloMios, inicialesDe, textoLoteAsignar, creadorAsignado, textoCreadoresAsignados,
  SIN_RESPONSABLE } from './responsables.js';

describe('responsableDeCreador y soloMios (S84)', () => {
  const filas = [
    { p: { id: 'a' }, h: { resp: 'u-ana' } },
    { p: { id: 'b' }, h: { resp: null } },
    { p: { id: 'c' }, h: {} },
    { p: { id: 'd' }, h: { resp: 'u-beto' } },
  ];
  test('el responsable de la fila, o null', () => {
    expect(responsableDeCreador(filas[0].h)).toBe('u-ana');
    expect(responsableDeCreador(filas[1].h)).toBe(null);
    expect(responsableDeCreador(filas[2].h)).toBe(null);
    expect(responsableDeCreador({ resp: '' })).toBe(null);
    expect(responsableDeCreador(null)).toBe(null);
  });
  test('"Solo los míos": los creadores asignados a quien mira', () => {
    expect(soloMios(filas, 'u-ana').map(f => f.p.id)).toEqual(['a']);
    expect(soloMios(filas, 'u-caro')).toEqual([]);
    expect(soloMios(filas, null)).toEqual([]);
  });
});

describe('inicialesDe (S84)', () => {
  test('dos letras: la primera de las dos primeras palabras', () => {
    expect(inicialesDe('Ana Pérez')).toBe('AP');
    expect(inicialesDe('beto')).toBe('B');
    expect(inicialesDe('  María José Soto ')).toBe('MJ');
    expect(inicialesDe('Ángela ñandú')).toBe('ÁÑ');
  });
  test('sin nombre o "Alguien del equipo", un signo', () => {
    expect(inicialesDe('')).toBe('?');
    expect(inicialesDe(null)).toBe('?');
    expect(inicialesDe(ALGUIEN_EQUIPO)).toBe('?');
  });
});

describe('textoLoteAsignar (S84)', () => {
  test('a quién y cuántos', () => {
    expect(textoLoteAsignar(3, 'Ana')).toBe('3 asignados a Ana');
    expect(textoLoteAsignar(1, 'Ana')).toBe('1 asignado a Ana');
    expect(textoLoteAsignar(3, 'Ana', 2)).toBe('3 asignados a Ana; 2 ya estaban con Ana');
  });
  test('sin responsable', () => {
    expect(textoLoteAsignar(4, null)).toBe('4 quedaron sin responsable');
    expect(textoLoteAsignar(1, null)).toBe('1 quedó sin responsable');
  });
  test('ninguno cambió', () => {
    expect(textoLoteAsignar(0, 'Ana', 3)).toBe('Ninguno cambió: los 3 ya estaban con Ana');
    expect(textoLoteAsignar(0, null, 1)).toBe('Ninguno cambió: ya estaba sin responsable');
  });
  test('la opción "Sin responsable" del selector', () => {
    expect(SIN_RESPONSABLE).toEqual({ v: 'nadie', l: 'Sin responsable' });
  });
});

describe('creadorAsignado y textoCreadoresAsignados (S84, en vivo)', () => {
  const cambio = (nueva, tipo = 'UPDATE') => ({ tabla: 'campana_creadores', tipo, nueva, vieja: {} });
  test('otra persona me dejó a cargo de un creador que no tenía', () => {
    expect(creadorAsignado(cambio({ responsable: 'u-yo', updated_by: 'u-ana' }), 'u-yo', { responsable: null })).toBe(true);
    expect(creadorAsignado(cambio({ responsable: 'u-yo', updated_by: 'u-ana' }), 'u-yo', undefined)).toBe(true);
  });
  test('no: lo hice yo, ya lo tenía, es de otra persona, se borró o es otra tabla', () => {
    expect(creadorAsignado(cambio({ responsable: 'u-yo', updated_by: 'u-yo' }), 'u-yo', null)).toBe(false);
    expect(creadorAsignado(cambio({ responsable: 'u-yo', updated_by: 'u-ana' }), 'u-yo', { responsable: 'u-yo' })).toBe(false);
    expect(creadorAsignado(cambio({ responsable: 'u-beto', updated_by: 'u-ana' }), 'u-yo', null)).toBe(false);
    expect(creadorAsignado(cambio(null, 'DELETE'), 'u-yo', { responsable: null })).toBe(false);
    expect(creadorAsignado({ ...cambio({ responsable: 'u-yo', updated_by: 'u-ana' }), tabla: 'campanas' }, 'u-yo', null)).toBe(false);
    expect(creadorAsignado(cambio({ responsable: 'u-yo', updated_by: 'u-ana' }), null, null)).toBe(false);
  });
  test('el aviso', () => {
    expect(textoCreadoresAsignados(3, 'Verano')).toBe('Te asignaron 3 creadores en «Verano»');
    expect(textoCreadoresAsignados(1, 'Verano')).toBe('Te asignaron 1 creador en «Verano»');
    expect(textoCreadoresAsignados(2, '')).toBe('Te asignaron 2 creadores en una campaña');
  });
});

import { textoAsignarUno } from './responsables.js';
describe('textoAsignarUno (S84, el selector de la fila)', () => {
  test('a quién quedó o que quedó sin nadie', () => {
    expect(textoAsignarUno('ana', 'Beto Soto')).toBe('@ana: a cargo de Beto Soto');
    expect(textoAsignarUno('@ana', null)).toBe('@ana: sin responsable');
    expect(textoAsignarUno('', 'Beto')).toBe('Un creador: a cargo de Beto');
  });
});
