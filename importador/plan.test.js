// El plan: crear, actualizar o dejar igual. Filas inventadas.
import { describe, test, expect } from 'vitest';
import { planear, mezclarExtra } from './plan.js';
import { TABLAS } from './tablas.js';

const persona = (extra = {}) => ({ id: 'p1', usuario: 'ana', usuario_norm: 'ana', nombre: 'Ana de Prueba', tramo: 'Micro', seg: 12000,
  er: 0.045, comuna: null, nicho: null, origen: 'import', extra: { sc: 1, redes: ['INSTA'] }, ...extra });
const cuenta = (extra = {}) => ({ persona_id: 'p1', red: 'INSTA', usuario: 'ana', usuario_norm: 'ana', link: 'https://example.com/ana',
  seg: 12000, er: 0.045, tramo: 'Micro', audiencia: {}, extra: {}, ...extra });

describe('planear', () => {
  test('sin filas en la base, todo se crea', () => {
    const plan = planear(TABLAS.personas, [persona(), persona({ id: 'p2' })], []);
    expect(plan).toMatchObject({ igual: 0, choques: 0 });
    expect(plan.crear).toHaveLength(2);
    expect(plan.actualizar).toHaveLength(0);
  });

  test('una fila igual se deja igual, aunque la base traiga las columnas del equipo y las de control', () => {
    const enBase = { ...persona(), personalidad: ['cercana'], foto: 'personas/p1.webp', version: 4, updated_at: 'x' };
    const plan = planear(TABLAS.personas, [persona()], [enBase]);
    expect(plan).toMatchObject({ crear: [], actualizar: [], igual: 1, choques: 0 });
  });

  test('si cambia una columna propia, se actualiza y el plan guarda la fila nueva y la existente', () => {
    const enBase = persona({ seg: 11000 });
    const { actualizar } = planear(TABLAS.personas, [persona()], [enBase]);
    expect(actualizar).toEqual([{ fila: persona(), existente: enBase }]);
  });

  test('los números se comparan como números, vengan como número o como texto', () => {
    const enBase = persona({ seg: '12000', er: '0.045' });
    expect(planear(TABLAS.personas, [persona()], [enBase]).igual).toBe(1);
    expect(planear(TABLAS.personas, [persona({ er: null })], [persona({ er: null })]).igual).toBe(1);
    expect(planear(TABLAS.personas, [persona({ er: null })], [persona({ er: 0 })]).actualizar).toHaveLength(1);
  });

  test('el jsonb se compara sin importar el orden de las claves, pero sí el contenido', () => {
    const quiere = persona({ extra: { a: 1, b: { x: [1, 2], y: null } } });
    expect(planear(TABLAS.personas, [quiere], [persona({ extra: { b: { y: null, x: [1, 2] }, a: 1 } })]).igual).toBe(1);
    expect(planear(TABLAS.personas, [quiere], [persona({ extra: { a: 1, b: { x: [2, 1], y: null } } })]).actualizar).toHaveLength(1);
  });

  test('BUG-3: una columna de contacto que la fila del JSON no trae no se compara: lo de la base se queda', () => {
    const enBase = { persona_id: 'p1', rut: null, telefono: '+00 0 0000 0001', direccion: 'Calle Ficticia 1', email: null,
      tarifa: null, extra: {} };
    const plan = planear(TABLAS.contactos, [{ persona_id: 'p1', extra: {} }], [enBase]);
    expect(plan).toMatchObject({ crear: [], actualizar: [], igual: 1 });
    // lo que sí trae se sigue comparando
    const cambia = planear(TABLAS.contactos, [{ persona_id: 'p1', rut: 'FICTICIO-1', extra: {} }], [enBase]);
    expect(cambia.actualizar).toEqual([{ fila: { persona_id: 'p1', rut: 'FICTICIO-1', extra: {} }, existente: enBase }]);
  });

  test('una persona dada de alta a mano con el mismo id es un choque: no se pisa', () => {
    const plan = planear(TABLAS.personas, [persona()], [persona({ origen: 'manual' })]);
    expect(plan).toMatchObject({ crear: [], actualizar: [], igual: 0, choques: 1 });
  });

  test('una cuenta que ya es de otra persona es un choque; la misma cuenta de la misma persona, no', () => {
    expect(planear(TABLAS.cuentas, [cuenta()], [cuenta({ persona_id: 'otra' })]).choques).toBe(1);
    expect(planear(TABLAS.cuentas, [cuenta()], [cuenta()])).toMatchObject({ igual: 1, choques: 0 });
  });

  test('la clave de una cuenta es (red, usuario normalizado): la misma persona en otra red es otra cuenta', () => {
    const plan = planear(TABLAS.cuentas, [cuenta(), cuenta({ red: 'TIK_TOK' })], [cuenta()]);
    expect(plan).toMatchObject({ igual: 1, choques: 0 });
    expect(plan.crear).toHaveLength(1);
  });

  test('una campaña creada por el equipo (origen radar) con el mismo id es un choque', () => {
    const campana = { id: 'c1', nombre: 'C', origen: 'import', extra: {} };
    expect(planear(TABLAS.campanas, [campana], [{ ...campana, origen: 'radar' }]).choques).toBe(1);
  });

  test('despachos: la clave es archivo + hoja + extra.fila, y las filas sin esa marca no son del importador', () => {
    const d = (fila, extra = {}) => ({ persona_id: null, archivo: 'a.xlsx', hoja: 'H1', lote: null, nombre: 'N', rut: null, telefono: null,
      comuna: null, producto: 'K', bultos: 1, extra: fila === undefined ? {} : { fila }, ...extra });
    const delEquipo = { id: 7, ...d(undefined) };
    const suya = { id: 8, ...d(1) };
    const plan = planear(TABLAS.despachos, [d(1), d(2)], [delEquipo, suya]);
    expect(plan.igual).toBe(1);
    expect(plan.crear).toEqual([d(2)]);
    // Si cambia el producto de la fila 1, se actualiza esa fila y el plan trae el id de la base.
    const cambio = planear(TABLAS.despachos, [d(1, { producto: 'Otro' })], [suya]);
    expect(cambio.actualizar[0].existente.id).toBe(8);
  });

  test('una clave repetida en el JSON es un error de programación: el mapeo la tiene que impedir', () => {
    expect(() => planear(TABLAS.personas, [persona(), persona()], [])).toThrow(/clave repetida/);
  });
});

