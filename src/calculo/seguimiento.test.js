import { describe, test, expect } from 'vitest';
import { ESTADOS, ESTADO_LBL, estadoDe, cifrasCampana, piezasTxt, pasosIniciales } from './seguimiento.js';

describe('estadoDe', () => {
  test('manda el estado que guardó el equipo', () => {
    expect(estadoDe({ estado: 'acepto', act: 1 })).toBe('acepto');
    expect(estadoDe({ estado: 'publico' })).toBe('publico');
  });
  test('sin estado (o uno inválido): publicó si el export dice que publicó, si no invitado', () => {
    expect(estadoDe({ act: 1 })).toBe('publico');
    expect(estadoDe({ act: 0 })).toBe('invitado');
    expect(estadoDe({ estado: 'otro' })).toBe('invitado');
    expect(estadoDe({})).toBe('invitado');
  });
  test('los tres estados tienen su nombre', () => {
    expect(ESTADOS.map(e => ESTADO_LBL[e])).toEqual(['Invitado', 'Aceptó', 'Publicó']);
  });
});

describe('cifrasCampana', () => {
  test('cuenta invitados, aceptaron (incluye a quien publicó), publicaron y las piezas de quienes publicaron', () => {
    const c = cifrasCampana([
      { estado: 'invitado', pub: 2 },
      { estado: 'acepto', pub: 1 },
      { estado: 'publico', pub: 3 },
    ]);
    expect(c).toEqual({ invitados: 3, aceptaron: 2, publicaron: 1, piezas: 3, comprometidas: 6, alcance: null, emv: null });
  });
  test('alcance y EMV son los medidos; sin medición quedan en null', () => {
    const c = cifrasCampana([{ act: 1, pub: 2, imp: 1000, emv: 5000 }, { act: 0, imp: null }]);
    expect(c).toMatchObject({ publicaron: 1, piezas: 2, alcance: 1000, emv: 5000 });
    expect(cifrasCampana([])).toMatchObject({ invitados: 0, alcance: null, emv: null });
  });
  test('cambiar uno a "publicó" sube publicaron y piezas', () => {
    const filas = [{ estado: 'invitado', pub: 2 }, { estado: 'invitado', pub: 1 }];
    expect(cifrasCampana(filas).publicaron).toBe(0);
    filas[0].estado = 'publico';
    expect(cifrasCampana(filas)).toMatchObject({ aceptaron: 1, publicaron: 1, piezas: 2 });
  });
});

describe('piezasTxt', () => {
  test('por formato, o el total, o una raya', () => {
    expect(piezasTxt({ piezas_por_formato: { Reel: 1, Story: 2, Post: 0 } })).toBe('1 Reel · 2 Story');
    expect(piezasTxt({ pub: 1 })).toBe('1 pieza');
    expect(piezasTxt({ pub: 3, piezas_por_formato: {} })).toBe('3 piezas');
    expect(piezasTxt({})).toBe('—');
  });
});

describe('pasosIniciales', () => {
  test('seguimiento al inicio y despacho 3 días después', () => {
    expect(pasosIniciales({ desde: '2026-11-10', hasta: '2026-12-10' }, '2026-11-03')).toEqual([
      { paso: 'Dejar la campaña bajo seguimiento en Lefty', vence: '2026-11-10' },
      { paso: 'Despachar los productos', vence: '2026-11-13' },
    ]);
  });
  test('una campaña que ya empezó parte hoy; nada vence después del término', () => {
    expect(pasosIniciales({ desde: '2026-10-01', hasta: '2026-11-04' }, '2026-11-03').map(p => p.vence))
      .toEqual(['2026-11-03', '2026-11-04']);
    expect(pasosIniciales({ desde: '2026-12-30', hasta: '2027-01-01' }, '2026-11-03').map(p => p.vence))
      .toEqual(['2026-12-30', '2027-01-01']);
  });
  test('sin fechas: hoy y hoy + 3 (cruza meses y años)', () => {
    expect(pasosIniciales({}, '2026-12-30').map(p => p.vence)).toEqual(['2026-12-30', '2027-01-02']);
  });
});
