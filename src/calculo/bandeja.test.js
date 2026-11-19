// S92 · Lo puro de la bandeja de avisos: la frase de cada aviso, adónde lleva, cómo se agrupa por día, la cuenta de la
// campana y cómo se aplica un aviso que llega en vivo. Todo sintético.
import { describe, test, expect } from 'vitest';
import { textoAviso, destinoDe, porDia, contarNoLeidos, cuentaCampana, rotuloCampana, normalizarAviso, aplicarAviso,
  conAvisoBreve, separarBandeja, queMarcar, TIPOS_AVISO } from './bandeja.js';

const ANA = 'u-ana', PEDRO = 'u-pedro';
const lookups = {
  nombres: { [ANA]: 'Ana', [PEDRO]: 'Pedro' },
  campanas: { c1: 'Verano 26' },
  propuestas: { 7: 'Propuesta Verano' },
  creadores: { p1: '@creadora_uno' },
  pasos: { 41: 'Enviar el brief' },
};
const a = (o = {}) => ({ id: 1, para: 'yo', tipo: 'mencion', de: null, persona_id: null, campana_id: null, propuesta_id: null,
  nota_id: null, detalle: { n: 1 }, leido_en: null, archivado_en: null, creado: '2026-11-19T12:00:00Z', ...o });

