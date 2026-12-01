// "Mi día" (S88): qué le toca a cada persona hoy. Todo sintético: ids inventados, sin datos de contacto.
import { describe, test, expect } from 'vitest';
import { itemsMiDia, contarVencidos, resumenMiDia, cuandoItem, DIAS_MIDIA_DEF, cfgMiDia, queProximoPaso } from './midia.js';
import { diaDeChile } from './fechas.js';

const HOY = '2026-11-18';   // miércoles
const YO = 'u-yo', OTRA = 'u-otra', ADMIN = 'u-admin';

const camp = (id, extra = {}) => ({ id, nombre: `Campaña ${id}`, tipo: 'campana', desde: '2026-11-01', hasta: '2026-11-30',
  created_by: ADMIN, piezas: null, archivada_en: null, ...extra });
const resp = (id, campana_id, user_id) => ({ id, campana_id, propuesta_id: null, user_id });
const cre = (campana_id, persona_id, extra = {}) => ({ campana_id, persona_id, usuario: `sint_${persona_id}`, estado: 'acepto',
  responsable: null, ...extra });
const paso = (id, campana_id, vence, extra = {}) => ({ id, campana_id, paso: `Paso ${id}`, vence, hecho_at: null,
  responsable: null, ...extra });
const pieza = (id, campana_id, persona_id, fecha, extra = {}) => ({ id, campana_id, persona_id, formato: 'Reel', red: 'INSTA',
  fecha, estado: 'pendiente', pieza_id: null, ...extra });

// Una campaña "c1" con YO y OTRA como responsables
const base = (extra = {}) => ({
  yo: YO, hoy: HOY,
  campanas: [camp('c1')],
  responsables: [resp(1, 'c1', YO), resp(2, 'c1', OTRA)],
  creadores: [], pasos: [], plan: [], piezas: [], propuestas: [], esperando: [], despachos: [], recordatorios: [],
  ...extra,
});
const ids = l => l.map(x => x.id);

