// S102: lo puro de Ajustes → Captura automática y de la línea de captura de una campaña (calculo/captura.js): el estado,
// los topes, el gasto del mes, cada corrida de la tabla, "Probar conexión" y el costo estimado de cada tipo.
import { describe, test, expect } from 'vitest';
import { estadoTexto, validarTopes, validarTopePropio, resumenGasto, barraGasto, filaCorrida, textoProbar, textoLimitesApify,
  textoMonto, PRECIOS_CAPTURA, estimarCostos, textoEstimado, volumenCaptura, textoGastoCampana, cambiosDeConfig,
  RANGOS_CAPTURA, configPlana } from './captura.js';
import { ACTORES } from '../../supabase/functions/captura/actores.js';
import { TOPE_CAMPANA_MAX } from '../../supabase/functions/captura/topes.js';

const encendida = { configurado: true, encendida: true, mes: { gastado: 3, tope: 20 } };

describe('estadoTexto', () => {
  test('sin token, no configurada (lo único que se ve)', () => {
    expect(estadoTexto({ configurado: false })).toBe('No configurada: falta el token de Apify');
    expect(estadoTexto(null)).toBe('No configurada: falta el token de Apify');
  });
  test('apagada, encendida y encendida sin presupuesto (lo que queda del mes no alcanza para una corrida)', () => {
    expect(estadoTexto({ ...encendida, encendida: false })).toBe('Apagada');
    expect(estadoTexto(encendida)).toBe('Encendida');
    expect(estadoTexto({ ...encendida, mes: { gastado: 19.95, tope: 20 } })).toBe('Encendida, sin presupuesto este mes');
    expect(estadoTexto({ ...encendida, mes: { gastado: 0, tope: 0 } })).toBe('Encendida, sin presupuesto este mes');
  });
});

describe('textoMonto', () => {
  test('entero sin decimales; con centavos, dos decimales con coma', () => {
    expect(textoMonto(20)).toBe('US$20');
    expect(textoMonto(0)).toBe('US$0');
    expect(textoMonto(12.4)).toBe('US$12,40');
    expect(textoMonto('6.00')).toBe('US$6');
    expect(textoMonto(0.004)).toBe('menos de US$0,01');
    expect(textoMonto(null)).toBe('');
  });
});

describe('resumenGasto y barraGasto', () => {
  test('"US$12,40 de US$20 · 62 %"', () => {
    expect(resumenGasto({ gastado: 12.4, tope: 20 })).toBe('US$12,40 de US$20 · 62 %');
    expect(resumenGasto({ gastado: 0, tope: 20 })).toBe('US$0 de US$20 · 0 %');
  });
  test('con el tope en 0, sin porcentaje; pasado del tope, más de 100 %', () => {
    expect(resumenGasto({ gastado: 0, tope: 0 })).toBe('US$0 de US$0');
    expect(resumenGasto({ gastado: 21, tope: 20 })).toBe('US$21 de US$20 · 105 %');
  });
  test('la barra: el ancho hasta 100 y el nivel (ok, alto desde el 80 %, lleno)', () => {
    expect(barraGasto({ gastado: 5, tope: 20 })).toEqual({ pct: 25, nivel: 'ok' });
    expect(barraGasto({ gastado: 16, tope: 20 })).toEqual({ pct: 80, nivel: 'alto' });
    expect(barraGasto({ gastado: 25, tope: 20 })).toEqual({ pct: 100, nivel: 'lleno' });
    expect(barraGasto({ gastado: 0, tope: 0 })).toEqual({ pct: 100, nivel: 'lleno' });
  });
});

