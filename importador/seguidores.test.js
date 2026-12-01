// S101: el importador no pisa con un export más viejo los seguidores que trajo la captura automática (Apify).
import { describe, test, expect } from 'vitest';
import { respetarSeguidores, fechaDeDatos } from './seguidores.js';

const cuenta = (u, seg, extra = {}, mas = {}) => ({ persona_id: 'p1', red: 'INSTA', usuario: u, usuario_norm: u, seg, er: 0.05, extra, ...mas });

describe('fechaDeDatos: de cuándo son los datos del archivo', () => {
  test('meta.generado si es una fecha; si no, el día de la carga en Chile', () => {
    expect(fechaDeDatos({ generado: '2026-10-01' }, new Date('2026-11-19T12:00:00Z'))).toBe('2026-10-01');
    expect(fechaDeDatos({ generado: '2026-10-01T09:00:00Z' }, new Date('2026-11-19T12:00:00Z'))).toBe('2026-10-01');
    expect(fechaDeDatos({}, new Date('2026-11-19T02:00:00Z'))).toBe('2026-11-18');   // 23:00 del 18 en Chile
    expect(fechaDeDatos({ generado: 'ayer' }, new Date('2026-11-19T12:00:00Z'))).toBe('2026-11-19');
    expect(fechaDeDatos(undefined, new Date('2026-11-19T12:00:00Z'))).toBe('2026-11-19');
  });
  test('BUG-8: un meta.generado que no existe (2026-02-30) no llega a la base: vale el día de la carga', () => {
    expect(fechaDeDatos({ generado: '2026-02-30' }, new Date('2026-11-19T12:00:00Z'))).toBe('2026-11-19');
  });
});

describe('respetarSeguidores', () => {
  const FECHA = '2026-11-10';
  test('una lectura de Apify posterior al archivo: seg y er quedan los de la base, con su marca', () => {
    const base = [cuenta('sintetica_01', 12340, { seg_fuente: 'apify', seg_fecha: '2026-11-16', otra: 1 }, { er: 0.04 })];
    const r = respetarSeguidores({ cuentas: [cuenta('sintetica_01', 11000, { nueva: 2 })], personas: [] }, base, FECHA);
    expect(r.respetadas).toBe(1);
    expect(r.cuentas[0]).toMatchObject({ seg: 12340, er: 0.04, extra: { nueva: 2, seg_fuente: 'apify', seg_fecha: '2026-11-16' } });
  });
  test('la persona: su seg con la diferencia de las cuentas respetadas, y su tramo', () => {
    const base = [cuenta('sintetica_01', 12340, { seg_fuente: 'apify', seg_fecha: '2026-11-16' }),
      cuenta('sintetica_01', 90000, { seg_fuente: 'apify', seg_fecha: '2026-11-16' }, { red: 'TIK_TOK' })];
    const r = respetarSeguidores({
      cuentas: [cuenta('sintetica_01', 5000), cuenta('sintetica_01', 4000, {}, { red: 'TIK_TOK' })],
      personas: [{ id: 'p1', seg: 9000, tramo: 'Nano' }, { id: 'p2', seg: 10, tramo: 'Nano' }] }, base, FECHA);
    expect(r.respetadas).toBe(2);
    expect(r.personas).toEqual([{ id: 'p1', seg: 102340, tramo: 'Macro' }, { id: 'p2', seg: 10, tramo: 'Nano' }]);
  });
  test('un archivo del mismo día o más nuevo gana: la cuenta pasa a decir "export" con la fecha del archivo', () => {
    const base = [cuenta('sintetica_01', 12340, { seg_fuente: 'apify', seg_fecha: '2026-11-10' })];
    const r = respetarSeguidores({ cuentas: [cuenta('sintetica_01', 11000)], personas: [] }, base, FECHA);
    expect(r.respetadas).toBe(0);
    expect(r.cuentas[0]).toMatchObject({ seg: 11000, er: 0.05, extra: { seg_fuente: 'export', seg_fecha: FECHA } });
  });
  test('una que ya dice "export": conserva su fecha si los seguidores no cambiaron (reimportar no escribe)', () => {
    const base = [cuenta('sintetica_01', 11000, { seg_fuente: 'export', seg_fecha: '2026-11-01' })];
    expect(respetarSeguidores({ cuentas: [cuenta('sintetica_01', 11000)], personas: [] }, base, FECHA).cuentas[0].extra)
      .toEqual({ seg_fuente: 'export', seg_fecha: '2026-11-01' });
    expect(respetarSeguidores({ cuentas: [cuenta('sintetica_01', 11500)], personas: [] }, base, FECHA).cuentas[0].extra)
      .toEqual({ seg_fuente: 'export', seg_fecha: FECHA });
  });
  test('sin marca en la base (lo de siempre) o una cuenta nueva: la fila del archivo tal cual', () => {
    const fila = cuenta('sintetica_01', 11000, { x: 1 });
    const r = respetarSeguidores({ cuentas: [fila, cuenta('sintetica_09', 7)], personas: [] }, [cuenta('sintetica_01', 1)], FECHA);
    expect(r.cuentas[0]).toBe(fila);
    expect(r.cuentas[1]).toMatchObject({ usuario_norm: 'sintetica_09', seg: 7 });
    expect(r.respetadas).toBe(0);
  });
  test('la cuenta de la base se cruza por red y usuario: otra red no cuenta', () => {
    const base = [cuenta('sintetica_01', 12340, { seg_fuente: 'apify', seg_fecha: '2026-11-16' }, { red: 'TIK_TOK' })];
    expect(respetarSeguidores({ cuentas: [cuenta('sintetica_01', 11000)], personas: [] }, base, FECHA).respetadas).toBe(0);
  });
  test('no cambia lo que recibe', () => {
    const fila = cuenta('sintetica_01', 11000);
    const persona = { id: 'p1', seg: 11000, tramo: 'Micro' };
    respetarSeguidores({ cuentas: [fila], personas: [persona] },
      [cuenta('sintetica_01', 12340, { seg_fuente: 'apify', seg_fecha: '2026-11-16' })], FECHA);
    expect(fila).toEqual(cuenta('sintetica_01', 11000));
    expect(persona).toEqual({ id: 'p1', seg: 11000, tramo: 'Micro' });
  });
});