describe('los pasos', () => {
  test('vencido, hoy y próximos 7 días; lo que vence en 8 días no sale; el hecho tampoco', () => {
    const r = itemsMiDia(base({ pasos: [
      paso(1, 'c1', '2026-11-15'), paso(2, 'c1', HOY), paso(3, 'c1', '2026-11-25'), paso(4, 'c1', '2026-11-26'),
      paso(5, 'c1', '2026-11-10', { hecho_at: '2026-11-11T10:00:00Z' }), paso(6, 'c1', '2026-11-19'),
    ] }));
    expect(ids(r.vencido)).toEqual(['paso:1']);
    expect(ids(r.hoy)).toEqual(['paso:2']);
    expect(ids(r.proximos)).toEqual(['paso:6', 'paso:3']);
    expect(r.vencido[0]).toMatchObject({ tipo: 'paso', titulo: 'Paso 1', donde: 'Campaña c1', fecha: '2026-11-15', dias: -3,
      accion: 'hecho', campanaId: 'c1', pasoId: 1 });
  });
  test('un paso sin fecha nunca vence', () => {
    const r = itemsMiDia(base({ pasos: [paso(1, 'c1', null)] }));
    expect([...r.vencido, ...r.hoy, ...r.proximos]).toEqual([]);
  });
  test('con responsable, solo de esa persona; sin responsable, de los responsables de la campaña (la regla de Equipo)', () => {
    const pasos = [paso(1, 'c1', '2026-11-15', { responsable: OTRA }), paso(2, 'c1', '2026-11-16')];
    expect(ids(itemsMiDia(base({ pasos })).vencido)).toEqual(['paso:2']);
    expect(ids(itemsMiDia(base({ pasos, yo: OTRA })).vencido)).toEqual(['paso:1', 'paso:2']);
    // quien no está a cargo no ve el sin responsable
    expect(ids(itemsMiDia(base({ pasos, yo: 'u-tercera' })).vencido)).toEqual([]);
  });
  test('una campaña que creé también es mía, aunque no figure como responsable', () => {
    const r = itemsMiDia(base({ campanas: [camp('c2', { created_by: YO })], responsables: [], pasos: [paso(1, 'c2', HOY)] }));
    expect(ids(r.hoy)).toEqual(['paso:1']);
  });
  test('un paso a mi nombre sale aunque la campaña no sea mía', () => {
    const r = itemsMiDia(base({ campanas: [camp('c3')], responsables: [], pasos: [paso(1, 'c3', HOY, { responsable: YO })] }));
    expect(ids(r.hoy)).toEqual(['paso:1']);
  });
  test('una campaña archivada, cerrada o un pool no cuenta', () => {
    const r = itemsMiDia(base({
      campanas: [camp('c1', { archivada_en: '2026-11-17T00:00:00Z' }), camp('c2', { cerrada: true, created_by: YO }),
        camp('c3', { piezas: 12, created_by: YO }), camp('c4', { tipo: 'pool_scouting', created_by: YO })],
      pasos: [paso(1, 'c1', '2026-11-15'), paso(2, 'c2', '2026-11-15'), paso(3, 'c3', '2026-11-15'), paso(4, 'c4', '2026-11-15')],
    }));
    expect(r.vencido).toEqual([]);
  });
  test('una campaña que terminó pero sigue sin cerrar sí cuenta (como las alertas)', () => {
    const r = itemsMiDia(base({ campanas: [camp('c1', { hasta: '2026-11-10' })], pasos: [paso(1, 'c1', '2026-11-09')] }));
    expect(ids(r.vencido)).toEqual(['paso:1']);
  });
  test('cambio de mes: el 30 de noviembre, el 1 de diciembre es mañana y el 7 entra; el 8 no', () => {
    const r = itemsMiDia(base({ hoy: '2026-11-30', campanas: [camp('c1', { hasta: '2026-12-31' })],
      pasos: [paso(1, 'c1', '2026-12-01'), paso(2, 'c1', '2026-12-07'), paso(3, 'c1', '2026-12-08'), paso(4, 'c1', '2026-11-29')] }));
    expect(r.proximos.map(x => [x.id, x.dias])).toEqual([['paso:1', 1], ['paso:2', 7]]);
    expect(r.vencido.map(x => [x.id, x.dias])).toEqual([['paso:4', -1]]);
  });
});

describe('las piezas comprometidas', () => {
  test('pendiente con su fecha: vencida, hoy o próxima; publicada o sin fecha, no', () => {
    const r = itemsMiDia(base({
      creadores: [cre('c1', 'p1')],
      plan: [pieza(1, 'c1', 'p1', '2026-11-12'), pieza(2, 'c1', 'p1', HOY), pieza(3, 'c1', 'p1', '2026-11-20'),
        pieza(4, 'c1', 'p1', '2026-11-10', { estado: 'publicada', pieza_id: 9 }), pieza(5, 'c1', 'p1', null)],
    }));
    expect(ids(r.vencido)).toEqual(['pieza:1']);
    expect(ids(r.hoy)).toEqual(['pieza:2']);
    expect(ids(r.proximos)).toEqual(['pieza:3']);
    expect(r.vencido[0]).toMatchObject({ tipo: 'pieza', titulo: 'Reel de @sint_p1', donde: 'Campaña c1', dias: -6,
      accion: 'mover', campanaId: 'c1', planId: 1, personaId: 'p1', usuario: 'sint_p1' });
  });
  test('un creador con responsable: lo suyo es solo de esa persona (no le llega al resto de la campaña)', () => {
    const datos = { creadores: [cre('c1', 'p1', { responsable: OTRA }), cre('c1', 'p2')],
      plan: [pieza(1, 'c1', 'p1', '2026-11-12'), pieza(2, 'c1', 'p2', '2026-11-12')] };
    expect(ids(itemsMiDia(base({ ...datos })).vencido)).toEqual(['pieza:2']);
    expect(ids(itemsMiDia(base({ ...datos, yo: OTRA })).vencido)).toEqual(['pieza:1', 'pieza:2']);
  });
  test('asignado a mí en una campaña que no es mía: me llega', () => {
    const r = itemsMiDia(base({ responsables: [], creadores: [cre('c1', 'p1', { responsable: YO })],
      plan: [pieza(1, 'c1', 'p1', '2026-11-12')] }));
    expect(ids(r.vencido)).toEqual(['pieza:1']);
  });
  test('un creador que no aceptó (rechazo) no cuenta', () => {
    const r = itemsMiDia(base({ creadores: [cre('c1', 'p1', { estado: 'rechazo' })], plan: [pieza(1, 'c1', 'p1', '2026-11-12')] }));
    expect(r.vencido).toEqual([]);
  });
  test('una fundida: la pieza de cualquiera de sus ids es del mismo creador', () => {
    const r = itemsMiDia(base({ responsables: [], creadores: [cre('c1', 'p1', { ids: ['p1', 'p1b'], responsable: YO })],
      plan: [pieza(1, 'c1', 'p1b', '2026-11-12')] }));
    expect(r.vencido.map(x => [x.id, x.personaId])).toEqual([['pieza:1', 'p1']]);
  });
  test('una campaña archivada o un pool no cuenta', () => {
    const r = itemsMiDia(base({ campanas: [camp('c1', { archivada_en: '2026-11-01T00:00:00Z' }), camp('c4', { tipo: 'pool_scouting' })],
      responsables: [resp(1, 'c1', YO), resp(3, 'c4', YO)],
      creadores: [cre('c1', 'p1'), cre('c4', 'p1')], plan: [pieza(1, 'c1', 'p1', '2026-11-12'), pieza(2, 'c4', 'p1', '2026-11-12')] }));
    expect(r.vencido).toEqual([]);
  });
});