describe('textoAviso', () => {
  test('el cliente respondió: cuántos creadores y de qué propuesta', () => {
    expect(textoAviso(a({ tipo: 'cliente_respondio', propuesta_id: 7, detalle: { n: 30 } }), lookups))
      .toBe('El cliente respondió 30 creadores de «Propuesta Verano»');
    expect(textoAviso(a({ tipo: 'cliente_respondio', propuesta_id: 7, detalle: { n: 1 } }), lookups))
      .toBe('El cliente respondió 1 creador de «Propuesta Verano»');
  });
  test('S97: el cliente revisó piezas: una (aprobó o pidió cambios) o varias (cuántas de cada una)', () => {
    expect(textoAviso(a({ tipo: 'cliente_reviso', campana_id: 'c1', persona_id: 'p1', detalle: { n: 1, decision: 'aprobada', aprobadas: 1, con_cambios: 0 } }), lookups))
      .toBe('El cliente aprobó una pieza de @creadora_uno en «Verano 26»');
    expect(textoAviso(a({ tipo: 'cliente_reviso', campana_id: 'c1', persona_id: 'p1', detalle: { n: 1, decision: 'cambios', aprobadas: 0, con_cambios: 1 } }), lookups))
      .toBe('El cliente pidió cambios en una pieza de @creadora_uno en «Verano 26»');
    expect(textoAviso(a({ tipo: 'cliente_reviso', campana_id: 'c1', detalle: { n: 3, decision: 'cambios', aprobadas: 2, con_cambios: 1 } }), lookups))
      .toBe('El cliente revisó 3 piezas de «Verano 26»: aprobó 2 y pidió cambios en 1');
    expect(destinoDe(a({ tipo: 'cliente_reviso', campana_id: 'c1', persona_id: 'p1', detalle: { n: 1 } })))
      .toEqual({ tipo: 'campana', id: 'c1', ancla: 'plan' });
  });
  test('el cliente confirmó la lista', () => {
    expect(textoAviso(a({ tipo: 'cliente_confirmo', propuesta_id: 7 }), lookups)).toBe('El cliente confirmó la lista de «Propuesta Verano»');
  });
  test('un creador respondió el formulario: aceptó o no; varios, cuántos aceptaron', () => {
    expect(textoAviso(a({ tipo: 'creador_respondio', campana_id: 'c1', persona_id: 'p1', detalle: { n: 1, acepta: true, aceptan: 1 } }), lookups))
      .toBe('@creadora_uno aceptó la invitación a «Verano 26»');
    expect(textoAviso(a({ tipo: 'creador_respondio', campana_id: 'c1', persona_id: 'p1', detalle: { n: 1, acepta: false, aceptan: 0 } }), lookups))
      .toBe('@creadora_uno no aceptó la invitación a «Verano 26»');
    expect(textoAviso(a({ tipo: 'creador_respondio', campana_id: 'c1', persona_id: 'p1', detalle: { n: 3, acepta: true, aceptan: 2 } }), lookups))
      .toBe('3 creadores respondieron el formulario de «Verano 26»: 2 aceptaron');
    expect(textoAviso(a({ tipo: 'creador_respondio', campana_id: 'c1', detalle: { n: 2, aceptan: 1 } }), lookups))
      .toBe('2 creadores respondieron el formulario de «Verano 26»: 1 aceptó');
  });
  test('asignaciones: campaña, propuesta, creadores y paso, con quién asignó', () => {
    expect(textoAviso(a({ tipo: 'asignacion', de: ANA, campana_id: 'c1', detalle: { n: 1, que: 'campana' } }), lookups))
      .toBe('Ana te asignó la campaña «Verano 26»');
    expect(textoAviso(a({ tipo: 'asignacion', de: ANA, propuesta_id: 7, detalle: { n: 1, que: 'propuesta' } }), lookups))
      .toBe('Ana te asignó la propuesta «Propuesta Verano»');
    expect(textoAviso(a({ tipo: 'asignacion', de: ANA, campana_id: 'c1', persona_id: 'p1', detalle: { n: 3, que: 'creadores' } }), lookups))
      .toBe('Ana te asignó 3 creadores en «Verano 26»');
    expect(textoAviso(a({ tipo: 'asignacion', de: ANA, campana_id: 'c1', persona_id: 'p1', detalle: { n: 1, que: 'creadores' } }), lookups))
      .toBe('Ana te asignó a @creadora_uno en «Verano 26»');
    expect(textoAviso(a({ tipo: 'asignacion', de: ANA, campana_id: 'c1', detalle: { n: 1, que: 'paso', paso_id: 41 } }), lookups))
      .toBe('Ana te asignó «Enviar el brief» en «Verano 26»');
    expect(textoAviso(a({ tipo: 'asignacion', de: ANA, campana_id: 'c1', detalle: { n: 1, que: 'paso', paso_id: 99 } }), lookups))
      .toBe('Ana te asignó un paso en «Verano 26»');
  });
  test('menciones: en un creador, una campaña o una propuesta', () => {
    expect(textoAviso(a({ tipo: 'mencion', de: PEDRO, persona_id: 'p1', nota_id: 5 }), lookups)).toBe('Pedro te mencionó en @creadora_uno');
    expect(textoAviso(a({ tipo: 'mencion', de: PEDRO, campana_id: 'c1', nota_id: 5 }), lookups)).toBe('Pedro te mencionó en «Verano 26»');
    expect(textoAviso(a({ tipo: 'mencion', de: PEDRO, propuesta_id: 7, nota_id: 5 }), lookups)).toBe('Pedro te mencionó en «Propuesta Verano»');
  });
  test('sin nombres (ya no se ve o no se pudo leer): frases genéricas, nunca "undefined"', () => {
    const vacio = {};
    expect(textoAviso(a({ tipo: 'mencion', de: 'u-x', persona_id: 'pz' }), vacio)).toBe('Alguien del equipo te mencionó en un creador');
    expect(textoAviso(a({ tipo: 'cliente_respondio', propuesta_id: 9, detalle: { n: 2 } }), vacio))
      .toBe('El cliente respondió 2 creadores de una propuesta');
    expect(textoAviso(a({ tipo: 'asignacion', de: ANA, campana_id: 'cz', detalle: { que: 'campana' } }), vacio))
      .toBe('Alguien del equipo te asignó una campaña');
    expect(textoAviso(a({ tipo: 'raro' }), vacio)).toBe('Tienes un aviso');
  });
  test('acepta funciones o Map en vez de objetos', () => {
    const l = { nombres: new Map([[ANA, 'Ana']]), campanas: id => (id === 'c1' ? 'Verano 26' : null) };
    expect(textoAviso(a({ tipo: 'asignacion', de: ANA, campana_id: 'c1', detalle: { que: 'campana' } }), l))
      .toBe('Ana te asignó la campaña «Verano 26»');
  });
});

