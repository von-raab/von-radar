// "Salir" con el Radar abierto cierra la sesión también en Auth (src/sesion/salida.js).
//
// Al cerrar la sesión, supabase-js avisa SIGNED_OUT y, con el Radar abierto, ese aviso recarga la página (para cuando
// la sesión se cierra en otra pestaña). Desde supabase-js 2.119, signOut({scope: 'local'}) avisa ANTES de pedir
// `/logout`, el que revoca el refresh token en el servidor: si el aviso recargara, la recarga cortaría ese pedido y la
// sesión seguiría viva en Auth. s76-sesiones y s82-mantener-sesion ya revisan el refresh token, pero cerrando la sesión
// al abrir, con el Radar todavía cerrado; acá se sale con el Radar abierto.
//
// `/logout` se demora un poco a propósito (como con una red lenta): si algo recargara la página antes de que termine,
// el pedido moriría con ella, sin depender de la suerte. Sigue muy por debajo del tope de 3 s de salir().
//
// Cuentas sintéticas (e2e.s76.salir.*), creadas por la función y eliminadas al final aunque falle.
import { test, expect } from '@playwright/test';
import { refrescar, crearCuentas, abrirConSesion, sesionDeLaPagina } from './codigo.mjs';

const AVISO_INACTIVIDAD = 'Cerramos tu sesión por inactividad. Vuelve a entrar para seguir.';
const cuentas = crearCuentas('salir');
test.afterAll(() => cuentas.eliminar());

/** Demora `/logout` en el navegador. Devuelve los status de los que tuvieron respuesta (un pedido cortado no la tiene). */
const logoutLento = async (page, ms = 500) => {
  const respondidos = [];
  await page.route(/\/auth\/v1\/logout/, async (route) => {
    await new Promise(listo => setTimeout(listo, ms));
    await route.continue().catch(() => null);   // si la página ya se recargó, el pedido murió con ella
  });
  page.on('response', (r) => { if (/\/auth\/v1\/logout/.test(r.url())) respondidos.push(r.status()); });
  return respondidos;
};

test('con el Radar abierto, "Salir" cierra la sesión también en Auth: el refresh token de antes ya no sirve', async ({ page }) => {
  const c = await cuentas.nueva('boton');
  const sesion = await c.entrar();
  // En B, manteniendo la sesión y con el Home pintado. El refresh token no se prueba antes de salir: usarlo lo rota, y
  // reusar el viejo después daría error por reuso aunque /logout no hubiera llegado.
  const errores = await abrirConSesion(page, sesion);
  const respondidos = await logoutLento(page);

  await page.click('#navMas');
  await page.click('#bSalir');
  await expect(page.locator('#accEntrar')).toBeVisible({ timeout: 15_000 });
  expect(await sesionDeLaPagina(page)).toBeNull();
  expect(respondidos).toEqual([204]);
  expect((await refrescar(sesion.refresh_token)).status).toBeGreaterThanOrEqual(400);
  expect(errores).toEqual([]);
});

test('con el Radar abierto, el cierre por inactividad también la cierra en Auth', async ({ page }) => {
  const c = await cuentas.nueva('inactiva');
  const sesion = await c.entrar();
  const errores = await abrirConSesion(page, sesion, { mantener: false });
  const respondidos = await logoutLento(page);

  // 13 horas sin uso (ni en otra pestaña): al volver a mirar la pestaña, se cierra
  await page.evaluate(() => {
    localStorage.setItem('radar_ultima_actividad', String(Date.now() - 13 * 60 * 60 * 1000));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#accEntrar')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#accEntrarMsg')).toHaveText(AVISO_INACTIVIDAD);
  expect(await sesionDeLaPagina(page)).toBeNull();
  expect(respondidos).toEqual([204]);
  expect((await refrescar(sesion.refresh_token)).status).toBeGreaterThanOrEqual(400);
  expect(errores).toEqual([]);
});
