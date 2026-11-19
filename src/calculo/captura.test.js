// S99: lo puro de "Actualizar cifras" en B: los textos (costo, "muy seguido", de dónde es cada cifra), cuándo terminó
// el pedido y qué vuelve atrás "Deshacer".
import { describe, test, expect } from 'vitest';
import { textoCosto, textoMuySeguido, origenCifra, finDeCorridas, textoMotivo, cambiosDeCaptura, capturaVisible } from './captura.js';

describe('textoCosto', () => {
  test('en dólares, con coma y dos decimales', () => {
    expect(textoCosto(0.0412)).toBe('US$0,04');
    expect(textoCosto(1.5)).toBe('US$1,50');
    expect(textoCosto(12.345)).toBe('US$12,35');
  });
  test('lo que no llega a un centavo, y lo que no se sabe', () => {
    expect(textoCosto(0.004)).toBe('menos de US$0,01');
    expect(textoCosto(0)).toBe('US$0,00');
    expect(textoCosto(null)).toBe('');
    expect(textoCosto(Number.NaN)).toBe('');
  });
});

describe('textoMuySeguido', () => {
  const ahora = new Date('2026-11-17T14:00:00Z');   // 11:00 en Chile
  test('dice las horas de espera y desde qué hora de Chile se puede', () => {
    expect(textoMuySeguido('2026-11-17T19:40:00Z', 6, ahora)).toBe('Ya se pidieron hace menos de 6 h; vuelve a las 16:40');
  });
  test('si es otro día en Chile, dice "mañana"', () => {
    expect(textoMuySeguido('2026-11-18T05:10:00Z', 6, ahora)).toBe('Ya se pidieron hace menos de 6 h; vuelve mañana a las 02:10');
  });
  test('sin hora, solo la espera', () => {
    expect(textoMuySeguido(null, 6, ahora)).toBe('Ya se pidieron hace menos de 6 h; vuelve más tarde');
  });
});

describe('origenCifra: de dónde y de cuándo es la cifra de una pieza', () => {
  const hoy = '2026-11-17';
  test('Apify, con la fecha de la captura', () => {
    expect(origenCifra({ likes: 3, extra: { captura: { fecha: '2026-11-17' } } }, hoy)).toBe('Apify, hoy');
    expect(origenCifra({ likes: 3, extra: { captura: { fecha: '2026-11-16' } } }, hoy)).toBe('Apify, ayer');
    expect(origenCifra({ likes: 3, extra: { captura: { fecha: '2026-11-03' } } }, hoy)).toBe('Apify, 3 nov');
    expect(origenCifra({ likes: 3, extra: { captura: { fecha: '2025-12-24' } } }, hoy)).toBe('Apify, 24 dic 2025');
  });
  test('registrada en el Radar: a mano, con la fecha del último cambio (en Chile)', () => {
    expect(origenCifra({ likes: 3, extra: { origen: 'radar' }, updated_at: '2026-11-03T15:00:00Z' }, hoy)).toBe('a mano, 3 nov');
    expect(origenCifra({ likes: 3, extra: { origen: 'radar' } }, hoy)).toBe('a mano');
  });
  test('traída por el importador: export', () => {
    expect(origenCifra({ impresiones: 10, extra: {}, updated_at: '2026-11-12T23:30:00-03:00' }, hoy)).toBe('export, 12 nov');
  });
  test('sin cifras, nada', () => {
    expect(origenCifra({ extra: { origen: 'radar' }, updated_at: '2026-11-03T15:00:00Z' }, hoy)).toBe(null);
    expect(origenCifra({ impresiones: null, likes: null, extra: null }, hoy)).toBe(null);
  });
});

describe('finDeCorridas: cuándo terminó el pedido y cuánto costó', () => {
  test('mientras alguna siga pendiente o corriendo, no terminó', () => {
    expect(finDeCorridas([{ estado: 'terminada', costo_usd: 0.02 }, { estado: 'corriendo' }])).toBe(null);
    expect(finDeCorridas([])).toBe(null);
  });
  test('terminadas: el costo suma; si alguna falló, se dice', () => {
    expect(finDeCorridas([{ estado: 'terminada', costo_usd: 0.03 }, { estado: 'terminada', costo_usd: '0.0112' }]))
      .toEqual({ resultado: 'terminada', costo: 0.0412 });
    expect(finDeCorridas([{ estado: 'terminada', costo_usd: 0.03 }, { estado: 'fallida', costo_usd: 0.004 }]))
      .toEqual({ resultado: 'parcial', costo: 0.034 });
    expect(finDeCorridas([{ estado: 'fallida', costo_usd: null }, { estado: 'perdida' }])).toEqual({ resultado: 'fallida', costo: 0 });
  });
});

