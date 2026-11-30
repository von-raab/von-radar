// El CAPTCHA que se pide recién al usarlo (captcha-perezoso.js). En Vitest el build no trae VITE_TURNSTILE_SITE_KEY:
// la verificación queda apagada y no pide nada, igual que el login y "Cambiar mi contraseña" sin la clave.
import { describe, test, expect, vi } from 'vitest';
import { crearVerificacion } from './captcha-perezoso.js';

describe('crearVerificacion sin la clave de Turnstile', () => {
  test('no busca el contenedor, no avisa error y no le falta nada', () => {
    const contenedor = vi.fn(), alError = vi.fn();
    const v = crearVerificacion(contenedor, alError);
    v.preparar();
    v.preparar();
    expect(v.verificacion()).toEqual({ token: '', falta: '' });
    expect(() => v.reiniciar()).not.toThrow();
    expect(contenedor).not.toHaveBeenCalled();
    expect(alError).not.toHaveBeenCalled();
  });
});
