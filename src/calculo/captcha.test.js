// S71 · El CAPTCHA del login (Cloudflare Turnstile), sin DOM: cuándo se exige el token y qué se le dice a quien entra.
import { describe, test, expect } from 'vitest';
import { captchaActivo, faltaCaptcha, opcionesCaptcha, CAPTCHA_SIN_CARGAR } from './captcha.js';

describe('captchaActivo', () => {
  test('sin la clave del sitio (vacía o con espacios) el CAPTCHA está apagado: el login es el de siempre', () => {
    for (const sitio of [undefined, null, '', '  ']) expect(captchaActivo(sitio)).toBe(false);
  });
  test('con la clave del sitio está encendido', () => {
    expect(captchaActivo('1x00000000000000000000AA')).toBe(true);
  });
});

describe('faltaCaptcha', () => {
  test('apagado no exige nada', () => {
    expect(faltaCaptcha('apagado', '')).toBe('');
  });
  test('con el token de la verificación no falta nada', () => {
    expect(faltaCaptcha('resuelto', 'XXXX.DUMMY.TOKEN.XXXX')).toBe('');
  });
  test('si el widget no cargó, lo dice con el texto del slice', () => {
    expect(CAPTCHA_SIN_CARGAR).toBe('No se pudo cargar la verificación. Recarga la página.');
    expect(faltaCaptcha('error', '')).toBe(CAPTCHA_SIN_CARGAR);
  });
  test('mientras carga, o si venció, pide esperar o marcarla otra vez', () => {
    expect(faltaCaptcha('cargando', '')).toBe('Espera un momento: la verificación todavía está cargando.');
    expect(faltaCaptcha('listo', '')).toBe('Completa la verificación de abajo antes de seguir.');
    expect(faltaCaptcha('vencido', '')).toBe('La verificación venció. Márcala otra vez.');
  });
  test('encendido y sin token nunca deja pasar, aunque el estado sea raro', () => {
    expect(faltaCaptcha('resuelto', '')).not.toBe('');
    expect(faltaCaptcha(undefined, '')).not.toBe('');
  });
});

describe('opcionesCaptcha', () => {
  test('con token, va en options.captchaToken de signInWithPassword', () => {
    expect(opcionesCaptcha('tok')).toEqual({ options: { captchaToken: 'tok' } });
  });
  test('sin token no agrega nada: el pedido queda igual que antes de S71', () => {
    expect(opcionesCaptcha('')).toEqual({});
    expect(opcionesCaptcha(undefined)).toEqual({});
  });
});
