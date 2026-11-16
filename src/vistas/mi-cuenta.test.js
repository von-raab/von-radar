// S76: lo que decide "Mi cuenta" sin DOM: qué dice del código de verificación y qué responde "Cerrar mis otras
// sesiones".
import { describe, test, expect, vi } from 'vitest';
import { textoCodigo, enviarCerrarOtras, CU_OTRAS_LISTO } from './mi-cuenta.js';

describe('textoCodigo', () => {
  test('con un código activo: lo dice y no ofrece activarlo', () => {
    expect(textoCodigo({ factorId: 'f1', rol: 'equipo' })).toEqual({
      texto: 'Activado. Te lo pedimos cada vez que entras con tu contraseña. Si pierdes el teléfono, pídele a un admin que te lo quite.',
      activar: false,
    });
  });
  test('sin código: explica qué es y ofrece activarlo', () => {
    expect(textoCodigo({ factorId: null, rol: 'equipo' })).toEqual({
      texto: 'No lo tienes activado. Con él, además de tu contraseña, entras con un código de 6 números que da una app de tu teléfono.',
      activar: true,
    });
  });
  test('sin poder leerlo', () => {
    expect(textoCodigo(null)).toEqual({ texto: 'No pudimos revisar tu código. Cierra y vuelve a abrir Mi cuenta.', activar: false });
  });
});

describe('enviarCerrarOtras', () => {
  test('cierra las demás y conserva esta', async () => {
    const cerrar = vi.fn().mockResolvedValue({ ok: true });
    expect(await enviarCerrarOtras(cerrar)).toEqual({ mensaje: CU_OTRAS_LISTO, tipo: 'ok' });
    expect(CU_OTRAS_LISTO).toBe('Listo: cerramos tu sesión en los otros computadores y teléfonos. En este sigues adentro.');
  });
  test('si falla, el mensaje de la capa de datos o uno genérico', async () => {
    expect(await enviarCerrarOtras(async () => ({ ok: false, mensaje: 'No pudimos conectar.' })))
      .toEqual({ mensaje: 'No pudimos conectar.', tipo: 'error' });
    expect(await enviarCerrarOtras(async () => { throw new Error('x'); }))
      .toEqual({ mensaje: 'No se pudieron cerrar. Revisa tu conexión y vuelve a intentar.', tipo: 'error' });
  });
});
