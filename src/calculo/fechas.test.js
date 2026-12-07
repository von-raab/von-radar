// PT-1 (S116): la hora de Chile, en un solo lugar. Se prueba con el aparato en UTC y en Madrid (nunca en la zona de
// Chile: así se ve que nada depende de la zona del aparato), en las dos noches en que Chile cambia la hora:
//   · sábado 4 de abril de 2026: a las 24:00 (UTC−3) vuelve a las 23:00 (UTC−4); de 23:00 a 23:59 pasa dos veces.
//   · sábado 5 de septiembre de 2026: a las 24:00 (UTC−4) salta a la 01:00 del domingo (UTC−3); de 00:00 a 00:59 del
//     domingo no existe.
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { hoyChile, diaDeChile, sumarDias, partesChile, instanteChile, fechaComoISO } from './fechas.js';

const TZ = process.env.TZ;
afterAll(() => { if (TZ === undefined) delete process.env.TZ; else process.env.TZ = TZ; });
const t = (/** @type {string} */ iso) => new Date(iso);

for (const zona of ['UTC', 'Europe/Madrid']) {
  describe(`con el aparato en ${zona}`, () => {
    beforeAll(() => { process.env.TZ = zona; });

    describe('hoyChile', () => {
      test('abril: a las 23:30 (las dos veces) sigue siendo el sábado; a las 00:30 ya es el domingo', () => {
        expect(hoyChile(t('2026-04-05T02:30:00Z'))).toBe('2026-04-04');   // 23:30 UTC−3
        expect(hoyChile(t('2026-04-05T03:30:00Z'))).toBe('2026-04-04');   // 23:30 UTC−4, otra vez
        expect(hoyChile(t('2026-04-05T04:30:00Z'))).toBe('2026-04-05');   // 00:30 UTC−4
      });
      test('septiembre: a las 23:30 es el sábado; a la 01:30 (00:30 no existe) ya es el domingo', () => {
        expect(hoyChile(t('2026-09-06T03:30:00Z'))).toBe('2026-09-05');
        expect(hoyChile(t('2026-09-06T04:30:00Z'))).toBe('2026-09-06');
      });
      test('sin instante, el de ahora (un AAAA-MM-DD)', () => {
        expect(hoyChile()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      });
    });

    describe('diaDeChile', () => {
      test('la fecha de Chile de un timestamptz, también como Date; sin instante o con uno malo, null', () => {
        expect(diaDeChile('2026-04-05T03:59:00Z')).toBe('2026-04-04');
        expect(diaDeChile('2026-04-05T04:00:00Z')).toBe('2026-04-05');
        expect(diaDeChile(t('2026-09-06T03:59:00Z'))).toBe('2026-09-05');
        expect(diaDeChile('2026-09-06T04:00:00+00:00')).toBe('2026-09-06');
        expect([diaDeChile(null), diaDeChile(undefined), diaDeChile(''), diaDeChile('nada')]).toEqual([null, null, null, null]);
      });
    });

    describe('sumarDias', () => {
      test('días de calendario, cruzando las dos noches del cambio sin saltar ni repetir', () => {
        expect([sumarDias('2026-04-04', 1), sumarDias('2026-04-05', -1), sumarDias('2026-04-03', 3)])
          .toEqual(['2026-04-05', '2026-04-04', '2026-04-06']);
        expect([sumarDias('2026-09-05', 1), sumarDias('2026-09-06', -1), sumarDias('2026-09-04', 3)])
          .toEqual(['2026-09-06', '2026-09-05', '2026-09-07']);
      });
      test('el mes, el año y el 29 de febrero', () => {
        expect([sumarDias('2026-12-31', 1), sumarDias('2026-03-01', -1), sumarDias('2028-02-28', 1), sumarDias('2026-06-10', 0)])
          .toEqual(['2027-01-01', '2026-02-28', '2028-02-29', '2026-06-10']);
      });
    });

    describe('partesChile', () => {
      test('fecha, hora, minutos y día de la semana (0 = domingo) en las dos noches', () => {
        expect(partesChile(t('2026-04-05T02:30:00Z'))).toEqual({ fecha: '2026-04-04', h: 23, mi: 30, dia: 6 });
        expect(partesChile(t('2026-04-05T03:30:00Z'))).toEqual({ fecha: '2026-04-04', h: 23, mi: 30, dia: 6 });
        expect(partesChile(t('2026-04-05T04:30:00Z'))).toEqual({ fecha: '2026-04-05', h: 0, mi: 30, dia: 0 });
        expect(partesChile(t('2026-09-06T03:30:00Z'))).toEqual({ fecha: '2026-09-05', h: 23, mi: 30, dia: 6 });
        expect(partesChile(t('2026-09-06T04:30:00Z').getTime())).toEqual({ fecha: '2026-09-06', h: 1, mi: 30, dia: 0 });
      });
    });

    describe('instanteChile', () => {
      test('una hora de invierno (UTC−4) y una de verano (UTC−3)', () => {
        expect(instanteChile('2026-06-10', 9).toISOString()).toBe('2026-06-10T13:00:00.000Z');
        expect(instanteChile('2026-12-10', 9, 15).toISOString()).toBe('2026-12-10T12:15:00.000Z');
      });
      test('el último minuto del sábado de septiembre y la medianoche del domingo de abril', () => {
        expect(instanteChile('2026-09-05', 23, 59).toISOString()).toBe('2026-09-06T03:59:00.000Z');
        expect(instanteChile('2026-04-05', 0).toISOString()).toBe('2026-04-05T04:00:00.000Z');
      });
      test('abril: una hora que pasa dos veces es la primera (UTC−3)', () => {
        expect(instanteChile('2026-04-04', 23, 59).toISOString()).toBe('2026-04-05T02:59:00.000Z');
      });
      test('septiembre: una hora que no existe (00:00 a 00:59 del domingo) se corre hacia adelante, a UTC−3', () => {
        expect(instanteChile('2026-09-06', 0).toISOString()).toBe('2026-09-06T04:00:00.000Z');    // 01:00 del domingo
        expect(instanteChile('2026-09-06', 0, 30).toISOString()).toBe('2026-09-06T04:30:00.000Z'); // 01:30
        expect(instanteChile('2027-09-05', 0).toISOString()).toBe('2027-09-05T04:00:00.000Z');
      });
      test('la medianoche de Chile de cualquier día es el comienzo de ese día', () => {
        for (const f of ['2026-04-04', '2026-04-05', '2026-09-05', '2026-09-06', '2026-09-07']) {
          const ini = instanteChile(f, 0).getTime();
          expect(partesChile(ini).fecha, f).toBe(f);
          expect(partesChile(ini - 60000).fecha, f).toBe(sumarDias(f, -1));
        }
      });
      test('vuelve a dar las mismas partes en Chile', () => {
        for (const [f, h, mi] of /** @type {[string, number, number][]} */ ([['2026-04-04', 22, 10], ['2026-09-06', 2, 0],
          ['2026-01-01', 0, 0]])) {
          expect(partesChile(instanteChile(f, h, mi))).toMatchObject({ fecha: f, h, mi });
        }
      });
    });
  });
}

// UX-14 (S117): las fechas que llegan escritas de otra forma (una noticia guardada como "30-11-2026", un updated_at)
// pasan a AAAA-MM-DD para mostrarlas todas igual, con fechaTxt ("30 de noviembre").
describe('fechaComoISO', () => {
  test('AAAA-MM-DD queda igual', () => { expect(fechaComoISO('2026-11-30')).toBe('2026-11-30'); });
  test('un instante pasa al día de Chile', () => { expect(fechaComoISO('2026-12-01T02:30:00Z')).toBe('2026-11-30'); });
  test('"30-11-2026" y "3/1/2026" (como las escribía toLocaleDateString de es-CL)', () => {
    expect(fechaComoISO('30-11-2026')).toBe('2026-11-30');
    expect(fechaComoISO('3/1/2026')).toBe('2026-01-03');
  });
  test('lo que no es una fecha, null', () => {
    for (const x of ['', null, undefined, 'de la base', '31-02-2026', '2026-13-01']) expect(fechaComoISO(x)).toBeNull();
  });
});
