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