describe('textoMotivo: por qué no se pidieron', () => {
  test('cada motivo, dicho para el equipo', () => {
    expect(textoMotivo({ motivo: 'sin_piezas' })).toBe('No hay publicaciones de Instagram o TikTok con link para actualizar');
    expect(textoMotivo({ motivo: 'sin_presupuesto' })).toBe('Se acabó el presupuesto de captura del mes: pídele a un admin que revise los topes');
    expect(textoMotivo({ motivo: 'apagada' })).toBe('La captura automática está apagada');
    expect(textoMotivo({ motivo: 'no_configurado' })).toBe('La captura automática está apagada');
    expect(textoMotivo({ motivo: 'apify_fallo' })).toBe('Apify no respondió. Vuelve a intentar en unos minutos');
    expect(textoMotivo({ motivo: 'no_autorizado' })).toBe('No tienes acceso a esta campaña');
    expect(textoMotivo({ motivo: 'muy_seguido', vuelve: '2026-11-17T19:40:00Z' }, { enfriarHoras: 6, ahora: new Date('2026-11-17T14:00:00Z') }))
      .toBe('Ya se pidieron hace menos de 6 h; vuelve a las 16:40');
    expect(textoMotivo({ motivo: 'otro' })).toBe('No se pudieron pedir las cifras. Vuelve a intentar en un momento');
  });
});

describe('cambiosDeCaptura: lo que "Deshacer" vuelve atrás', () => {
  test('solo las piezas que cambiaron, con sus valores de antes (y el extra de antes)', () => {
    const antes = [
      { id: 1, impresiones: null, likes: 10, comentarios: 1, alcance: null, compartidos: null, er: null, emv: null, fecha: null, extra: { origen: 'radar' } },
      { id: 2, impresiones: 5, likes: 1, comentarios: 0, alcance: null, compartidos: null, er: 0.1, emv: 10, fecha: '2026-11-01', extra: {} },
    ];
    const despues = [
      { ...antes[0], impresiones: 500, likes: 40, er: 0.2, emv: 1000, fecha: '2026-11-03', extra: { origen: 'radar', captura: { fecha: '2026-11-17', captura_id: 41 } } },
      { ...antes[1] },
    ];
    expect(cambiosDeCaptura(antes, despues, [41, 42])).toEqual([{
      id: 1,
      importado: { impresiones: 500, likes: 40, er: 0.2, emv: 1000, fecha: '2026-11-03' },
      antes: { impresiones: null, likes: 10, er: null, emv: null, fecha: null, extra: { origen: 'radar' } },
    }]);
  });
  test('una pieza nueva o que ya no está no entra', () => {
    expect(cambiosDeCaptura([], [{ id: 3, likes: 1, extra: { captura: { captura_id: 41 } } }], [41])).toEqual([]);
  });
  test('solo las que escribió una de estas corridas: lo que otro cambió mientras tanto no se toca', () => {
    const a = [{ id: 1, likes: 1, extra: {} }, { id: 2, likes: 1, extra: { captura: { captura_id: 9 } } }];
    const d = [{ id: 1, likes: 5, extra: {} }, { id: 2, likes: 7, extra: { captura: { captura_id: 9 } } }];
    expect(cambiosDeCaptura(a, d, [41])).toEqual([]);
  });
});

describe('capturaVisible: el botón existe solo configurada, encendida y con los posts encendidos', () => {
  test('sin token o apagada, no', () => {
    expect(capturaVisible({ configurado: false })).toBe(false);
    expect(capturaVisible(null)).toBe(false);
    expect(capturaVisible({ configurado: true, encendida: false, tipos: { posts: true } })).toBe(false);
    expect(capturaVisible({ configurado: true, encendida: true, tipos: { posts: false } })).toBe(false);
    expect(capturaVisible({ configurado: true, encendida: true, tipos: { posts: true } })).toBe(true);
  });
});