describe('las especificaciones de tabla', () => {
  test('ninguna escribe columnas del equipo', () => {
    const delEquipo = { personas: ['personalidad', 'foto', 'version'], cuentas: ['audiencia_manual'], piezas: ['campana_id'],
      despachos: ['fecha'], config_equipo: ['cfg', 'formulas', 'noticias', 'equipo', 'updated_by'] };
    for (const [tabla, cols] of Object.entries(delEquipo)) {
      for (const c of cols) expect(TABLAS[tabla].columnas, `${tabla}.${c}`).not.toContain(c);
    }
  });

  test('el conflicto del upsert es la clave natural de cada tabla, y despachos no tiene (no hay UNIQUE en la base)', () => {
    expect(Object.fromEntries(Object.entries(TABLAS).map(([n, s]) => [n, s.conflicto ?? null]))).toEqual({
      personas: 'id', cuentas: 'red,usuario_norm', contactos: 'persona_id', campanas: 'id',
      campana_creadores: 'campana_id,persona_id', piezas: 'persona_id,link', despachos: null, config_equipo: 'id' });
  });

  test('las llaves de extra que son del equipo (S61): lista explícita en campanas (S102), campana_creadores y piezas, y solo ahí', () => {
    expect(Object.fromEntries(Object.entries(TABLAS).filter(([, s]) => s.extraDelEquipo).map(([n, s]) => [n, s.extraDelEquipo])))
      .toEqual({
        // S102: el tope de captura propio que un admin le da a una campaña (también a una importada)
        campanas: ['tope_captura_usd'],
        campana_creadores: ['estado', 'piezas_por_formato', 'redes_seguir', 'canje', 'formulario'],
        piezas: ['origen', 'id_red', 'captura', 'chequeo'],
        // S112 (SEG-1): qué campos de contacto corrigió el equipo (guardar_contacto)
        contactos: ['corregido'],
      });
  });
});

