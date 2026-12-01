// PT-1 (S116): tests de resguardo. Antes de juntar la hora de Chile en calculo/fechas.js, cada módulo que tenía su
// propia copia ("sumar días", la fecha de Chile de un instante, el desfase con UTC) queda fijado aquí por lo que hace
// hacia afuera, con el aparato en tres zonas (UTC, Madrid y Santiago) y en las dos noches en que Chile cambia la hora:
// la del sábado 4 de abril de 2026 (a las 24:00 vuelve a las 23:00, UTC−3 → UTC−4) y la del sábado 5 de septiembre
// (a las 24:00 salta a la 01:00 del domingo, UTC−4 → UTC−3). Tras juntar las copias, estos tests siguen igual.
import { describe, test, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { hoyISO, isoMas, diaMas } from '../ui/fechas.js';
import { partesChile, instanteChile, opcionesRecordar } from './recordatorios.js';
import { diaDeChile } from './midia.js';
import { venceFormulario } from './formulario.js';
import { pasosIniciales, DIAS_DESPACHO } from './seguimiento.js';
import { rangoCliente } from './clientes.js';
import { moverFecha } from './plan.js';
import { resumenCruce } from './cruce.js';
import { diaTxt, origenCifra } from './captura.js';
import { frescuraPerfil } from './frescura.js';
import { rangoPeriodo } from './actividad.js';

const TZ = process.env.TZ;
afterAll(() => { if (TZ === undefined) delete process.env.TZ; else process.env.TZ = TZ; });
afterEach(() => { vi.useRealTimers(); });
/** fija el reloj en un instante UTC @param {string} iso */
const reloj = iso => { vi.useFakeTimers(); vi.setSystemTime(new Date(iso)); };

// Los instantes de las dos noches, en UTC:
//   abril:  02:30Z = 23:30 (UTC−3) del 4; 03:00Z = 23:00 (UTC−4) del 4, otra vez; 04:00Z = 00:00 del 5; 04:30Z = 00:30
//   septiembre: 03:30Z = 23:30 (UTC−4) del 5; 04:00Z = 01:00 (UTC−3) del 6; 04:30Z = 01:30 del 6
for (const zona of ['UTC', 'Europe/Madrid', 'America/Santiago']) {
  describe(`con el aparato en ${zona}`, () => {
    beforeAll(() => { process.env.TZ = zona; });

    describe('ui/fechas.js: hoyISO, isoMas y diaMas', () => {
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

    describe('recordatorios.js: partesChile, instanteChile y "En 3 días"', () => {
      test('partesChile en las dos noches', () => {
        expect(partesChile(new Date('2026-04-05T02:30:00Z'))).toEqual({ fecha: '2026-04-04', h: 23, mi: 30, dia: 6 });
        expect(partesChile(new Date('2026-04-05T03:30:00Z'))).toEqual({ fecha: '2026-04-04', h: 23, mi: 30, dia: 6 });
        expect(partesChile(new Date('2026-04-05T04:30:00Z'))).toEqual({ fecha: '2026-04-05', h: 0, mi: 30, dia: 0 });
        expect(partesChile(new Date('2026-09-06T03:30:00Z'))).toEqual({ fecha: '2026-09-05', h: 23, mi: 30, dia: 6 });
        expect(partesChile(new Date('2026-09-06T04:30:00Z'))).toEqual({ fecha: '2026-09-06', h: 1, mi: 30, dia: 0 });
      });
      test('instanteChile: una hora normal, la 23:30 repetida (la primera) y la medianoche de abril', () => {
        expect(instanteChile('2026-06-10', 9).toISOString()).toBe('2026-06-10T13:00:00.000Z');
        expect(instanteChile('2026-12-10', 9).toISOString()).toBe('2026-12-10T12:00:00.000Z');
        expect(instanteChile('2026-04-04', 23, 30).toISOString()).toBe('2026-04-05T02:30:00.000Z');
        expect(instanteChile('2026-04-05', 0).toISOString()).toBe('2026-04-05T04:00:00.000Z');
        expect(instanteChile('2026-09-05', 23, 59).toISOString()).toBe('2026-09-06T03:59:00.000Z');
        expect(instanteChile('2026-09-06', 9).toISOString()).toBe('2026-09-06T12:00:00.000Z');
      });
      test('instanteChile en el hueco de septiembre (00:30 del 6 no existe): hoy da las 23:30 del 5 (UTC−4)', () => {
        expect(instanteChile('2026-09-06', 0, 30).toISOString()).toBe('2026-09-06T03:30:00.000Z');
      });
      test('"Mañana" y "En 3 días" a las 9:00 de Chile, cruzando el cambio', () => {
        const o = opcionesRecordar(new Date('2026-09-06T03:30:00Z'));
        expect(o.find(x => x.clave === 'manana')?.para).toBe('2026-09-06T12:00:00.000Z');
        expect(o.find(x => x.clave === 'tres')?.para).toBe('2026-09-08T12:00:00.000Z');
        const a = opcionesRecordar(new Date('2026-04-05T02:30:00Z'));
        expect(a.find(x => x.clave === 'manana')?.para).toBe('2026-04-05T13:00:00.000Z');
        expect(a.find(x => x.clave === 'tres')?.para).toBe('2026-04-07T13:00:00.000Z');
      });
    });

    describe('midia.js y frescura.js: la fecha de Chile de un instante', () => {
      test('diaDeChile en las dos noches; sin instante o con uno malo, null', () => {
        expect(diaDeChile('2026-04-05T03:30:00Z')).toBe('2026-04-04');
        expect(diaDeChile('2026-04-05T04:00:00Z')).toBe('2026-04-05');
        expect(diaDeChile('2026-09-06T03:59:00Z')).toBe('2026-09-05');
        expect(diaDeChile('2026-09-06T04:00:00Z')).toBe('2026-09-06');
        expect([diaDeChile(null), diaDeChile(''), diaDeChile('x')]).toEqual([null, null, null]);
      });
      test('frescuraPerfil cuenta los días con la fecha de Chile del export', () => {
        const f = frescuraPerfil({ export: '2026-09-06T03:30:00Z', hoy: '2026-09-07' });
        const g = frescuraPerfil({ export: '2026-09-06T04:30:00Z', hoy: '2026-09-07' });
        expect(f).not.toEqual(g);
        expect(frescuraPerfil({ export: '2026-09-05', hoy: '2026-09-07' })).toEqual(f);
      });
    });

    describe('formulario.js: venceFormulario', () => {
      const ahora = new Date('2026-03-01T15:00:00Z');
      test('al terminar el día de fin en Chile, en invierno y en verano', () => {
        expect(venceFormulario('2026-06-10', new Date('2026-05-01T15:00:00Z'))).toBe('2026-06-11T04:00:00.000Z');
        expect(venceFormulario('2026-03-20', ahora)).toBe('2026-03-21T03:00:00.000Z');
      });
      test('el sábado en que empieza el horario de verano: a las 24:00 (UTC−4)', () => {
        expect(venceFormulario('2026-09-05', new Date('2026-08-01T15:00:00Z'))).toBe('2026-09-06T04:00:00.000Z');
      });
      test('el sábado en que termina: a la medianoche de Chile (00:00 UTC−4; antes de BUG-11, una hora antes)', () => {
        expect(venceFormulario('2026-04-04', ahora)).toBe('2026-04-05T04:00:00.000Z');
      });
    });

    describe('actividad.js: rangoPeriodo', () => {
      // BUG-12 (fijado como está): "hoy" parte en la medianoche del aparato. A las 22:00 de Chile del 9 de junio:
      const HOY = { UTC: '2026-06-10T00:00:00.000Z', 'Europe/Madrid': '2026-06-09T22:00:00.000Z',
        'America/Santiago': '2026-06-09T04:00:00.000Z' };
      test('BUG-12: "hoy" y 7 días desde la medianoche del aparato', () => {
        const ahora = new Date('2026-06-10T02:00:00Z');
        expect(rangoPeriodo('hoy', ahora).desde).toBe(HOY[zona]);
        expect(new Date(/** @type {string} */ (rangoPeriodo('7', ahora).desde)).getTime())
          .toBe(new Date(HOY[zona]).getTime() - 6 * 86400000);
        expect([rangoPeriodo('todo', ahora).desde, rangoPeriodo('x', ahora).desde]).toEqual([null, null]);
      });
    });

    describe('sumar días: seguimiento, clientes, plan, cruce y captura', () => {
      test('pasosIniciales: el despacho vence a los 3 días, cruzando el cambio y el año', () => {
        expect(DIAS_DESPACHO).toBe(3);
        expect(pasosIniciales({ desde: '2026-04-03' }, '2026-04-01')[1].vence).toBe('2026-04-06');
        expect(pasosIniciales({ desde: '2026-09-04' }, '2026-09-01')[1].vence).toBe('2026-09-07');
        expect(pasosIniciales({}, '2026-12-30')[1].vence).toBe('2027-01-02');
      });
      test('rangoCliente: 90 días y 12 meses', () => {
        expect(rangoCliente('90d', '2026-04-05')).toEqual({ desde: '2026-01-06', hasta: '2026-04-05',
          antes: { desde: '2025-10-08', hasta: '2026-01-05' } });
        expect(rangoCliente('12m', '2026-09-06')).toEqual({ desde: '2025-09-07', hasta: '2026-09-06',
          antes: { desde: '2024-09-07', hasta: '2025-09-06' } });
        // un 29 de febrero: el año anterior no lo tiene y el "12 meses" parte el 2 de marzo (así está; no es de S116)
        expect(rangoCliente('12m', '2028-02-29').desde).toBe('2027-03-02');
      });
      test('moverFecha: adelante y atrás, cruzando el cambio, el mes y el año', () => {
        expect(moverFecha('2026-09-05', 1)).toBe('2026-09-06');
        expect(moverFecha('2026-04-04', 2)).toBe('2026-04-06');
        expect(moverFecha('2026-03-01', -1)).toBe('2026-02-28');
        expect(moverFecha('2026-12-31', 1)).toBe('2027-01-01');
        expect(moverFecha(null, 1)).toBeNull();
      });
      test('resumenCruce: vence lo que tiene fecha antes de hoy menos los días de gracia', () => {
        const plan = ['2026-04-03', '2026-04-04', '2026-09-04', '2026-09-05'].map((fecha, i) =>
          ({ id: i + 1, campana_id: 'c', estado: 'pendiente', fecha, pieza_id: null }));
        const r = d => resumenCruce({ campanaId: 'c', piezas: [], plan, hoy: d, cfg: { dias_gracia: 1 } }).ids.vencidas;
        expect(r('2026-04-05')).toEqual([1]);
        expect(r('2026-09-06')).toEqual([1, 2, 3]);
      });
      test('captura: "hoy", "ayer" y la fecha de Chile de una cifra capturada', () => {
        expect([diaTxt('2026-04-05', '2026-04-05'), diaTxt('2026-04-04', '2026-04-05'), diaTxt('2026-03-31', '2026-04-01')])
          .toEqual(['hoy', 'ayer', 'ayer']);
        expect(diaTxt('2026-09-04', '2026-09-06')).toBe('4 sept');
        expect(origenCifra({ extra: { captura: { fecha: '2026-04-05T03:30:00Z' } } }, '2026-04-05')).toBe('Apify, ayer');
        expect(origenCifra({ extra: { captura: { fecha: '2026-04-05' } } }, '2026-04-05')).toBe('Apify, hoy');
      });
    });
  });
}
