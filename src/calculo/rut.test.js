// RUT: módulo 11. Todos los RUT de acá son inventados; el dígito verificador se sacó a mano.
import { test, expect } from 'vitest';
import { rutValido } from './rut.js';

test('acepta un RUT bien escrito, con o sin puntos y guion', () => {
  expect(rutValido('12.345.678-5')).toBe(true);
  expect(rutValido('12345678-5')).toBe(true);
  expect(rutValido('123456785')).toBe(true);
  expect(rutValido(' 11.111.111-1 ')).toBe(true);
});

test('rechaza el mismo RUT con otro dígito verificador', () => {
  expect(rutValido('12.345.678-4')).toBe(false);
  expect(rutValido('12.345.678-K')).toBe(false);
});

test('el verificador 10 se escribe K (también en minúscula) y el 11 se escribe 0', () => {
  expect(rutValido('10.000.030-K')).toBe(true);
  expect(rutValido('10.000.030-k')).toBe(true);
  expect(rutValido('10.000.030-0')).toBe(false);
  expect(rutValido('10.000.004-0')).toBe(true);
  expect(rutValido('10.000.004-K')).toBe(false);
});

test('un RUT de 7 dígitos más el verificador también vale', () => {
  expect(rutValido('1.000.000-9')).toBe(true);
});

test('rechaza los largos imposibles, una K en el cuerpo y lo vacío', () => {
  expect(rutValido('100.000-4')).toBe(false);        // 7 caracteres
  expect(rutValido('123.456.789-0')).toBe(false);    // 10 caracteres
  expect(rutValido('1234567K-5')).toBe(false);
  expect(rutValido('')).toBe(false);
  expect(rutValido(null)).toBe(false);
  expect(rutValido(undefined)).toBe(false);
});