describe('destinoDe', () => {
  test('una mención abre su ficha en la nota', () => {
    expect(destinoDe(a({ tipo: 'mencion', persona_id: 'p1', nota_id: 5 }))).toEqual({ tipo: 'persona', id: 'p1', ancla: 'nota:5' });
    expect(destinoDe(a({ tipo: 'mencion', campana_id: 'c1', nota_id: 5 }))).toEqual({ tipo: 'campana', id: 'c1', ancla: 'nota:5' });
    expect(destinoDe(a({ tipo: 'mencion', propuesta_id: 7, nota_id: 5 }))).toEqual({ tipo: 'propuesta', id: '7', ancla: 'nota:5' });
  });
  test('lo del cliente abre la propuesta', () => {
    expect(destinoDe(a({ tipo: 'cliente_respondio', propuesta_id: 7, persona_id: 'p1', detalle: { n: 4 } })))
      .toEqual({ tipo: 'propuesta', id: '7', ancla: null });
    expect(destinoDe(a({ tipo: 'cliente_confirmo', propuesta_id: 7 }))).toEqual({ tipo: 'propuesta', id: '7', ancla: null });
  });
  test('lo de una campaña abre la campaña; con un solo creador, en su fila; un paso, en el paso', () => {
    expect(destinoDe(a({ tipo: 'creador_respondio', campana_id: 'c1', persona_id: 'p1', detalle: { n: 1 } })))
      .toEqual({ tipo: 'campana', id: 'c1', ancla: 'creador:p1' });
    expect(destinoDe(a({ tipo: 'creador_respondio', campana_id: 'c1', persona_id: 'p1', detalle: { n: 3 } })))
      .toEqual({ tipo: 'campana', id: 'c1', ancla: null });
    expect(destinoDe(a({ tipo: 'asignacion', campana_id: 'c1', persona_id: 'p1', detalle: { n: 1, que: 'creadores' } })))
      .toEqual({ tipo: 'campana', id: 'c1', ancla: 'creador:p1' });
    expect(destinoDe(a({ tipo: 'asignacion', campana_id: 'c1', detalle: { n: 1, que: 'paso', paso_id: 41 } })))
      .toEqual({ tipo: 'campana', id: 'c1', ancla: 'paso:41' });
    expect(destinoDe(a({ tipo: 'asignacion', campana_id: 'c1', detalle: { n: 1, que: 'campana' } })))
      .toEqual({ tipo: 'campana', id: 'c1', ancla: null });
    expect(destinoDe(a({ tipo: 'asignacion', propuesta_id: 7, detalle: { n: 1, que: 'propuesta' } })))
      .toEqual({ tipo: 'propuesta', id: '7', ancla: null });
  });
});

describe('porDia', () => {
  const hoy = new Date(2026, 10, 19, 15, 0);   // jueves 19-11-2026, hora local
  const en = (d, h = 10) => new Date(2026, 10, d, h, 0).toISOString();
  test('Hoy, Ayer, Esta semana y Antes, más nuevos primero; los grupos vacíos no salen', () => {
    const l = [a({ id: 1, creado: en(10) }), a({ id: 2, creado: en(19, 9) }), a({ id: 3, creado: en(18) }),
      a({ id: 4, creado: en(19, 14) }), a({ id: 5, creado: en(14) })];
    expect(porDia(l, hoy).map(g => [g.titulo, g.avisos.map(x => x.id)]))
      .toEqual([['Hoy', [4, 2]], ['Ayer', [3]], ['Esta semana', [5]], ['Antes', [1]]]);
    expect(porDia([a({ id: 9, creado: en(19) })], hoy).map(g => g.titulo)).toEqual(['Hoy']);
    expect(porDia([], hoy)).toEqual([]);
  });
  test('"Esta semana" es de 2 a 7 días atrás (no la semana del calendario)', () => {
    expect(porDia([a({ id: 1, creado: en(12, 12) })], hoy)[0].titulo).toBe('Esta semana');
    expect(porDia([a({ id: 1, creado: en(11, 12) })], hoy)[0].titulo).toBe('Antes');
  });
});

