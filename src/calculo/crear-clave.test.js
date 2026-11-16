// S80 · Lo puro de la página /crear-clave: leer el enlace del correo, validar las dos contraseñas y decir qué pasó.
import { describe, test, expect } from 'vitest';
import { leerEnlace, validarClaves, problemaDeEnlace, problemaDeClave, TEXTOS } from './crear-clave.js';

const HASH = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8';

describe('leerEnlace', () => {
  test('lee token_hash y type de la query (invite o recovery)', () => {
    expect(leerEnlace(`?token_hash=${HASH}&type=invite`)).toEqual({ token_hash: HASH, type: 'invite' });
    expect(leerEnlace(`?type=recovery&token_hash=${HASH}`)).toEqual({ token_hash: HASH, type: 'recovery' });
    expect(leerEnlace(`?token_hash=pkce_${HASH}&type=recovery`)).toEqual({ token_hash: `pkce_${HASH}`, type: 'recovery' });
  });
  test('sin token, con otro tipo o con un token raro: null (no se le pregunta nada a Auth)', () => {
    expect(leerEnlace('')).toBeNull();
    expect(leerEnlace('?type=invite')).toBeNull();
    expect(leerEnlace(`?token_hash=${HASH}`)).toBeNull();
    expect(leerEnlace(`?token_hash=${HASH}&type=magiclink`)).toBeNull();
    expect(leerEnlace(`?token_hash=${HASH}&type=email_change`)).toBeNull();
    expect(leerEnlace('?token_hash=corto&type=invite')).toBeNull();
    expect(leerEnlace(`?token_hash=${HASH}<script>&type=invite`)).toBeNull();
    expect(leerEnlace(`?token_hash=${'a'.repeat(300)}&type=invite`)).toBeNull();
  });
});

describe('validarClaves', () => {
  test('6 o más, sin otras reglas, y las dos iguales', () => {
    expect(validarClaves('abcdef', 'abcdef')).toBeNull();
    expect(validarClaves('111111', '111111')).toBeNull();
  });
  test('dice qué campo falla y por qué', () => {
    expect(validarClaves('', '')).toEqual({ campo: 'clave', mensaje: 'Escribe tu contraseña.' });
    expect(validarClaves('abc12', 'abc12')).toEqual({ campo: 'clave', mensaje: 'La contraseña tiene que tener al menos 6 caracteres.' });
    expect(validarClaves('a'.repeat(73), 'a'.repeat(73))).toEqual({ campo: 'clave', mensaje: 'La contraseña puede tener hasta 72 caracteres.' });
    expect(validarClaves('abcdef', '')).toEqual({ campo: 'repetir', mensaje: 'Escribe la contraseña otra vez.' });
    expect(validarClaves('abcdef', 'abcdeg')).toEqual({ campo: 'repetir', mensaje: 'Las dos contraseñas no coinciden.' });
  });
});

describe('problemaDeEnlace (lo que respondió verifyOtp)', () => {
  test('vencido o ya usado: Auth responde lo mismo para los dos', () => {
    expect(problemaDeEnlace({ code: 'otp_expired', status: 403 })).toBe('vencido');
    expect(problemaDeEnlace({ status: 403, message: 'Email link is invalid or has expired' })).toBe('vencido');
    expect(problemaDeEnlace({ code: 'validation_failed', status: 400 })).toBe('vencido');
  });
  test('sin red o Auth caído: se puede reintentar (el enlace no se gastó)', () => {
    expect(problemaDeEnlace({ name: 'AuthRetryableFetchError', status: 0 })).toBe('red');
    expect(problemaDeEnlace(new TypeError('Failed to fetch'))).toBe('red');
    expect(problemaDeEnlace({ status: 503 })).toBe('red');
    expect(problemaDeEnlace({ status: 429, code: 'over_request_rate_limit' })).toBe('espera');
  });
});

describe('problemaDeClave (lo que respondió updateUser)', () => {
  test('pide el código si la cuenta tiene segundo factor (S76)', () => {
    expect(problemaDeClave({ code: 'insufficient_aal', status: 401 })).toEqual({ pedirCodigo: true });
  });
  test('los demás, dichos para la persona', () => {
    expect(problemaDeClave({ code: 'same_password' }).mensaje).toBe('Esa es la contraseña que ya tenías. Escribe otra.');
    expect(problemaDeClave({ code: 'weak_password' }).mensaje).toBe('La contraseña tiene que tener al menos 6 caracteres.');
    expect(problemaDeClave({ name: 'AuthRetryableFetchError', status: 0 }).mensaje).toBe(TEXTOS.red);
    expect(problemaDeClave({ code: 'session_not_found', status: 403 }).mensaje).toMatch(/Pídele a un admin/);
    expect(problemaDeClave({ status: 500 }).mensaje).toMatch(/Vuelve a intentar/);
  });
});

describe('TEXTOS', () => {
  test('el enlace vencido o usado dice a quién pedirle otro', () => {
    expect(TEXTOS.vencido.texto).toContain('Pídele a un admin que te lo reenvíe');
  });
});