describe('esperando al cliente: las propuestas', () => {
  const prop = (id, extra = {}) => ({ id, owner: YO, nombre: `Propuesta ${id}`, estado: 'enviada', ...extra });
  const esp = (propuesta_id, enviada_en, extra = {}) => ({ propuesta_id, enviada_en, ultima_respuesta: null, confirmada: false, ...extra });
  test('mía, enviada hace 3 días o más y sin respuesta: aparece; hace 2, no', () => {
    const r = itemsMiDia(base({ propuestas: [prop(1), prop(2)],
      esperando: [esp(1, '2026-11-15T15:00:00Z'), esp(2, '2026-11-16T15:00:00Z')] }));
    expect(ids(r.esperando)).toEqual(['propuesta:1']);
    expect(r.esperando[0]).toMatchObject({ tipo: 'propuesta', titulo: 'Propuesta 1', fecha: '2026-11-15', dias: -3,
      accion: 'copiar', propuestaId: 1 });
  });
  test('con respuesta del cliente, confirmada, sin enlace activo o en otro estado: no', () => {
    const r = itemsMiDia(base({ propuestas: [prop(1), prop(2), prop(3), prop(4, { estado: 'aprobada' })],
      esperando: [esp(1, '2026-11-01T15:00:00Z', { ultima_respuesta: '2026-11-02T10:00:00Z' }),
        esp(2, '2026-11-01T15:00:00Z', { confirmada: true }), esp(3, null), esp(4, '2026-11-01T15:00:00Z')] }));
    expect(r.esperando).toEqual([]);
  });
  test('de quien es: la dueña o una responsable; no la de otra persona', () => {
    const propuestas = [prop(1, { owner: OTRA }), prop(2, { owner: OTRA })];
    const r = itemsMiDia(base({ propuestas, responsables: [{ id: 9, campana_id: null, propuesta_id: 2, user_id: YO }],
      esperando: [esp(1, '2026-11-01T15:00:00Z'), esp(2, '2026-11-01T15:00:00Z')] }));
    expect(ids(r.esperando)).toEqual(['propuesta:2']);
  });
  test('los días se ajustan en Ajustes', () => {
    const r = itemsMiDia(base({ cfg: { dias_sin_respuesta: 1 }, propuestas: [prop(1)], esperando: [esp(1, '2026-11-17T15:00:00Z')] }));
    expect(ids(r.esperando)).toEqual(['propuesta:1']);
  });
  test('la fecha de envío es la de Chile: las 01:00 UTC del 16 son todavía el 15 en Santiago', () => {
    expect(diaDeChile('2026-11-16T01:00:00Z')).toBe('2026-11-15');
    expect(diaDeChile('2026-11-16T12:00:00Z')).toBe('2026-11-16');
    expect(diaDeChile(null)).toBe(null);
  });
});

