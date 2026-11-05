// S59: la política de la clave es solo el largo (6, el mínimo de Supabase): sin mayúsculas, números ni símbolos.
import { describe, test, expect } from 'vitest';
import { CLAVE_MINIMA, faltaEnClave } from './sesion.js';
import { CLAVE_MINIMA as MINIMA_DE_LA_FUNCION } from '../../supabase/functions/admin-usuarios/reglas.js';

describe('faltaEnClave', () => {
  test('el mínimo es 6, igual que el de la función admin-usuarios y el de config.toml', () => {
    expect(CLAVE_MINIMA).toBe(6);
    expect(MINIMA_DE_LA_FUNCION).toBe(CLAVE_MINIMA);
  });
  test('con menos de 6 dice cuántos faltan como mínimo', () => {
    expect(faltaEnClave('abc12')).toBe('Le falta: 6 caracteres como mínimo.');
    expect(faltaEnClave('')).toBe('Le falta: 6 caracteres como mínimo.');
  });
  test('6 caracteres cualquiera alcanzan: no pide mayúsculas, números ni símbolos', () => {
    expect(faltaEnClave('abcdef')).toBe('');
    expect(faltaEnClave('123456')).toBe('');
    expect(faltaEnClave('ABCDEF')).toBe('');
  });
});
