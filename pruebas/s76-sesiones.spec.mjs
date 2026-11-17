// S76 — Segundo factor y sesiones (docs/slices/S76-segundo-factor-y-sesiones.md), lo que corre con la exigencia del
// código para admins APAGADA (como la deja el seed local para las sesiones aal1 de los E2E):
//   2. Cierre por inactividad: al abrir con una sesión sin uso por más de 12 horas, y con el Radar abierto.
//      Desde S82 vale solo para quien entra sin "Mantener mi sesión iniciada" (`mantener: false`).
//   3. "Cerrar mis otras sesiones" en Código y sesiones (hasta el 2026-11-16 se llamaba "Mi cuenta"): la otra sesión
//      de la cuenta muere, esta sigue.
//   1. Un `equipo` activa su código en Código y sesiones (QR + clave) y desde entonces, después de la clave, se le pide.
//      Un admin se lo quita en Ajustes → Usuarios ("Quitar código").
//   4. Cada acción de admin-usuarios deja su fila admin_* y se ve en Auditoría.
// Lo de la exigencia encendida (admins con aal2, la función con 403) está en s76-segundo-factor-compartida.spec.mjs,
// que corre al final y solo porque cambia config_equipo.
//
// Cuentas sintéticas (e2e.s76.*), creadas por la función y eliminadas al final aunque falle.
import { test, expect } from '@playwright/test';
import { enRadar, abrirRadar } from './radar.mjs';
import { idDe, leerBase, escribirBase } from './sesiones.mjs';
import { codigoNuevo, funcion, refrescar, crearCuentas, abrirConSesion, entrarPorPantalla, sesionDeLaPagina } from './codigo.mjs';

const AVISO = 'Cerramos tu sesión por inactividad. Vuelve a entrar para seguir.';
const H = 3600 * 1000;
const cuentas = crearCuentas('ses');
test.afterAll(() => cuentas.eliminar());

/* ---------- 2. inactividad ---------- */

test('al abrir con una sesión sin uso por más de 12 horas, la cierra y lo dice', async ({ page }) => {
  const c = await cuentas.nueva('inact1');
  const sesion = await c.entrar();
  const errores = await abrirConSesion(page, sesion, { esperarHome: false, ultimaActividad: Date.now() - 13 * H, mantener: false });
  await expect(page.locator('#accEntrar')).toBeVisible();
  await expect(page.locator('#accEntrarMsg')).toHaveText(AVISO);
  await expect(page.locator('#accEntrarMsg')).toHaveAttribute('data-tipo', 'info');
  expect(await sesionDeLaPagina(page)).toBeNull();
  // y la sesión quedó cerrada también en Auth (signOut de este aparato)
  expect((await refrescar(sesion.refresh_token)).status).toBeGreaterThanOrEqual(400);
  // el aviso sale una sola vez
  await page.reload();
  await expect(page.locator('#accEntrar')).toBeVisible();
  await expect(page.locator('#accEntrarMsg')).toBeHidden();
  expect(errores).toEqual([]);
});

test('con una marca de hace menos de 12 horas, entra como siempre y la renueva', async ({ page }) => {
  const c = await cuentas.nueva('inact2');
  const antes = Date.now() - 11 * H;
  const errores = await abrirConSesion(page, await c.entrar(), { ultimaActividad: antes, mantener: false });
  const marca = await page.evaluate(() => Number(localStorage.getItem('radar_ultima_actividad')));
  expect(marca).toBeGreaterThan(antes + 10 * H);
  expect(errores).toEqual([]);
});