describe('esperando: despachos entregados sin publicación (estimado)', () => {
  // c1 va del 1 al 30 de noviembre: un despacho del 3 se da por entregado el 8 y a los 7 días (el 15) sin pieza, aparece
  const des = (id, persona_id, fecha) => ({ id, persona_id, fecha });
  test('entregado hace 7 días o más sin publicación: aparece; con menos, no', () => {
    const r = itemsMiDia(base({ creadores: [cre('c1', 'p1'), cre('c1', 'p2')],
      despachos: [des(1, 'p1', '2026-11-03'), des(2, 'p2', '2026-11-07')] }));
    expect(ids(r.esperando)).toEqual(['despacho:c1:p1']);
    expect(r.esperando[0]).toMatchObject({ tipo: 'despacho', titulo: '@sint_p1 sin publicar', donde: 'Campaña c1',
      fecha: '2026-11-08', dias: -10, accion: 'abrir', campanaId: 'c1', personaId: 'p1' });
  });
  test('con una pieza publicada en esa campaña (o el estado Publicó), no aparece', () => {
    const r = itemsMiDia(base({ creadores: [cre('c1', 'p1'), cre('c1', 'p2', { estado: 'publico' })],
      piezas: [{ campana_id: 'c1', persona_id: 'p1' }],
      despachos: [des(1, 'p1', '2026-11-03'), des(2, 'p2', '2026-11-03')] }));
    expect(r.esperando).toEqual([]);
  });
  test('fuera del rango (antes de desde − 15 días o después de hasta) no cuenta', () => {
    const r = itemsMiDia(base({ campanas: [camp('c1', { desde: '2026-11-01', hasta: '2026-11-05' })], creadores: [cre('c1', 'p1')],
      despachos: [des(1, 'p1', '2026-10-15'), des(2, 'p1', '2026-11-06')] }));
    expect(r.esperando).toEqual([]);
    const dentro = itemsMiDia(base({ campanas: [camp('c1', { desde: '2026-11-01', hasta: '2026-11-05' })],
      creadores: [cre('c1', 'p1')], despachos: [des(1, 'p1', '2026-10-17')] }));
    expect(ids(dentro.esperando)).toEqual(['despacho:c1:p1']);
  });
  test('de dos despachos al mismo creador cuenta el más nuevo', () => {
    const r = itemsMiDia(base({ creadores: [cre('c1', 'p1')], despachos: [des(1, 'p1', '2026-11-01'), des(2, 'p1', '2026-11-10')] }));
    expect(r.esperando).toEqual([]);
  });
  test('la regla del responsable del creador también vale (y el rechazo no cuenta)', () => {
    const datos = { creadores: [cre('c1', 'p1', { responsable: OTRA }), cre('c1', 'p2', { estado: 'rechazo' })],
      despachos: [des(1, 'p1', '2026-11-03'), des(2, 'p2', '2026-11-03')] };
    expect(itemsMiDia(base(datos)).esperando).toEqual([]);
    expect(ids(itemsMiDia(base({ ...datos, yo: OTRA })).esperando)).toEqual(['despacho:c1:p1']);
  });
  test('una campaña sin fechas o archivada no cuenta', () => {
    const r = itemsMiDia(base({ campanas: [camp('c1', { desde: null })], creadores: [cre('c1', 'p1')],
      despachos: [des(1, 'p1', '2026-11-03')] }));
    expect(r.esperando).toEqual([]);
  });
});