describe('validarTopes: los rangos de captura_config (§8)', () => {
  const buenos = { tope_mes_usd: 20, tope_campana_usd: 6, tope_corrida_usd: 2, cierre_dias: 2, dias_imagen: 180 };
  test('los rangos son los de la base', () => {
    expect(RANGOS_CAPTURA).toEqual({ tope_mes_usd: [0, 500], tope_campana_usd: [0, 100], tope_corrida_usd: [0, 50],
      cierre_dias: [0, 14], dias_imagen: [30, 730] });
    expect(RANGOS_CAPTURA.tope_campana_usd[1]).toBe(TOPE_CAMPANA_MAX);
  });
  test('todo en rango → ok, con los montos al centavo', () => {
    expect(validarTopes({ ...buenos, tope_mes_usd: 25.555 })).toEqual({ ok: true, errores: {},
      valores: { ...buenos, tope_mes_usd: 25.56 } });
  });
  test('fuera de rango, vacío o que no es número: el mensaje de cada campo', () => {
    const r = validarTopes({ ...buenos, tope_mes_usd: 501, tope_corrida_usd: Number.NaN, cierre_dias: 1.5, dias_imagen: 10 });
    expect(r.ok).toBe(false);
    expect(r.errores).toEqual({
      tope_mes_usd: 'Escribe un monto entre US$0 y US$500.',
      tope_corrida_usd: 'Escribe un monto entre US$0 y US$50.',
      cierre_dias: 'Escribe un número entero entre 0 y 14.',
      dias_imagen: 'Escribe un número entero entre 30 y 730.',
    });
  });
  test('solo revisa los campos que vienen', () => {
    expect(validarTopes({ tope_mes_usd: 10 })).toEqual({ ok: true, errores: {}, valores: { tope_mes_usd: 10 } });
  });
});

describe('validarTopePropio', () => {
  test('vacío: sin tope propio (null); un monto de 0 a 100', () => {
    expect(validarTopePropio(Number.NaN)).toEqual({ ok: true, valor: null });
    expect(validarTopePropio(3.456)).toEqual({ ok: true, valor: 3.46 });
    expect(validarTopePropio(0)).toEqual({ ok: true, valor: 0 });
  });
  test('fuera de rango', () => {
    expect(validarTopePropio(101)).toEqual({ ok: false, mensaje: 'Escribe un monto entre US$0 y US$100, o déjalo vacío para usar el general.' });
    expect(validarTopePropio(-1).ok).toBe(false);
  });
});

describe('filaCorrida: una fila de "Últimas corridas"', () => {
  const ahora = new Date('2026-11-19T15:00:00Z');   // 12:00 en Chile
  const campanas = new Map([['c1', 'Campaña Ficticia']]);
  test('tipo, motivo, campaña, estado, ítems, costo y cuándo (hora de Chile)', () => {
    expect(filaCorrida({ tipo: 'posts', motivo: 'manual', campana_id: 'c1', estado: 'terminada', items_pedidos: 15,
      items_recibidos: 12, costo_usd: 0.04, costo_final: true, creada: '2026-11-19T13:30:00Z' }, { campanas, ahora }))
      .toEqual({ tipo: 'Posts y videos', motivo: 'Manual', campana: 'Campaña Ficticia', estado: 'Terminada', items: '12 de 15',
        costo: 'US$0,04', cuando: 'hoy, 10:30', aviso: null });
  });
  test('sin presupuesto va en ámbar; fallida y perdida, en rojo', () => {
    const f = filaCorrida({ tipo: 'historias', motivo: 'diaria', campana_id: null, estado: 'sin_presupuesto', items_pedidos: 40,
      costo_usd: null, creada: '2026-11-18T23:00:00Z' }, { campanas, ahora });
    expect(f).toEqual({ tipo: 'Historias', motivo: 'Diaria', campana: 'Varias', estado: 'Sin presupuesto', items: '40',
      costo: '—', cuando: 'ayer, 20:00', aviso: 'ambar' });
    expect(filaCorrida({ tipo: 'perfiles', motivo: 'base', estado: 'fallida', creada: '2026-11-02T12:00:00Z' }, { campanas, ahora }))
      .toMatchObject({ tipo: 'Perfiles', motivo: 'Rotación de la base', estado: 'Falló', aviso: 'rojo', items: '—', cuando: '2 nov, 09:00' });
    expect(filaCorrida({ tipo: 'posts', motivo: 'semanal', estado: 'perdida', creada: '2026-11-02T12:00:00Z' }, { campanas, ahora }).aviso)
      .toBe('rojo');
  });
  test('el costo sin cerrar dice "preliminar"; una campaña que no está en memoria, "Otra campaña"', () => {
    expect(filaCorrida({ tipo: 'posts', motivo: 'cierre', campana_id: 'c9', estado: 'terminada', items_pedidos: 2, items_recibidos: 2,
      costo_usd: 1.2, costo_final: false, creada: '2026-11-19T11:00:00Z' }, { campanas, ahora }))
      .toMatchObject({ campana: 'Otra campaña', costo: 'US$1,20 · preliminar', motivo: 'Al cierre' });
  });
});

