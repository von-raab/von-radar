// S99: los topes de gasto de la captura (docs/captura-automatica.md §6): lo que queda del mes, de la campaña y de la
// corrida; el mínimo del actor; las prioridades cuando el mes se acaba; y el "una cada 6 h" de "Actualizar cifras".
import { describe, test, expect } from 'vitest';
import { presupuesto, decidir, PRIORIDAD, MINIMO_USD, maxItems, enfriado, campanasParaPosts, recienPublicada, topeDeCampana,
  TOPE_CAMPANA_MAX } from './topes.js';

const config = { topeMes: 20, gastadoMes: 0, topeCampana: 6, gastadoCampana: 0, topeCorrida: 2 };

describe('presupuesto: lo que queda para una corrida', () => {
  test('el menor entre el tope de la corrida, lo que queda del mes y lo que queda de la campaña', () => {
    expect(presupuesto(config)).toBe(2);
    expect(presupuesto({ ...config, gastadoMes: 19.25 })).toBe(0.75);
    expect(presupuesto({ ...config, gastadoCampana: 5.5 })).toBe(0.5);
  });
  test('una corrida de varias campañas no tiene tope de campaña', () => {
    expect(presupuesto({ ...config, topeCampana: null, gastadoCampana: null, topeCorrida: 3 })).toBe(3);
  });
  test('nunca negativo, y redondeado hacia abajo al centavo', () => {
    expect(presupuesto({ ...config, gastadoMes: 25 })).toBe(0);
    expect(presupuesto({ ...config, gastadoMes: 19.996 })).toBe(0);
    expect(presupuesto({ ...config, gastadoCampana: 5.0049 })).toBe(0.99);
  });
  test('lo que no es un número cuenta como gastado del todo (nunca abre el grifo por un error)', () => {
    expect(presupuesto({ ...config, gastadoMes: undefined })).toBe(0);
    expect(presupuesto({ ...config, topeMes: Number.NaN })).toBe(0);
  });
});

describe('decidir: corre o no', () => {
  test('corre con lo que queda como maxTotalChargeUsd', () => {
    expect(decidir({ ...config, motivo: 'manual' })).toEqual({ correr: true, maxTotalChargeUsd: 2 });
  });
  test('por debajo del mínimo del actor (o de US$0,10) no corre', () => {
    expect(MINIMO_USD).toBe(0.1);
    expect(decidir({ ...config, motivo: 'manual', gastadoMes: 19.95 })).toEqual({ correr: false, motivo: 'sin_presupuesto' });
    expect(decidir({ ...config, motivo: 'manual', gastadoCampana: 5.75, minimoActor: 0.3 }))
      .toEqual({ correr: false, motivo: 'sin_presupuesto' });
    expect(decidir({ ...config, motivo: 'manual', gastadoCampana: 5.65, minimoActor: 0.3 }))
      .toEqual({ correr: true, maxTotalChargeUsd: 0.35 });
  });
  test('prioridades: historias, posts al cierre, posts semanales, perfiles activos, rotación de la base', () => {
    expect(PRIORIDAD.historias).toBe(1);
    expect(PRIORIDAD.cierre).toBe(2);
    expect(PRIORIDAD.manual).toBe(2);
    expect(PRIORIDAD.semanal).toBe(3);
    expect(PRIORIDAD.perfiles).toBe(4);
    expect(PRIORIDAD.base).toBe(5);
  });
  test('las de prioridad 3 a 5 corren solo si queda más del 20 % del tope del mes', () => {
    const casiAgotado = { ...config, topeCampana: null, gastadoCampana: null, gastadoMes: 16.5 };   // quedan 3,50 (17,5 %)
    expect(decidir({ ...casiAgotado, motivo: 'semanal' })).toEqual({ correr: false, motivo: 'sin_presupuesto' });
    expect(decidir({ ...casiAgotado, motivo: 'perfiles' })).toEqual({ correr: false, motivo: 'sin_presupuesto' });
    expect(decidir({ ...casiAgotado, motivo: 'cierre' })).toEqual({ correr: true, maxTotalChargeUsd: 2 });
    expect(decidir({ ...casiAgotado, motivo: 'historias' })).toEqual({ correr: true, maxTotalChargeUsd: 2 });
    expect(decidir({ ...casiAgotado, motivo: 'manual' })).toEqual({ correr: true, maxTotalChargeUsd: 2 });
    expect(decidir({ ...casiAgotado, gastadoMes: 15.9, motivo: 'semanal' })).toEqual({ correr: true, maxTotalChargeUsd: 2 });
  });
  test('un motivo desconocido no corre', () => {
    expect(decidir({ ...config, motivo: 'otro' })).toEqual({ correr: false, motivo: 'sin_presupuesto' });
  });
});

