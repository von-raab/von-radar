// Fechas locales. Se prueban en la hora de Chile, que es donde toISOString() a secas se
// equivocaba de día: después de las 21:00 (o 20:00 en verano) en UTC ya es mañana.
import { describe, test, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { hoyISO, diaMas, isoMas } from './fechas.js';

const TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Santiago'; });
afterAll(() => { if (TZ === undefined) delete process.env.TZ; else process.env.TZ = TZ; });
afterEach(() => { vi.useRealTimers(); });
// fija el reloj en una hora local de Chile
const ahora = (a, m, d, h, min = 0) => { vi.useFakeTimers(); vi.setSystemTime(new Date(a, m - 1, d, h, min)); };

describe('hoyISO', () => {
  test('a las 23:30 sigue siendo hoy, aunque en UTC ya sea mañana', () => {
    ahora(2026, 10, 14, 23, 30);
    expect(new Date().toISOString().slice(0, 10)).toBe('2026-10-15');   // el error de antes
    expect(hoyISO()).toBe('2026-10-14');
  });
  test('recién pasada la medianoche ya es el día nuevo', () => {
    ahora(2026, 10, 15, 0, 5);
    expect(hoyISO()).toBe('2026-10-15');
  });
});

describe('diaMas e isoMas', () => {
  test('suman días de calendario, cruzando meses y años', () => {
    ahora(2026, 10, 14, 23, 30);
    expect([isoMas(0), isoMas(1), isoMas(30), isoMas(-14)])
      .toEqual(['2026-10-14', '2026-10-15', '2026-11-13', '2026-09-30']);
    ahora(2026, 12, 31, 22, 0);
    expect(isoMas(1)).toBe('2027-01-01');
  });
  test('el cambio de hora no salta ni repite días', () => {
    ahora(2026, 9, 5, 23, 30);    // esa noche se adelanta la hora
    expect([isoMas(1), isoMas(2)]).toEqual(['2026-09-06', '2026-09-07']);
    ahora(2026, 4, 4, 23, 30);    // y esta se atrasa
    expect([isoMas(1), isoMas(2)]).toEqual(['2026-04-05', '2026-04-06']);
  });
  test('diaMas devuelve el mediodía local de ese día', () => {
    ahora(2026, 10, 14, 23, 30);
    const d = diaMas(3);
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()]).toEqual([2026, 10, 17, 12]);
  });
});

// C6 (v5.1, S108): "hoy" es la fecha de Chile en toda la app, cualquiera sea la zona del aparato. Un computador con la
// hora de Europa a las 21:00 de Chile ya está en el día siguiente: Mi día mezclaba ese "hoy" con el de Chile.
describe('C6: hoyISO con el aparato en otra zona', () => {
  let antes;
  beforeAll(() => { antes = process.env.TZ; process.env.TZ = 'Europe/Madrid'; });
  afterAll(() => { process.env.TZ = antes; });
  // fija el reloj en una hora de Chile de diciembre (UTC-3, horario de verano)
  const enChile = (d, h, min = 0) => { vi.useFakeTimers(); vi.setSystemTime(new Date(Date.UTC(2026, 11, d, h + 3, min))); };

  test('a las 21:00 de Chile del 4 de diciembre (en Madrid ya es el 5) hoy es el 4', () => {
    enChile(4, 21);
    expect(new Date().getDate()).toBe(5);   // la fecha del aparato: el error de antes
    expect(hoyISO()).toBe('2026-12-04');
  });
  test('a las 23:30 de Chile sigue siendo el 4, y mañana es el 5', () => {
    enChile(4, 23, 30);
    expect(hoyISO()).toBe('2026-12-04');
    expect([isoMas(-1), isoMas(1), isoMas(28)]).toEqual(['2026-12-03', '2026-12-05', '2027-01-01']);
  });
  test('diaMas es el mediodía (del aparato) del día de Chile: se lee como ese día', () => {
    enChile(4, 21);
    const d = diaMas(1);
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()]).toEqual([2026, 12, 5, 12]);
  });
});

// Los E2E (pruebas/radar.mjs, isoEnDias) esperan las fechas que guarda y pinta la app: tienen que salir del mismo día
// de Chile. La CI corre en UTC: entre las 21:00 y las 24:00 de Chile (verano) el aparato ya está en el día siguiente.
describe('C6: isoEnDias de los E2E da el mismo día que la app', () => {
  let antes;
  beforeAll(() => { antes = process.env.TZ; process.env.TZ = 'UTC'; });
  afterAll(() => { process.env.TZ = antes; });
  const enUTC = iso => { vi.useFakeTimers(); vi.setSystemTime(new Date(iso)); };

  test.each([
    ['22:30 de Chile del 30 de noviembre (01:30 UTC del 1 de diciembre)', '2026-12-01T01:30:00Z', '2026-11-30'],
    ['23:59 de Chile del 31 de diciembre (en UTC ya es 2027)', '2027-01-01T02:59:00Z', '2026-12-31'],
    ['20:30 de Chile en invierno (00:30 UTC del día siguiente)', '2026-07-16T00:30:00Z', '2026-07-15'],
    ['mediodía de Chile', '2026-11-30T15:00:00Z', '2026-11-30'],
  ])('a las %s', async (_, ahora, hoy) => {
    const { isoEnDias } = await import('../../pruebas/radar.mjs');
    enUTC(ahora);
    expect(isoMas(0)).toBe(hoy);
    expect([-1, 0, 1, 28].map(isoEnDias)).toEqual([-1, 0, 1, 28].map(isoMas));
  });
});

// PT-1 (S116): resguardo de ui/fechas.js (ahora una fachada de calculo/fechas.js) en las dos noches en que Chile cambia
// la hora, con el aparato en tres zonas. Ver src/calculo/fechas-resguardo.test.js.
const reloj = iso => { vi.useFakeTimers(); vi.setSystemTime(new Date(iso)); };
for (const zona of ['UTC', 'Europe/Madrid', 'America/Santiago']) {
  describe(`PT-1: con el aparato en ${zona}`, () => {
    let antes;
    beforeAll(() => { antes = process.env.TZ; process.env.TZ = zona; });
    afterAll(() => { process.env.TZ = antes; });
    test('la noche de abril: 23:30, la 23:00 repetida y las 00:30 del domingo', () => {
      reloj('2026-04-05T02:30:00Z');
      expect([hoyISO(), isoMas(1), isoMas(-1)]).toEqual(['2026-04-04', '2026-04-05', '2026-04-03']);
      reloj('2026-04-05T03:30:00Z');
      expect(hoyISO()).toBe('2026-04-04');
      reloj('2026-04-05T04:30:00Z');
      expect([hoyISO(), isoMas(1)]).toEqual(['2026-04-05', '2026-04-06']);
    });
    test('la noche de septiembre: 23:30 del sábado y 01:30 del domingo', () => {
      reloj('2026-09-06T03:30:00Z');
      expect([hoyISO(), isoMas(1), isoMas(2)]).toEqual(['2026-09-05', '2026-09-06', '2026-09-07']);
      reloj('2026-09-06T04:30:00Z');
      expect([hoyISO(), isoMas(-1)]).toEqual(['2026-09-06', '2026-09-05']);
    });
    test('diaMas: el mediodía del aparato de ese día de Chile', () => {
      reloj('2026-09-06T03:30:00Z');
      const d = diaMas(1);
      expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()]).toEqual([2026, 9, 6, 12]);
    });
  });
}
