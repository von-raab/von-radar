// S76: el cierre por inactividad — cuántas horas valen y cuándo una sesión ya venció.
import { describe, test, expect } from 'vitest';
import { HORAS_INACTIVIDAD, horasInactividad, vencioInactividad, AVISO_INACTIVIDAD, validarHoras } from './inactividad.js';

const H = 3600 * 1000;

describe('horasInactividad', () => {
  test('12 por defecto; entre 1 y 72, en horas enteras', () => {
    expect(HORAS_INACTIVIDAD).toBe(12);
    expect(horasInactividad(undefined)).toBe(12);
    expect(horasInactividad('x')).toBe(12);
    expect(horasInactividad(8)).toBe(8);
    expect(horasInactividad('24')).toBe(24);
    expect(horasInactividad(0)).toBe(1);
    expect(horasInactividad(500)).toBe(72);
    expect(horasInactividad(6.6)).toBe(7);
  });
});

describe('vencioInactividad', () => {
  const ahora = 1_800_000_000_000;
  test('más horas sin uso que el tope: venció', () => {
    expect(vencioInactividad(ahora - 13 * H, ahora, 12)).toBe(true);
  });
  test('justo en el tope o antes: no', () => {
    expect(vencioInactividad(ahora - 12 * H, ahora, 12)).toBe(false);
    expect(vencioInactividad(ahora - 60_000, ahora, 12)).toBe(false);
  });
  test('sin registro (primera vez en este aparato) no cuenta como vencida', () => {
    expect(vencioInactividad(null, ahora, 12)).toBe(false);
    expect(vencioInactividad(NaN, ahora, 12)).toBe(false);
  });
  test('una marca en el futuro (reloj cambiado) no vence', () => {
    expect(vencioInactividad(ahora + 5 * H, ahora, 1)).toBe(false);
  });
  test('usa las horas saneadas', () => {
    expect(vencioInactividad(ahora - 2 * H, ahora, 0)).toBe(true);   // 0 → 1 hora
  });
});

test('el aviso', () => {
  expect(AVISO_INACTIVIDAD).toBe('Cerramos tu sesión por inactividad. Vuelve a entrar para seguir.');
});

describe('validarHoras (Ajustes → Seguridad)', () => {
  test('un número entero entre 1 y 72', () => {
    expect(validarHoras('8')).toEqual({ ok: true, horas: 8 });
    expect(validarHoras(' 72 ')).toEqual({ ok: true, horas: 72 });
  });
  test('vacío, con decimales o fuera de rango: el mensaje, sin sanear en silencio', () => {
    expect(validarHoras('')).toEqual({ ok: false, mensaje: 'Escribe cuántas horas: entre 1 y 72.' });
    expect(validarHoras('0')).toEqual({ ok: false, mensaje: 'Tiene que ser entre 1 y 72 horas.' });
    expect(validarHoras('100')).toEqual({ ok: false, mensaje: 'Tiene que ser entre 1 y 72 horas.' });
    expect(validarHoras('1,5')).toEqual({ ok: false, mensaje: 'Escribe horas enteras, sin decimales.' });
    expect(validarHoras('doce')).toEqual({ ok: false, mensaje: 'Escribe cuántas horas: entre 1 y 72.' });
  });
});