describe('orden, recordatorios y resumen', () => {
  test('el más atrasado primero, mezclando pasos y piezas', () => {
    const r = itemsMiDia(base({ creadores: [cre('c1', 'p1')], pasos: [paso(1, 'c1', '2026-11-16'), paso(2, 'c1', '2026-11-10')],
      plan: [pieza(1, 'c1', 'p1', '2026-11-12')] }));
    expect(ids(r.vencido)).toEqual(['paso:2', 'pieza:1', 'paso:1']);
  });
  // S89: `para` es un instante (la hora de Chile decide el día); `sobre` es el nombre de la ficha (lo pone la vista)
  const rec = (id, para, extra = {}) => ({ id, persona_id: 'p1', texto: `Recordatorio ${id}`, para, pospuesto: 0,
    hecho_en: null, sobre: '@sint_p1', ...extra });
  test('S89: los recordatorios vencidos y de hoy entran a Vencido y Hoy; los próximos, a Recordatorios', () => {
    const r = itemsMiDia(base({ recordatorios: [
      rec(1, '2026-11-16T12:00:00Z'), rec(2, '2026-11-18T21:00:00Z'), rec(3, '2026-11-20T12:00:00Z'),
      rec(4, '2026-12-20T12:00:00Z'), rec(5, '2026-11-10T12:00:00Z', { hecho_en: '2026-11-10T13:00:00Z' }),
    ] }));
    expect(ids(r.vencido)).toEqual(['recordatorio:1']);
    expect(ids(r.hoy)).toEqual(['recordatorio:2']);
    expect(ids(r.recordatorios)).toEqual(['recordatorio:3', 'recordatorio:4']);
    expect(r.hoy[0]).toMatchObject({ tipo: 'recordatorio', titulo: 'Recordatorio 2', donde: '@sint_p1', fecha: HOY, dias: 0,
      hora: '18:00', accion: 'recordatorio', recordatorioId: 2, pospuesto: 0, ficha: { tipo: 'persona', id: 'p1' } });
  });
  test('S89: el día es el de Chile (las 23:30 del 18 en Chile son el 19 en UTC)', () => {
    const r = itemsMiDia(base({ recordatorios: [rec(1, '2026-11-19T02:30:00Z')] }));
    expect(ids(r.hoy)).toEqual(['recordatorio:1']);
    expect(r.hoy[0].hora).toBe('23:30');
  });
  test('S89: sin texto, el título nombra la ficha; los vencidos cuentan en la barra', () => {
    const r = itemsMiDia(base({ recordatorios: [rec(1, '2026-11-17T12:00:00Z', { texto: null, campana_id: 'c1', persona_id: null,
      sobre: 'Campaña c1', pospuesto: 2 })] }));
    expect(r.vencido[0]).toMatchObject({ titulo: 'Recordatorio sobre Campaña c1', pospuesto: 2, ficha: { tipo: 'campana', id: 'c1' } });
    expect(contarVencidos(r)).toBe(1);
  });
  test('sin nada, todo vacío', () => {
    expect(itemsMiDia(base())).toEqual({ vencido: [], hoy: [], proximos: [], esperando: [], recordatorios: [], revisar: [],
      cambios: [] });
  });
  test('contarVencidos y la línea del Home', () => {
    const r = itemsMiDia(base({ pasos: [paso(1, 'c1', '2026-11-10'), paso(2, 'c1', '2026-11-11'), paso(3, 'c1', HOY)] }));
    expect(contarVencidos(r)).toBe(2);
    expect(resumenMiDia(r)).toBe('Mi día: 2 vencidos · 1 para hoy');
    expect(resumenMiDia(itemsMiDia(base({ pasos: [paso(1, 'c1', '2026-11-10')] })))).toBe('Mi día: 1 vencido');
    expect(resumenMiDia(itemsMiDia(base({ pasos: [paso(1, 'c1', HOY)] })))).toBe('Mi día: 1 para hoy');
    expect(resumenMiDia(itemsMiDia(base()))).toBe(null);
  });
  test('cuándo, en palabras', () => {
    expect(cuandoItem({ tipo: 'paso', dias: -3 })).toBe('Venció hace 3 días');
    expect(cuandoItem({ tipo: 'pieza', dias: -1 })).toBe('Venció ayer');
    expect(cuandoItem({ tipo: 'paso', dias: 0 })).toBe('Vence hoy');
    expect(cuandoItem({ tipo: 'paso', dias: 1 })).toBe('Vence mañana');
    expect(cuandoItem({ tipo: 'pieza', dias: 5 })).toBe('Vence en 5 días');
    expect(cuandoItem({ tipo: 'propuesta', dias: -4 })).toBe('Enviada hace 4 días, sin respuesta');
    expect(cuandoItem({ tipo: 'despacho', dias: -9 })).toBe('Entregado hace 9 días (estimado), sin publicar');
    expect(cuandoItem({ tipo: 'propuesta', dias: 0 })).toBe('Enviada hoy, sin respuesta');
    expect(cuandoItem({ tipo: 'propuesta', dias: -1 })).toBe('Enviada ayer, sin respuesta');
    expect(cuandoItem({ tipo: 'despacho', dias: 0 })).toBe('Entregado hoy (estimado), sin publicar');
    expect(cuandoItem({ tipo: 'recordatorio', dias: 0 })).toBe('Hoy');
    expect(cuandoItem({ tipo: 'recordatorio', dias: 2 })).toBe('En 2 días');
    expect(cuandoItem({ tipo: 'recordatorio', dias: 0, hora: '18:00' })).toBe('Hoy, 18:00');
    expect(cuandoItem({ tipo: 'recordatorio', dias: 1, hora: '9:00' })).toBe('Mañana, 9:00');
    expect(cuandoItem({ tipo: 'recordatorio', dias: 3, hora: '9:00' })).toBe('En 3 días, 9:00');
    expect(cuandoItem({ tipo: 'recordatorio', dias: -2, hora: '9:00' })).toBe('Era para hace 2 días');
  });
});