describe('contarNoLeidos y la campana', () => {
  test('cuenta los sin leer y sin archivar', () => {
    expect(contarNoLeidos([a(), a({ leido_en: 'x' }), a({ archivado_en: 'x', leido_en: 'x' }), a()])).toBe(2);
    expect(contarNoLeidos([])).toBe(0);
  });
  test('el número: hasta 9, después "9+"; sin avisos, vacío', () => {
    expect(cuentaCampana(0)).toBe('');
    expect(cuentaCampana(3)).toBe('3');
    expect(cuentaCampana(9)).toBe('9');
    expect(cuentaCampana(10)).toBe('9+');
  });
  test('para el lector de pantalla: el número entero', () => {
    expect(rotuloCampana(0)).toBe('Avisos: ninguno sin leer');
    expect(rotuloCampana(1)).toBe('Avisos: 1 aviso sin leer');
    expect(rotuloCampana(23)).toBe('Avisos: 23 avisos sin leer');
  });
});

describe('separarBandeja', () => {
  test('Sin leer y Leídos (los archivados no salen), cada uno más nuevo primero', () => {
    const l = [a({ id: 1, creado: '2026-11-18T10:00:00Z', leido_en: 'x' }), a({ id: 2, creado: '2026-11-19T10:00:00Z' }),
      a({ id: 3, creado: '2026-11-17T10:00:00Z', leido_en: 'x', archivado_en: 'x' }), a({ id: 4, creado: '2026-11-19T11:00:00Z' })];
    const s = separarBandeja(l);
    expect(s.sinLeer.map(x => x.id)).toEqual([4, 2]);
    expect(s.leidos.map(x => x.id)).toEqual([1]);
  });
});

describe('en vivo', () => {
  test('normalizarAviso: solo la tabla avisos y un INSERT, UPDATE o DELETE bien formado', () => {
    expect(normalizarAviso({ table: 'avisos', eventType: 'INSERT', new: a({ id: 3 }), old: {} }))
      .toEqual({ tipo: 'INSERT', fila: a({ id: 3 }), id: 3 });
    expect(normalizarAviso({ table: 'avisos', eventType: 'DELETE', new: {}, old: { id: 3 } })).toEqual({ tipo: 'DELETE', fila: null, id: 3 });
    expect(normalizarAviso({ table: 'campanas', eventType: 'INSERT', new: { id: 1 } })).toBeNull();
    expect(normalizarAviso({ table: 'avisos', eventType: 'INSERT', new: {} })).toBeNull();
    expect(normalizarAviso(null)).toBeNull();
  });
  test('aplicarAviso: agrega, reemplaza por id o saca (una lista nueva)', () => {
    const l = [a({ id: 1 }), a({ id: 2 })];
    expect(aplicarAviso(l, { tipo: 'INSERT', fila: a({ id: 3 }), id: 3 }).map(x => x.id)).toEqual([1, 2, 3]);
    const r = aplicarAviso(l, { tipo: 'UPDATE', fila: a({ id: 2, detalle: { n: 4 } }), id: 2 });
    expect(r.find(x => x.id === 2).detalle.n).toBe(4);
    expect(aplicarAviso(l, { tipo: 'DELETE', fila: null, id: 1 }).map(x => x.id)).toEqual([2]);
    expect(l.map(x => x.id)).toEqual([1, 2]);
  });
  test('aviso breve solo para menciones y pasos (las otras asignaciones ya lo tienen, S81 y S84)', () => {
    expect(conAvisoBreve(a({ tipo: 'mencion' }))).toBe(true);
    expect(conAvisoBreve(a({ tipo: 'asignacion', detalle: { que: 'paso' } }))).toBe(true);
    expect(conAvisoBreve(a({ tipo: 'asignacion', detalle: { que: 'campana' } }))).toBe(false);
    expect(conAvisoBreve(a({ tipo: 'asignacion', detalle: { que: 'creadores' } }))).toBe(false);
    expect(conAvisoBreve(a({ tipo: 'cliente_respondio' }))).toBe(false);
  });
});

describe('queMarcar', () => {
  test('cómo se nombra en el historial de Deshacer', () => {
    expect(queMarcar('leer', 1)).toBe('1 aviso marcado como leído');
    expect(queMarcar('leer', 4)).toBe('4 avisos marcados como leídos');
    expect(queMarcar('archivar', 1)).toBe('1 aviso archivado');
  });
});

test('los tipos de la base', () => {
  expect(TIPOS_AVISO).toEqual(['cliente_respondio', 'cliente_confirmo', 'creador_respondio', 'asignacion', 'mencion', 'cliente_reviso']);
});
