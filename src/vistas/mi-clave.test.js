// S65: lo que decide la pantalla "Cambiar mi contraseña" (sin DOM): qué mensaje muestra, qué campo marca y si limpia
// los campos, según lo que responda cambiarMiClave (datos/sesion.js, probado en sesion-servidor.test.js).
import { describe, test, expect, vi } from 'vitest';
import { enviarMiClave, MC_LISTO } from './mi-clave.js';

describe('enviarMiClave', () => {
  test('le pasa la actual y la nueva tal cual (sin recortar espacios) a cambiarMiClave', async () => {
    const cambiar = vi.fn().mockResolvedValue({ ok: true });
    await enviarMiClave({ actual: ' actual1', nueva: 'nueva1 ' }, cambiar);
    expect(cambiar).toHaveBeenCalledWith(' actual1', 'nueva1 ');
  });
  test('si cambió: mensaje de listo, sin campo marcado, y limpia los campos', async () => {
    const r = await enviarMiClave({ actual: 'a', nueva: 'b' }, async () => ({ ok: true }));
    expect(r).toEqual({ mensaje: MC_LISTO, tipo: 'ok', campo: '', limpiar: true });
    expect(MC_LISTO).toBe('Listo: tu contraseña cambió. La próxima vez entra con la nueva.');
  });
  test('si no: el mensaje de error y el campo a marcar, sin limpiar', async () => {
    const r = await enviarMiClave({ actual: 'a', nueva: 'b' },
      async () => ({ ok: false, campo: 'actual', mensaje: 'La contraseña actual no es esa.' }));
    expect(r).toEqual({ mensaje: 'La contraseña actual no es esa.', tipo: 'error', campo: 'actual', limpiar: false });
  });
  test('si cambiarMiClave lanza (sin red, por ejemplo): un mensaje claro, nunca el técnico', async () => {
    const r = await enviarMiClave({ actual: 'a', nueva: 'b' }, async () => { throw new Error('fetch failed: detalle'); });
    expect(r).toMatchObject({ tipo: 'error', limpiar: false, mensaje: 'No se pudo cambiar. Revisa tu conexión y vuelve a intentar.' });
  });
});