describe('los ajustes y el Deshacer', () => {
  test('los días por defecto y lo que viene de Ajustes (lo que no es un número entero razonable, al defecto)', () => {
    expect(DIAS_MIDIA_DEF).toEqual({ dias_sin_respuesta: 3, dias_entrega: 5, dias_publicar: 7 });
    expect(cfgMiDia({ dias_entrega: 2, dias_publicar: 'x', dias_sin_respuesta: -1 })).toEqual({ dias_sin_respuesta: 3, dias_entrega: 2, dias_publicar: 7 });
    expect(cfgMiDia(undefined)).toEqual(DIAS_MIDIA_DEF);
  });
  test('cómo se nombra el próximo paso en el historial de Deshacer', () => {
    expect(queProximoPaso('Mandar el brief')).toBe('paso «Mandar el brief» agregado');
    expect(queProximoPaso('  ')).toBe('paso «sin nombre» agregado');
  });
});

// S94: lo que el cruce con el export encontró en una publicación de la campaña (extra.chequeo)
describe('hoy: publicaciones sin #ad o sin mención (el cruce con el export)', () => {
  const pub = (link, persona_id, chequeo, campana_id = 'c1') => ({ campana_id, persona_id, link, chequeo });
  test('una por lo que falta, para el responsable del creador o de la campaña; null no cuenta', () => {
    const r = itemsMiDia(base({
      creadores: [cre('c1', 'p1'), cre('c1', 'p2', { responsable: OTRA })],
      piezas: [
        pub('https://example.com/a', 'p1', { divulga: false, hashtag: true, mencion: false }),
        pub('https://example.com/b', 'p2', { divulga: false, hashtag: null, mencion: null }),
        pub('https://example.com/c', 'p1', { divulga: null, hashtag: false, mencion: null }),
      ],
    }));
    expect(r.hoy.map(x => [x.tipo, x.titulo, x.accion, x.campanaId, x.personaId])).toEqual([
      ['revisar', 'Pieza sin #ad de @sint_p1', 'abrir', 'c1', 'p1'],
      ['revisar', 'Sin mención de la marca: @sint_p1', 'abrir', 'c1', 'p1'],
    ]);
    expect(cuandoItem(r.hoy[0])).toBe('Según el export: pídele que lo corrija');
    expect(resumenMiDia(r)).toBe('Mi día: 2 para hoy');
  });
  test('no en una campaña archivada ni de un creador que no aceptó', () => {
    const r = itemsMiDia(base({
      campanas: [camp('c1'), camp('c2', { archivada_en: '2026-11-10T00:00:00Z' })],
      responsables: [resp(1, 'c1', YO), resp(2, 'c2', YO)],
      creadores: [cre('c1', 'p1', { estado: 'rechazo' }), cre('c2', 'p2')],
      piezas: [pub('https://example.com/a', 'p1', { divulga: false }), pub('https://example.com/b', 'p2', { divulga: false }, 'c2')],
    }));
    expect(r.hoy).toEqual([]);
  });
});