test('con el Radar abierto: sin clics ni teclas por más de las horas del equipo, cierra la sesión de este aparato', async ({ page }) => {
  const c = await cuentas.nueva('inact3');
  const errores = await abrirConSesion(page, await c.entrar(), { mantener: false });
  // un clic renueva la marca
  await page.evaluate(() => localStorage.setItem('radar_ultima_actividad', String(Date.now() - 60 * 60 * 1000)));
  await page.waitForTimeout(16_000);   // la marca se escribe cada 15 s como mucho
  await page.locator('#hKpis').click();
  expect(await page.evaluate(() => Date.now() - Number(localStorage.getItem('radar_ultima_actividad')))).toBeLessThan(60_000);
  // 13 horas sin uso (otra pestaña tampoco lo usó): al volver a mirar la pestaña, se cierra
  await page.evaluate(() => {
    localStorage.setItem('radar_ultima_actividad', String(Date.now() - 13 * 60 * 60 * 1000));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#accEntrar')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#accEntrarMsg')).toHaveText(AVISO);
  expect(errores).toEqual([]);
});

/* ---------- 3. Cerrar mis otras sesiones ---------- */

test('Código y sesiones → "Cerrar mis otras sesiones": la del otro aparato muere y esta sigue (en A también)', async ({ page }) => {
  const c = await cuentas.nueva('otras');
  const otra = await c.entrar();                       // "el otro computador"
  const r = await refrescar(otra.refresh_token);       // sigue viva (y el refresh token rota: se usa el nuevo)
  expect(r.status).toBe(200);
  const otraViva = r.sesion;
  const errores = await abrirConSesion(page, await c.entrar(), { diseno: 'a' });
  await page.click('#navMas');
  await expect(page.locator('#bCuenta b')).toHaveText('Código y sesiones');
  await page.click('#bCuenta');
  await expect(page.getByRole('dialog', { name: 'Código y sesiones' })).toBeVisible();
  await expect(page.locator('#cuQuien')).toHaveText(`Entraste como ${c.email}.`);
  await page.click('#cuOtras');
  await expect(page.locator('#cuMsg')).toHaveText('Listo: cerramos tu sesión en los otros computadores y teléfonos. En este sigues adentro.');
  await expect(page.locator('#cuMsg')).toHaveAttribute('data-tipo', 'ok');
  expect((await refrescar(otraViva.refresh_token)).status).toBeGreaterThanOrEqual(400);
  // esta sigue: al recargar entra sin pedir la clave
  await page.keyboard.press('Escape');
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  expect(errores).toEqual([]);
});

/* ---------- 1. un equipo activa su código; un admin se lo quita ---------- */

test('un equipo activa su código en Código y sesiones, se le pide al entrar y un admin se lo quita en Usuarios', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const c = await cuentas.nueva('codigo');
  const errores = await abrirConSesion(page, await c.entrar());
  await page.click('#navMas');
  await page.click('#bCuenta');
  await expect(page.locator('#cuCodEstado')).toContainText('No lo tienes activado');
  await page.click('#cuActivar');
  await expect(page.locator('#cuActivarForm')).toBeVisible();
  await expect(page.locator('#cuQr')).toHaveAttribute('src', /^data:image\/svg\+xml/);
  const secreto = (await page.locator('#cuClave').textContent()).trim();
  expect(secreto).toMatch(/^[A-Z2-7]{16,}$/);
  // un código equivocado se dice y no activa nada
  await page.fill('#cuCodigoIn', '12');
  await page.click('#cuConfirmar');
  await expect(page.locator('#cuMsg')).toHaveText('Al código le faltan números: son 6.');
  const usado = await codigoNuevo(secreto);
  await page.fill('#cuCodigoIn', `${usado.slice(0, 3)} ${usado.slice(3)}`);
  await page.click('#cuConfirmar');
  await expect(page.locator('#cuMsg')).toContainText('tu código quedó activado');
  await expect(page.locator('#cuCodEstado')).toHaveAttribute('data-activo', 'true');
  await expect(page.locator('#cuActivar')).toBeHidden();
  expect(errores).toEqual([]);

  // en otro navegador, después de la clave se pide el código
  const otro = await browser.newContext();
  const p2 = await otro.newPage();
  const errores2 = await entrarPorPantalla(p2, c.usuario);
  await expect(p2.locator('#accCodigo')).toBeVisible();
  await expect(p2.locator('#hKpis .hk')).toHaveCount(0);
  await p2.fill('#accCodigoIn', '12345');
  await p2.click('#accCodigoBtn');
  await expect(p2.locator('#accCodigoMsg')).toHaveText('Al código le faltan números: son 6.');
  await p2.fill('#accCodigoIn', await codigoNuevo(secreto, usado));
  await p2.click('#accCodigoBtn');
  await p2.waitForSelector('#hKpis .hk');
  expect(errores2).toEqual([]);
  await otro.close();

  // un admin (seed, exigencia apagada) ve "Con código" y se lo quita
  const admin = await browser.newContext();
  const pa = await admin.newPage();
  await pa.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const erroresA = await abrirRadar(pa, { rol: 'admin' });
  await enRadar(pa, () => irA('cfg'));
  const fila = pa.locator(`#usrTabla tr[data-usuario="${c.usuario}"]`);
  await expect(fila.locator('.usr-codigo')).toHaveText('Con código');
  await fila.locator('[data-usr="quitar"]').click();
  await expect(fila.locator('.usr-confirma')).toContainText(`¿Quitar el código de ${c.usuario}?`);
  await fila.locator('[data-usr="quitar-si"]').click();
  await expect(pa.locator('#avisos')).toContainText(`Código de ${c.usuario} quitado`);
  await expect(fila.locator('.usr-codigo')).toHaveCount(0);
  await expect(fila.locator('[data-usr="quitar"]')).toHaveCount(0);
  expect(erroresA).toEqual([]);
  await admin.close();

  // sin código, la próxima vez entra solo con la clave
  const tercero = await browser.newContext();
  const p3 = await tercero.newPage();
  await entrarPorPantalla(p3, c.usuario);
  await p3.waitForSelector('#hKpis .hk');
  await tercero.close();
});

/* ---------- 4. registro de acciones de admin ---------- */

test('cada acción de admin-usuarios deja su fila admin_* (sin la clave) y se ve en Auditoría', async ({ page }) => {
  const c = await cuentas.nueva('reg');
  const desde = new Date(Date.now() - 60_000).toISOString();
  expect((await funcion('admin', { accion: 'cambiar_clave', usuario: c.usuario, clave: 'otra-clave-s76' })).status).toBe(200);
  expect((await funcion('admin', { accion: 'cambiar_rol', usuario: c.usuario, rol: 'admin' })).status).toBe(200);
  expect((await funcion('admin', { accion: 'cambiar_rol', usuario: c.usuario, rol: 'equipo' })).status).toBe(200);
  expect((await funcion('admin', { accion: 'quitar_factor', usuario: c.usuario })).cuerpo).toMatchObject({ ok: true, quitados: 0 });
  const filas = await leerBase(`actividad?select=tipo,detalle&user_id=eq.${idDe('admin')}&creado=gte.${desde}&tipo=like.admin_*`, { rol: 'admin' });
  const mias = filas.filter(f => f.detalle?.usuario === c.usuario).map(f => f.tipo);
  expect(mias).toEqual(expect.arrayContaining(['admin_crear', 'admin_cambiar_clave', 'admin_cambiar_rol', 'admin_quitar_factor']));
  expect(JSON.stringify(filas)).not.toContain('otra-clave-s76');
  expect(JSON.stringify(filas)).not.toContain('clave-s76-prueba');

  // nadie inventa una desde la API
  const { status } = await escribirBase('actividad', { rol: 'equipo',
    cuerpo: { user_id: idDe('equipo'), tipo: 'admin_eliminar', detalle: { usuario: 'x' } } });
  expect(status).toBeGreaterThanOrEqual(400);

  // Auditoría (B), la persona por defecto es quien mira: el admin
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, () => irA('audit'));
  await expect(page.locator('#audAdmin')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#audAdmin')).toContainText(`Creó a ${c.usuario} (equipo)`);
  await expect(page.locator('#audAdmin')).toContainText(`Cambió la contraseña de ${c.usuario}`);
  await expect(page.locator('#audAdmin')).toContainText(`Cambió el rol de ${c.usuario} a admin`);
  await expect(page.locator('#audAdmin')).toContainText(`Quitó el código de verificación de ${c.usuario}`);
  expect(errores).toEqual([]);
});
