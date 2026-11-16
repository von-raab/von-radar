// S76: el generador de códigos TOTP de los E2E (pruebas/s76-*.spec.mjs). Con los vectores del RFC 6238 (SHA-1).
import { describe, test, expect } from 'vitest';
import { codigoTotp, base32 } from './totp.js';

// La semilla del RFC ("12345678901234567890" en ASCII) en base32, como la entrega Supabase Auth.
const SEMILLA = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('codigoTotp', () => {
  test('los vectores del RFC 6238, en 6 dígitos', () => {
    expect(codigoTotp(SEMILLA, 59 * 1000)).toBe('287082');
    expect(codigoTotp(SEMILLA, 1111111109 * 1000)).toBe('081804');
    expect(codigoTotp(SEMILLA, 1234567890 * 1000)).toBe('005924');
    expect(codigoTotp(SEMILLA, 2000000000 * 1000)).toBe('279037');
  });
  test('acepta la clave con minúsculas, espacios y relleno', () => {
    expect(codigoTotp('gezd gnbv gy3t qojq gezd gnbv gy3t qojq==', 59 * 1000)).toBe('287082');
  });
});

describe('base32', () => {
  test('decodifica a bytes', () => {
    expect(base32('GEZDGNBV').toString('ascii')).toBe('12345');
  });
  test('un carácter fuera del alfabeto lanza', () => {
    expect(() => base32('GEZ1')).toThrow();
  });
});