describe('S96: la aprobación de contenido', () => {
  const conAprob = (id, extra = {}) => camp(id, { aprobacion: true, ...extra });
  test('Para revisar: las piezas por revisar de mis campañas con aprobación, aunque el creador tenga otro responsable', () => {
    const r = itemsMiDia(base({ campanas: [conAprob('c1')], creadores: [cre('c1', 'p1', { responsable: OTRA })],
      plan: [pieza(1, 'c1', 'p1', '2026-11-20', { estado: 'por_revisar' }), pieza(2, 'c1', 'p1', '2026-11-22')] }));
    expect(ids(r.revisar)).toEqual(['revisar-pieza:1']);
    expect(r.revisar[0]).toMatchObject({ tipo: 'por_revisar', titulo: 'Reel de @sint_p1', donde: 'Campaña c1', accion: 'abrir',
      campanaId: 'c1', planId: 1 });
    // la que está por revisar no se repite como pieza con fecha
    expect([...r.vencido, ...r.hoy, ...r.proximos].map(x => x.id)).toEqual([]);
  });
  test('Para revisar: no las de campañas que no son mías ni las de campañas sin aprobación', () => {
    const plan = [pieza(1, 'c1', 'p1', '2026-11-20', { estado: 'por_revisar' })];
    expect(itemsMiDia(base({ campanas: [conAprob('c1')], responsables: [], creadores: [cre('c1', 'p1')], plan })).revisar).toEqual([]);
    expect(itemsMiDia(base({ campanas: [camp('c1')], creadores: [cre('c1', 'p1')], plan })).revisar).toEqual([]);
  });
  test('Cambios pedidos: para el responsable del creador (o quien tiene la campaña, si no tiene)', () => {
    const plan = [pieza(1, 'c1', 'p1', '2026-11-20', { estado: 'cambios' }), pieza(2, 'c1', 'p2', null, { estado: 'cambios' })];
    const creadores = [cre('c1', 'p1', { responsable: OTRA }), cre('c1', 'p2')];
    const mio = itemsMiDia(base({ campanas: [conAprob('c1')], creadores, plan }));
    expect(ids(mio.cambios)).toEqual(['cambios-pieza:2']);
    expect(mio.cambios[0]).toMatchObject({ tipo: 'cambios', titulo: 'Reel de @sint_p2', fecha: HOY, dias: 0, planId: 2 });
    expect(ids(itemsMiDia(base({ campanas: [conAprob('c1')], creadores, plan, yo: OTRA })).cambios)).toEqual(['cambios-pieza:1', 'cambios-pieza:2']);
    // con cambios pedidos tampoco se repite como pieza con fecha
    expect(mio.proximos).toEqual([]);
  });
  test('una aprobada sigue saliendo por su fecha (falta publicarla)', () => {
    const r = itemsMiDia(base({ campanas: [conAprob('c1')], creadores: [cre('c1', 'p1')],
      plan: [pieza(1, 'c1', 'p1', '2026-11-20', { estado: 'aprobada' })] }));
    expect(ids(r.proximos)).toEqual(['pieza:1']);
  });
  test('cuándo, en palabras', () => {
    expect(cuandoItem({ tipo: 'por_revisar', dias: 2 })).toBe('Borrador listo · vence en 2 días');
    expect(cuandoItem({ tipo: 'por_revisar', dias: -1, sinFecha: false })).toBe('Borrador listo · venció ayer');
    expect(cuandoItem({ tipo: 'por_revisar', dias: 0, sinFecha: true })).toBe('Borrador listo para revisar');
    expect(cuandoItem({ tipo: 'cambios', dias: 0, sinFecha: true })).toBe('Esperando el borrador nuevo');
    expect(cuandoItem({ tipo: 'cambios', dias: 3 })).toBe('Esperando el borrador nuevo · vence en 3 días');
  });
});