describe('S112 (SEG-1): reimportar no pisa un contacto que el equipo corrigió', () => {
  const k = (mas = {}) => ({ persona_id: 'p1', rut: 'FICTICIO-1', telefono: '+00 1', direccion: 'Calle Ficticia 1',
    email: 'ficticio1@example.com', tarifa: 100, extra: {}, ...mas });

  test('los campos de extra.corregido quedan como en la base; lo demás se actualiza', () => {
    const enBase = k({ telefono: '+00 9', extra: { corregido: ['telefono'] } });
    const { actualizar } = planear(TABLAS.contactos, [k({ tarifa: 200 })], [enBase]);
    expect(actualizar).toHaveLength(1);
    expect(actualizar[0].fila).toMatchObject({ telefono: '+00 9', tarifa: 200, extra: { corregido: ['telefono'] } });
  });

  test('si lo único distinto es lo corregido, la fila queda igual', () => {
    const enBase = k({ telefono: '+00 9', extra: { corregido: ['telefono'] } });
    expect(planear(TABLAS.contactos, [k()], [enBase])).toMatchObject({ actualizar: [], igual: 1 });
  });

  test('sin corregido, el importador manda como siempre', () => {
    const { actualizar } = planear(TABLAS.contactos, [k()], [k({ telefono: '+00 9' })]);
    expect(actualizar[0].fila.telefono).toBe('+00 1');
  });

  test('corregido solo protege columnas de contacto (no la tarifa ni el id)', () => {
    const enBase = k({ tarifa: 50, extra: { corregido: ['tarifa', 'persona_id'] } });
    expect(planear(TABLAS.contactos, [k()], [enBase]).actualizar[0].fila).toMatchObject({ tarifa: 100, persona_id: 'p1' });
  });
});

describe('planear con llaves del equipo en extra (S61)', () => {
  const cc = (extra = {}, mas = {}) => ({ campana_id: 'c1', persona_id: 'p1', piezas: 1, activado: true, publico: true,
    impresiones: 100, emv: 10, extra: { redes: ['INSTA'], ...extra }, ...mas });

  test('si lo único distinto es lo del equipo, la fila queda igual', () => {
    const enBase = cc({ estado: 'acepto', canje: 5000 });
    expect(planear(TABLAS.campana_creadores, [cc()], [enBase])).toMatchObject({ actualizar: [], igual: 1 });
  });

  test('al actualizar, la fila nueva mezcla los extras y conserva las llaves del equipo aunque el JSON las traiga', () => {
    const enBase = cc({ estado: 'publico', vieja: 1 });
    const { actualizar } = planear(TABLAS.campana_creadores, [cc({ estado: 'invitado', nueva: 2 }, { impresiones: 200 })], [enBase]);
    expect(actualizar).toHaveLength(1);
    expect(actualizar[0].fila).toMatchObject({ impresiones: 200,
      extra: { redes: ['INSTA'], estado: 'publico', vieja: 1, nueva: 2 } });
  });

  test('una fila nueva se crea con su extra tal cual', () => {
    expect(planear(TABLAS.campana_creadores, [cc({ nota: 'x' })], []).crear[0].extra).toEqual({ redes: ['INSTA'], nota: 'x' });
  });

  test('las demás tablas siguen comparando extra entero', () => {
    const p = (extra) => ({ id: 'p1', usuario: 'ana', usuario_norm: 'ana', nombre: 'A', tramo: 'Micro', seg: 1, er: null,
      comuna: null, nicho: null, origen: 'import', extra });
    expect(planear(TABLAS.personas, [p({})], [p({ estado: 'acepto' })]).actualizar).toHaveLength(1);
  });
});

describe('S102: reimportar una campaña no borra su tope de captura propio', () => {
  test('el extra del JSON encima del de la base, con tope_captura_usd como estaba', () => {
    const delJson = { objetivo: 'nuevo' };
    const enBase = { objetivo: 'viejo', tope_captura_usd: 3 };
    expect(mezclarExtra(TABLAS.campanas, delJson, enBase)).toEqual({ objetivo: 'nuevo', tope_captura_usd: 3 });
  });
});
