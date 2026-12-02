// S76: lo que decide "Código y sesiones" (hasta el 2026-11-16, "Mi cuenta") sin DOM: qué dice del código de
// verificación y qué responde "Cerrar mis otras sesiones". Y cómo se llama.
import { describe, test, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { textoCodigo, enviarCerrarOtras, CU_OTRAS_LISTO } from './mi-cuenta.js';
import { rotuloMenu } from '../calculo/permisos.js';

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
  test('sin poder leerlo: qué hacer, sin nombrar la ventana con un nombre viejo', () => {
    expect(textoCodigo(null)).toEqual({ texto: 'No pudimos revisar tu código. Cierra esta ventana y ábrela de nuevo.', activar: false });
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

// 2026-11-16 (decisión del usuario): la entrada de S76 se llamaba igual que el botón del menú del equipo ("Mi cuenta").
// Ahora es "Código y sesiones", en el menú y en el título del diálogo (que le da el nombre accesible); el botón del menú
// del equipo sigue siendo "Mi cuenta".
describe('se llama «Código y sesiones»', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  test('la entrada del menú', () => {
    expect(html).toMatch(/<button class="mit fila" id="bCuenta"[^>]*><b>Código y sesiones<\/b><span class="val">verificación y otros aparatos<\/span><\/button>/);
  });
  test('el título del diálogo, que lo nombra (aria-labelledby)', () => {
    expect(html).toMatch(/<dialog class="miclave micuenta" id="dCuenta" aria-labelledby="cuTit">/);
    expect(html).toMatch(/<h2 id="cuTit">Código y sesiones<\/h2>/);
  });
  test('ni el diálogo ni la entrada dicen ya "Mi cuenta"; el botón del menú del equipo, sí', () => {
    const dialogo = html.slice(html.indexOf('<dialog class="miclave micuenta" id="dCuenta"'), html.indexOf('</dialog>', html.indexOf('id="dCuenta"')));
    expect(dialogo).not.toContain('Mi cuenta');
    expect(html.match(/<button class="mit fila" id="bCuenta"[^>]*>.*?<\/button>/)[0]).not.toContain('Mi cuenta');
    expect(rotuloMenu('equipo')).toBe('Mi cuenta');
  });
});