describe('textoProbar y textoLimitesApify', () => {
  test('conectado con el plan; sin plan, solo conectado', () => {
    expect(textoProbar({ ok: true, plan: 'STARTER' })).toEqual({ ok: true, texto: 'Conectado · plan Starter' });
    expect(textoProbar({ ok: true, plan: null })).toEqual({ ok: true, texto: 'Conectado' });
  });
  test('los motivos', () => {
    expect(textoProbar({ ok: false, motivo: 'apify_fallo' }).texto).toBe('Apify no respondió: revisa el token o vuelve a intentar en unos minutos');
    expect(textoProbar({ ok: false, motivo: 'no_configurado' }).texto).toBe('Falta el token de Apify');
    expect(textoProbar({ ok: false, motivo: 'no_autorizado' }).texto).toBe('Para probar la conexión entra con tu código de verificación');
    expect(textoProbar(null).texto).toBe('No se pudo probar la conexión. Vuelve a intentar en un momento');
  });
  test('lo que dice Apify del mes, si el token deja leerlo', () => {
    expect(textoLimitesApify({ usadoMesUsd: 3.1, maxMensualUsd: 25 })).toBe('Apify dice: US$3,10 de US$25 este mes');
    expect(textoLimitesApify({ usadoMesUsd: 3.1, maxMensualUsd: null })).toBe('Apify dice: US$3,10 este mes');
    expect(textoLimitesApify(null)).toBe('');
    expect(textoLimitesApify({ usadoMesUsd: null })).toBe('');
  });
});

describe('el costo estimado de cada tipo (precios de §2)', () => {
  test('los precios son los de actores.js', () => {
    expect(PRECIOS_CAPTURA).toEqual({
      posts_instagram: ACTORES.posts_instagram.precioPorMilUsd, posts_tiktok: ACTORES.posts_tiktok.precioPorMilUsd,
      historias: ACTORES.historias.precioPorMilUsd, historias_corrida: 0.099, historias_respaldo: ACTORES.historias_respaldo.precioPorMilUsd,
      perfiles_instagram: ACTORES.perfiles_instagram.precioPorMilUsd, perfiles_tiktok: ACTORES.perfiles_tiktok.precioPorMilUsd,
    });
  });
  test('el escenario base del PRD (§9) da lo mismo que su tabla', () => {
    const c = estimarCostos({ historias: 96, piezasIg: 54, piezasTt: 126, perfilesIg: 124, perfilesTt: 66, baseIg: 4451, baseTt: 2097 });
    expect(c.posts).toBeCloseTo(216 * 0.0027 + 504 * 0.003, 2);          // ≈ 2,1
    expect(c.historias).toBeCloseTo(2880 * 0.0028 + 30 * 0.099, 2);      // ≈ 11,0
    expect(c.perfiles_activos).toBeCloseTo((124 * 2.6 + 66 * 5) / 1000 * 4.33, 2);   // ≈ 2,8
    expect(c.perfiles_base).toBeCloseTo((4451 * 2.6 + 2097 * 5) / 1000 / 3, 2);       // ≈ 7,4
  });
  test('sin nadie a quien pedirle, 0 (sin el cargo por corrida); con el actor de respaldo, su precio', () => {
    expect(estimarCostos({ historias: 0 }).historias).toBe(0);
    expect(estimarCostos({ historias: 100 }, { actorHistorias: 'respaldo' }).historias).toBeCloseTo(100 * 30 * 0.0025, 4);
  });
  test('el texto: aprox., redondeado al dólar', () => {
    expect(textoEstimado(11.04)).toBe('aprox. US$11 al mes');
    expect(textoEstimado(0.4)).toBe('aprox. menos de US$1 al mes');
    expect(textoEstimado(0)).toBe('aprox. US$0 al mes');
  });
});