describe('maxItems', () => {
  test('la cantidad pedida más un 10 % (hacia arriba)', () => {
    expect(maxItems(1)).toBe(2);
    expect(maxItems(10)).toBe(11);
    expect(maxItems(100)).toBe(110);
    expect(maxItems(0)).toBe(1);
  });
});

describe('enfriado: "Actualizar cifras" una vez cada enfriar_horas por campaña', () => {
  const ahora = new Date('2026-11-17T13:00:00Z');
  test('sin una corrida anterior, se puede', () => {
    expect(enfriado({ ultima: null, enfriarHoras: 6, ahora })).toEqual({ ok: true });
  });
  test('menos de 6 h después, no: dice desde cuándo se puede', () => {
    expect(enfriado({ ultima: '2026-11-17T10:40:00Z', enfriarHoras: 6, ahora }))
      .toEqual({ ok: false, vuelve: '2026-11-17T16:40:00.000Z' });
  });
  test('justo a las 6 h, sí', () => {
    expect(enfriado({ ultima: '2026-11-17T07:00:00Z', enfriarHoras: 6, ahora })).toEqual({ ok: true });
  });
});

describe('campanasParaPosts: qué campañas entran en una corrida programada', () => {
  const C = [
    { id: 'activa', desde: '2026-11-01', hasta: '2026-11-30' },
    { id: 'cierra-hoy', desde: '2026-10-01', hasta: '2026-11-15' },        // 15 + 2 días = 17
    { id: 'en-gracia', desde: '2026-10-01', hasta: '2026-11-16' },         // hasta + 2 = 18: todavía cuenta
    { id: 'terminada', desde: '2026-09-01', hasta: '2026-11-10' },
    { id: 'futura', desde: '2026-12-01', hasta: '2026-12-31' },
    { id: 'sin-fechas', desde: null, hasta: null },
    { id: 'solo-desde', desde: '2026-11-01', hasta: null },
  ];
  test('semanal: las activas, de `desde` a `hasta` + cierre_dias (una sin fin sigue activa)', () => {
    expect(campanasParaPosts(C, 'semanal', '2026-11-17', 2).map(c => c.id)).toEqual(['activa', 'cierra-hoy', 'en-gracia', 'solo-desde']);
  });
  test('cierre: las que cumplen hoy `hasta` + cierre_dias', () => {
    expect(campanasParaPosts(C, 'cierre', '2026-11-17', 2).map(c => c.id)).toEqual(['cierra-hoy']);
    expect(campanasParaPosts(C, 'cierre', '2026-11-15', 0).map(c => c.id)).toEqual(['cierra-hoy']);
  });
  test('un motivo desconocido no elige nada', () => {
    expect(campanasParaPosts(C, 'otro', '2026-11-17', 2)).toEqual([]);
  });
});

describe('recienPublicada: solo piezas publicadas hace 60 días o menos', () => {
  test('sin fecha cuenta (no se sabe); con fecha, hasta 60 días atrás', () => {
    expect(recienPublicada(null, '2026-11-17')).toBe(true);
    expect(recienPublicada('2026-09-18', '2026-11-17')).toBe(true);
    expect(recienPublicada('2026-09-17', '2026-11-17')).toBe(false);
  });
});

// S102: un admin puede darle a una campaña su propio tope del mes (campanas.extra.tope_captura_usd, Ajustes de la campaña).
describe('topeDeCampana: el tope propio de una campaña o el general', () => {
  test('sin tope propio, el general de captura_config', () => {
    expect(topeDeCampana({ id: 'c1' }, 6)).toBe(6);
    expect(topeDeCampana({ id: 'c1', tope_captura_usd: null }, '6.00')).toBe(6);
    expect(topeDeCampana(null, 6)).toBe(6);
  });
  test('con tope propio, ese (más alto o más bajo que el general, también 0: la campaña no gasta)', () => {
    expect(topeDeCampana({ tope_captura_usd: 3 }, 6)).toBe(3);
    expect(topeDeCampana({ tope_captura_usd: 12.5 }, 6)).toBe(12.5);
    expect(topeDeCampana({ tope_captura_usd: '2.5' }, 6)).toBe(2.5);
    expect(topeDeCampana({ tope_captura_usd: 0 }, 6)).toBe(0);
  });
  test('un valor que no sirve (negativo, sobre el máximo, texto) se ignora: vale el general', () => {
    expect(TOPE_CAMPANA_MAX).toBe(100);
    for (const v of [-1, 100.01, 'mucho', '', true, {}, Number.NaN]) expect(topeDeCampana({ tope_captura_usd: v }, 6)).toBe(6);
  });
});
