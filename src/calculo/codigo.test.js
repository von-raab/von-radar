// S76: el código de verificación (TOTP) — cuándo se pide, cómo se escribe y qué decir cuando Auth no lo acepta.
import { describe, test, expect } from 'vitest';
import { pasoDeCodigo, limpiarCodigo, faltaEnCodigo, mensajeDeCodigo, CODIGO_LARGO } from './codigo.js';

describe('pasoDeCodigo', () => {
  test('con la sesión ya en aal2 no se pide nada', () => {
    expect(pasoDeCodigo({ rol: 'admin', exigir: true, actual: 'aal2', siguiente: 'aal2' })).toBe('listo');
  });
  test('quien tiene un código activo (siguiente aal2) lo escribe después de la clave, sea admin o equipo', () => {
    expect(pasoDeCodigo({ rol: 'admin', exigir: true, actual: 'aal1', siguiente: 'aal2' })).toBe('pedir');
    expect(pasoDeCodigo({ rol: 'equipo', exigir: true, actual: 'aal1', siguiente: 'aal2' })).toBe('pedir');
    expect(pasoDeCodigo({ rol: 'admin', exigir: false, actual: 'aal1', siguiente: 'aal2' })).toBe('pedir');
  });
  test('un admin sin código, con la exigencia encendida, tiene que activarlo', () => {
    expect(pasoDeCodigo({ rol: 'admin', exigir: true, actual: 'aal1', siguiente: 'aal1' })).toBe('activar');
  });
  test('con la exigencia apagada, o siendo equipo, sin código se entra igual', () => {
    expect(pasoDeCodigo({ rol: 'admin', exigir: false, actual: 'aal1', siguiente: 'aal1' })).toBe('listo');
    expect(pasoDeCodigo({ rol: 'equipo', exigir: true, actual: 'aal1', siguiente: 'aal1' })).toBe('listo');
  });
  test('un nivel desconocido (null) cuenta como aal1', () => {
    expect(pasoDeCodigo({ rol: 'admin', exigir: true, actual: null, siguiente: null })).toBe('activar');
  });
});

describe('limpiarCodigo y faltaEnCodigo', () => {
  test('deja solo los números, hasta 6 (acepta "123 456" o pegado con espacios)', () => {
    expect(CODIGO_LARGO).toBe(6);
    expect(limpiarCodigo(' 123 456 ')).toBe('123456');
    expect(limpiarCodigo('12-34-56-78')).toBe('123456');
    expect(limpiarCodigo(null)).toBe('');
  });
  test('pide los 6 números', () => {
    expect(faltaEnCodigo('')).toBe('Escribe el código de 6 números de tu app.');
    expect(faltaEnCodigo('12345')).toBe('Al código le faltan números: son 6.');
    expect(faltaEnCodigo('123456')).toBe('');
  });
});

describe('mensajeDeCodigo', () => {
  test('código equivocado o vencido', () => {
    expect(mensajeDeCodigo({ code: 'mfa_verification_failed', status: 422 }))
      .toBe('Ese código no sirve. Escribe el que muestra tu app ahora (cambia cada 30 segundos).');
    expect(mensajeDeCodigo({ code: 'mfa_challenge_expired' }))
      .toBe('Ese código no sirve. Escribe el que muestra tu app ahora (cambia cada 30 segundos).');
  });
  test('demasiados intentos', () => {
    expect(mensajeDeCodigo({ status: 429 })).toBe('Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.');
  });
  test('TOTP apagado en el proyecto', () => {
    expect(mensajeDeCodigo({ code: 'mfa_totp_enroll_not_enabled' }))
      .toBe('Los códigos de verificación no están activados en Supabase. Avísale a quien lo administra.');
    expect(mensajeDeCodigo({ code: 'mfa_totp_verify_not_enabled' }))
      .toBe('Los códigos de verificación no están activados en Supabase. Avísale a quien lo administra.');
  });
  test('sin red', () => {
    expect(mensajeDeCodigo({ name: 'AuthRetryableFetchError' })).toBe('No pudimos conectar con el servidor. Revisa tu conexión y vuelve a intentar.');
    expect(mensajeDeCodigo({})).toBe('No pudimos conectar con el servidor. Revisa tu conexión y vuelve a intentar.');
  });
  test('cualquier otro error', () => {
    expect(mensajeDeCodigo({ code: 'otra_cosa', status: 500 })).toBe('No se pudo confirmar el código. Vuelve a intentar en un momento.');
  });
});