describe('volumenCaptura: a quién se le pediría con lo que hay hoy', () => {
  const ig = id => ({ id, red: 'INSTA' }), tt = id => ({ id, red: 'TIK_TOK' });
  test('historias: Aceptó o Publicó con Instagram, sin repetir; piezas: las comprometidas (al menos 1) de quien no rechazó', () => {
    const campanas = [
      { creadores: [
        { id: 'p1', estado: 'acepto', piezas: 2, cuentas: [ig(1), tt(2)] },
        { id: 'p2', estado: 'publico', piezas: 0, cuentas: [ig(3)] },
        { id: 'p3', estado: 'invitado', piezas: 1, cuentas: [ig(4)] },
        { id: 'p4', estado: 'rechazo', piezas: 3, cuentas: [tt(5)] },
        { id: 'p5', estado: 'acepto', piezas: 1, cuentas: [{ id: 6, red: 'YOUTUBE' }] },
      ] },
      { creadores: [{ id: 'p1', estado: 'acepto', piezas: 1, cuentas: [ig(1), tt(2)] }] },
    ];
    expect(volumenCaptura({ campanas, cuentas: [ig(1), tt(2), ig(3), ig(4), tt(5), tt(7)] })).toEqual({
      historias: 2,                     // p1 y p2 (p1 una vez aunque esté en dos)
      piezasIg: 2, piezasTt: 3,         // p1 (con TikTok): 2 + 1; p2: 1 (Instagram); p3: 1 (Instagram); p4 rechazó; p5 sin IG ni TT
      perfilesIg: 3, perfilesTt: 2,     // las cuentas de todos sus creadores, sin repetir (1, 3, 4 y 2, 5)
      baseIg: 3, baseTt: 3,
    });
  });
});

describe('textoGastoCampana', () => {
  test('"Captura: US$1,20 de US$6 este mes", y si es su tope propio', () => {
    expect(textoGastoCampana({ gastado: 1.2, tope: 6, propio: false })).toBe('Captura: US$1,20 de US$6 este mes');
    expect(textoGastoCampana({ gastado: 0, tope: 3, propio: true })).toBe('Captura: US$0 de US$3 este mes (tope propio)');
  });
});

describe('cambiosDeConfig: lo que cambió y lo de antes (para Deshacer)', () => {
  test('solo las llaves que cambiaron', () => {
    expect(cambiosDeConfig({ encendida: false, tope_mes_usd: 20, cierre_dias: 2 }, { encendida: true, tope_mes_usd: 20, cierre_dias: 3 }))
      .toEqual({ cambios: { encendida: true, cierre_dias: 3 }, antes: { encendida: false, cierre_dias: 2 } });
    expect(cambiosDeConfig({ tope_mes_usd: '20.00' }, { tope_mes_usd: 20 })).toEqual({ cambios: {}, antes: {} });
  });
});

describe('configPlana: estado_captura() con los nombres de las columnas de captura_config', () => {
  test('aplana tipos y topes y pasa los montos a número', () => {
    expect(configPlana({ encendida: false, tipos: { historias: true, posts: true, perfiles_activos: true, perfiles_base: false },
      actor_historias: 'principal', topes: { mes: '20.00', campana: '6.00', corrida: '2.00' }, cierre_dias: 2, enfriar_horas: 6,
      guardar_imagen_historias: true, dias_imagen: 180, gastado_mes: '1.25', version: 3, ultimo_aviso: null }))
      .toEqual({ encendida: false, historias: true, posts: true, perfiles_activos: true, perfiles_base: false,
        actor_historias: 'principal', tope_mes_usd: 20, tope_campana_usd: 6, tope_corrida_usd: 2, cierre_dias: 2,
        guardar_imagen_historias: true, dias_imagen: 180, gastado_mes: 1.25, version: 3, ultimo_aviso: null });
  });
  test('sin fila (no es miembro): null', () => {
    expect(configPlana(null)).toBe(null);
  });
});
