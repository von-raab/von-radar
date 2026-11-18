// El calendario mensual (S32): los días del mes, el mes anterior y siguiente, y las barras recortadas al mes.
import { describe, test, expect } from 'vitest';
import { diasDelMes, mesDe, mesMas, nombreMes, filasCalendario, MESES, DIAS_SEMANA } from './calendario.js';
import { alertasDe } from './alertas.js';

const HOY = '2026-10-29';
const OCT = { anio: 2026, mes: 10 };
const camp = (id, desde, hasta, extra = {}) => ({ id, nombre: `Campaña ${id}`, tipo: 'campana', desde, hasta, ...extra });

describe('los meses', () => {
  test('mesDe, mesMas y nombreMes, cruzando el año', () => {
    expect(mesDe(HOY)).toEqual(OCT);
    expect(mesMas(OCT, 1)).toEqual({ anio: 2026, mes: 11 });
    expect(mesMas(OCT, 3)).toEqual({ anio: 2027, mes: 1 });
    expect(mesMas(OCT, -10)).toEqual({ anio: 2025, mes: 12 });
    expect(mesMas({ anio: 2026, mes: 1 }, -1)).toEqual({ anio: 2025, mes: 12 });
    expect(nombreMes(OCT)).toBe('octubre 2026');
    expect(MESES).toHaveLength(12);
    expect(DIAS_SEMANA).toHaveLength(7);
  });
  test('diasDelMes: 31 en octubre, 28 en febrero de 2026, 29 en febrero de 2028; los fines de semana marcados', () => {
    const oct = diasDelMes(OCT);
    expect(oct).toHaveLength(31);
    expect(oct[0]).toEqual({ dia: 1, iso: '2026-10-01', finde: false, dow: 4 });   // jueves
    expect(oct.filter(d => d.finde).map(d => d.dia)).toEqual([3, 4, 10, 11, 17, 18, 24, 25, 31]);
    expect(diasDelMes({ anio: 2026, mes: 2 })).toHaveLength(28);
    expect(diasDelMes({ anio: 2028, mes: 2 })).toHaveLength(29);
    // el domingo 6 de septiembre cambia la hora en Chile: sigue siendo domingo y el 7, lunes
    const sep = diasDelMes({ anio: 2026, mes: 9 });
    expect([sep[5].dow, sep[6].dow]).toEqual([0, 1]);
  });
});

describe('filasCalendario', () => {
  test('recorta las barras al mes y dice si vienen de antes o siguen después', () => {
    const L = [camp('a', '2026-09-20', '2026-10-05'), camp('b', '2026-10-10', '2026-10-20'),
      camp('c', '2026-10-25', '2026-11-15'), camp('d', '2026-10-28', null)];
    const f = filasCalendario({ campanas: L, mes: OCT, hoy: HOY });
    expect(f.map(x => [x.id, x.ini, x.fin, x.sigueAntes, x.sigueDespues])).toEqual([
      ['a', 1, 5, true, false], ['b', 10, 20, false, false], ['c', 25, 31, false, true], ['d', 28, 31, false, true],
    ]);
  });
  test('deja fuera lo que no pasa por el mes, los pools y las campañas sin inicio', () => {
    const L = [camp('a', '2026-09-01', '2026-09-30'), camp('b', '2026-11-01', '2026-11-30'),
      camp('p', '2026-10-01', '2026-10-31', { tipo: 'pool_scouting' }), camp('s', null, '2026-10-31')];
    expect(filasCalendario({ campanas: L, mes: OCT, hoy: HOY })).toEqual([]);
  });
  test('S68: una campaña archivada no sale en el calendario', () => {
    const L = [camp('a', '2026-10-01', '2026-10-15'), camp('x', '2026-10-01', '2026-10-15', { archivada_en: '2026-10-16T10:00:00Z' })];
    expect(filasCalendario({ campanas: L, mes: OCT, hoy: HOY }).map(x => x.id)).toEqual(['a']);
  });
  test('2026-11-18: una campaña cerrada a mano se ve cerrada y no en rojo, aunque haya terminado hace días', () => {
    const L = [camp('a', '2026-10-01', '2026-10-20'), camp('x', '2026-10-01', '2026-10-20', { cerrada: true })];
    const f = filasCalendario({ campanas: L, alertas: alertasDe({ campanas: L, hoy: HOY }), mes: OCT, hoy: HOY });
    expect(f.map(x => [x.id, x.estado, x.alerta])).toEqual([['a', 'terminada', true], ['x', 'cerrada', false]]);
  });
  test('ordena por inicio y trae el estado de cada una', () => {
    const L = [camp('b', '2026-10-30', '2026-11-30'), camp('a', '2026-10-01', '2026-10-15'), camp('c', '2026-10-20', '2026-11-05')];
    const f = filasCalendario({ campanas: L, mes: OCT, hoy: HOY });
    expect(f.map(x => [x.id, x.estado])).toEqual([['a', 'terminada'], ['c', 'en_curso'], ['b', 'borrador']]);
  });
  test('las alertas de la campaña la marcan en rojo y dejan una marca en su día si cae en el mes', () => {
    const L = [camp('a', '2026-10-01', '2026-10-30'), camp('b', '2026-10-01', '2026-12-01')];
    const pasos = [{ id: 1, campana_id: 'b', paso: 'Despachar', vence: '2026-10-27', hecho_at: null },
      { id: 2, campana_id: 'b', paso: 'Lo de septiembre', vence: '2026-09-28', hecho_at: null }];
    const alertas = alertasDe({ campanas: L, pasos, hoy: HOY });
    const f = filasCalendario({ campanas: L, alertas, mes: OCT, hoy: HOY });
    expect(f[0]).toMatchObject({ id: 'a', alerta: true, marcas: [{ dia: 30, tipo: 'termina' }] });
    expect(f[1]).toMatchObject({ id: 'b', alerta: true, marcas: [{ dia: 27, tipo: 'paso' }] });
    // el paso de septiembre no deja marca en octubre, pero la campaña igual queda en rojo
    expect(f[1].marcas).toHaveLength(1);
    // sin alertas, nada en rojo
    expect(filasCalendario({ campanas: L, mes: OCT, hoy: HOY }).every(x => !x.alerta && !x.marcas.length)).toBe(true);
  });
});
