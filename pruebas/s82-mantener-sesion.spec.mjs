// S82 — "Mantener mi sesión iniciada" (docs/slices/S82-mantener-sesion.md):
//   1. La casilla de la pantalla de acceso, marcada por defecto, con su ayuda (en A y en B).
//   2. Marcada: la sesión queda en localStorage, sobrevive a cerrar la pestaña, no se cierra por inactividad y dura
//      como máximo los días del equipo (30) desde que se entró: después, "Pasaron 30 días: vuelve a entrar.".
//   3. Sin marcar: la sesión queda en sessionStorage (otra pestaña pide entrar), el aparato recuerda la casilla y en B
//      no queda copia local de los datos (IndexedDB, S45).
//   4. Ajustes → Seguridad (admin, en B): los días, entre 1 y 90.
// El cierre por inactividad de quien entra sin mantener está en s76-sesiones.spec.mjs; que los días se guardan de
// verdad en config_equipo, en s76-segundo-factor-compartida.spec.mjs (la configuración es una sola fila).
//
// Cuentas sintéticas (e2e.s76.s82.*), creadas por la función y eliminadas al final aunque falle.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna, configSinGuardar, cambiarDiseno } from './radar.mjs';
import { refrescar, crearCuentas, abrirConSesion, entrarPorPantalla, sesionDeLaPagina, dondeQuedoLaSesion } from './codigo.mjs';

const DIA = 24 * 3600 * 1000;
const H = 3600 * 1000;
const hayCopia = page => page.evaluate(async () => (await indexedDB.databases()).some(d => d.name === 'radar-copia'));
const guardado = (page, clave) => page.evaluate((k) => localStorage.getItem(k), clave);
const cuentas = crearCuentas('s82');
test.afterAll(() => cuentas.eliminar());

/* ---------- 1. la casilla ---------- */

for (const diseno of ['a', 'b']) {
  test(`en ${diseno.toUpperCase()}, la pantalla de acceso trae la casilla marcada y su ayuda`, async ({ page }) => {
    const errores = [];
    await bloquearRedExterna(page, errores);
    page.on('pageerror', (err) => errores.push(String(err)));
    await page.addInitScript((d) => localStorage.setItem('radar_diseno_clasico', d === 'a' ? '1' : '0'), diseno);
    await page.goto('/');
    await expect(page.locator('#accEntrar')).toBeVisible();
    const casilla = page.getByRole('checkbox', { name: 'Mantener mi sesión iniciada en este aparato' });
    await expect(casilla).toBeVisible();
    await expect(casilla).toBeChecked();
    await expect(casilla).toHaveAccessibleDescription('Desmárcala en un computador compartido.');
    await expect(page.locator('#accMantenerDe')).toBeVisible();
    // se marca y desmarca con el teclado y apretando su texto
    await casilla.focus();
    await page.keyboard.press('Space');
    await expect(casilla).not.toBeChecked();
    await page.getByText('Mantener mi sesión iniciada en este aparato').click();
    await expect(casilla).toBeChecked();
    // sin entrar, nada queda anotado en el aparato
    expect(await guardado(page, 'radar_mantener_sesion')).toBeNull();
    // la pantalla cabe a 390 px sin desbordarse
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errores).toEqual([]);
  });
}

/* ---------- 2. marcada ---------- */

test('con la casilla marcada: la sesión queda en localStorage, otra pestaña entra sola y la inactividad no la cierra', async ({ page, context }) => {
  const c = await cuentas.nueva('marcada');
  const antes = Date.now();
  const errores = await entrarPorPantalla(page, c.usuario);
  await page.waitForSelector('#hKpis .hk');
  expect(await dondeQuedoLaSesion(page)).toBe('local');
  expect(await guardado(page, 'radar_mantener_sesion')).toBe('1');
  const desde = Number(await guardado(page, 'radar_sesion_desde'));
  expect(desde).toBeGreaterThanOrEqual(antes - 1000);
  expect(desde).toBeLessThanOrEqual(Date.now() + 1000);
  // manteniendo la sesión no corre el vigía de inactividad: no deja su marca
  expect(await guardado(page, 'radar_ultima_actividad')).toBeNull();
  // en B queda la copia local para abrir al instante (S45)
  await expect.poll(() => hayCopia(page)).toBe(true);

  // 13 horas "sin uso" no la cierran: al recargar sigue adentro, y la marca de cuándo se entró no se mueve
  await page.evaluate((t) => localStorage.setItem('radar_ultima_actividad', String(t)), Date.now() - 13 * H);
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  expect(Number(await guardado(page, 'radar_sesion_desde'))).toBe(desde);

  // otra pestaña (como al volver a abrir el navegador) entra sin pedir la clave
  const otra = await context.newPage();
  await otra.goto('/');
  await otra.waitForSelector('#hKpis .hk');
  await otra.close();
  expect(errores).toEqual([]);
});

test('una sesión mantenida de hace más de 30 días se cierra al abrir y lo dice una vez', async ({ page }) => {
  const c = await cuentas.nueva('vencida');
  const sesion = await c.entrar();
  const errores = await abrirConSesion(page, sesion, { esperarHome: false, desde: Date.now() - 31 * DIA });
  await expect(page.locator('#accEntrar')).toBeVisible();
  await expect(page.locator('#accEntrarMsg')).toHaveText('Pasaron 30 días: vuelve a entrar.');
  await expect(page.locator('#accEntrarMsg')).toHaveAttribute('data-tipo', 'info');
  await expect(page.locator('#hKpis .hk')).toHaveCount(0);
  expect(await sesionDeLaPagina(page)).toBeNull();
  expect(await guardado(page, 'radar_sesion_desde')).toBeNull();
  // quedó cerrada también en Auth (signOut de este aparato)
  expect((await refrescar(sesion.refresh_token)).status).toBeGreaterThanOrEqual(400);
  // la casilla sigue como estaba, y el aviso sale una sola vez
  await expect(page.locator('#accMantener')).toBeChecked();
  await page.reload();
  await expect(page.locator('#accEntrar')).toBeVisible();
  await expect(page.locator('#accEntrarMsg')).toBeHidden();
  expect(errores).toEqual([]);
});

test('con 29 días entra como siempre; y una sesión de antes de S82 (sin marca) cuenta desde que se entró con la clave', async ({ page, browser }) => {
  const c = await cuentas.nueva('vigente');
  const desde = Date.now() - 29 * DIA;
  const errores = await abrirConSesion(page, await c.entrar(), { desde });
  expect(Number(await guardado(page, 'radar_sesion_desde'))).toBe(desde);
  expect(errores).toEqual([]);

  // sin marca: la toma del token de Auth (cuándo se entró con la clave), no de "ahora"
  const otro = await browser.newContext();
  const p2 = await otro.newPage();
  const sesion = await c.entrar();
  const entro = JSON.parse(Buffer.from(sesion.access_token.split('.')[1], 'base64url').toString('utf8')).amr[0].timestamp * 1000;
  const errores2 = await abrirConSesion(p2, sesion);
  expect(Number(await guardado(p2, 'radar_sesion_desde'))).toBe(entro);
  expect(errores2).toEqual([]);
  await otro.close();
});

/* ---------- 3. sin marcar ---------- */

test('sin la casilla: la sesión vive en la pestaña, otra pestaña pide entrar, la casilla se recuerda y no queda copia local', async ({ page, context }) => {
  const c = await cuentas.nueva('sinmarcar');
  const errores = await entrarPorPantalla(page, c.usuario, { mantener: false });
  await page.waitForSelector('#hKpis .hk');
  expect(await dondeQuedoLaSesion(page)).toBe('pestana');
  expect(await guardado(page, 'radar_mantener_sesion')).toBe('0');
  expect(await guardado(page, 'radar_sesion_desde')).toBeNull();
  // sin mantener sí corre el cierre por inactividad (S76): deja su marca
  expect(Number(await guardado(page, 'radar_ultima_actividad'))).toBeGreaterThan(Date.now() - 60_000);
  // en B no queda copia de los datos en el aparato
  await page.waitForTimeout(1500);
  expect(await hayCopia(page)).toBe(false);

  // recargar la misma pestaña no pide la clave
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  expect(await dondeQuedoLaSesion(page)).toBe('pestana');
  expect(await hayCopia(page)).toBe(false);

  // otra pestaña (como al volver a abrir el navegador): hay que entrar, y la casilla aparece como se dejó
  const otra = await context.newPage();
  await otra.goto('/');
  await expect(otra.locator('#accEntrar')).toBeVisible();
  await expect(otra.locator('#accMantener')).not.toBeChecked();
  await expect(otra.locator('#accEntrarMsg')).toBeHidden();
  await otra.close();

  // "Salir" no deja nada de la sesión en ninguno de los dos almacenamientos
  await page.click('#navMas');
  await page.click('#bSalir');
  await expect(page.locator('#accEntrar')).toBeVisible();
  expect(await dondeQuedoLaSesion(page)).toBeNull();
  await expect(page.locator('#accMantener')).not.toBeChecked();
  expect(errores).toEqual([]);
});

test('quien entraba sin la casilla y ahora la marca: la sesión pasa a localStorage y deja de vivir en la pestaña', async ({ page }) => {
  const c = await cuentas.nueva('cambia');
  const errores = await entrarPorPantalla(page, c.usuario, { mantener: false });
  await page.waitForSelector('#hKpis .hk');
  await page.click('#navMas');
  await page.click('#bSalir');
  await expect(page.locator('#accEntrar')).toBeVisible();
  await page.fill('#accEmail', c.usuario);
  await page.fill('#accClave', 'clave-s76-prueba');
  await page.check('#accMantener');
  await page.click('#accEntrarBtn');
  await page.waitForSelector('#hKpis .hk');
  expect(await dondeQuedoLaSesion(page)).toBe('local');
  expect(await guardado(page, 'radar_mantener_sesion')).toBe('1');
  expect(errores).toEqual([]);
});

/* ---------- 4. Ajustes → Seguridad ---------- */

test('Ajustes → Seguridad: un admin elige los días de la sesión mantenida, entre 1 y 90', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const errores = await abrirRadar(page, { rol: 'admin' });
  await configSinGuardar(page);
  await enRadar(page, () => irA('cfg'));
  const campo = page.getByLabel('Pedir la contraseña de nuevo después de estos días');
  await expect(campo).toHaveValue('30');
  await expect(page.locator('#segDiasDe')).toContainText('Entre 1 y 90 días.');
  await expect(page.locator('#segInactDe')).toContainText('Vale para quien entra sin marcar «Mantener mi sesión iniciada».');
  await campo.fill('0');
  await page.click('#segDiasGuardar');
  await expect(page.locator('#segDiasMsg')).toHaveText('Tiene que ser entre 1 y 90 días.');
  await expect(campo).toHaveAttribute('aria-invalid', 'true');
  await campo.fill('91');
  await page.click('#segDiasGuardar');
  await expect(page.locator('#segDiasMsg')).toHaveText('Tiene que ser entre 1 y 90 días.');
  await campo.fill('45');
  await page.click('#segDiasGuardar');
  await expect(page.locator('#segDiasMsg')).toHaveText('Listo: una sesión mantenida pide la contraseña de nuevo a los 45 días.');
  await expect(page.locator('#segDiasMsg')).toHaveAttribute('data-tipo', 'ok');
  await expect(campo).not.toHaveAttribute('aria-invalid', 'true');
  expect(errores).toEqual([]);
});

// Antes había un solo test, como `equipo` en B: desde S79 irA('cfg') lo deja en el Home, así que nunca llegaba a
// Ajustes y pasaba sin probar nada. Ahora: un admin en A (que sí abre Ajustes) y un `equipo` en B.
test('en A, un admin abre Ajustes y no ve los días de la sesión (en B, sí)', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, () => irA('cfg'));
  await expect(page.locator('#vCfg')).toBeVisible();
  await expect(page.locator('#cfgSesionDias')).toBeVisible();
  // a A sin recargar: Ajustes se vuelve a pintar (radar:diseno) y la sección Seguridad, solo de B, se esconde
  await cambiarDiseno(page, 'a');
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('#vCfg')).toBeVisible();
  await expect(page.locator('#cfgSalida .cfgrid').first()).toBeVisible();
  await expect(page.locator('#cfgSeguridad')).toBeHidden();
  await expect(page.locator('#cfgSesionDias')).toBeHidden();
  expect(errores).toEqual([]);
});

test('en B, a un equipo Ajustes no se le abre y la sección Seguridad no le pinta los días', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const errores = await abrirRadar(page);   // equipo, en B
  // S79: Ajustes es de admin; irA lo deja en el Home
  await enRadar(page, () => irA('cfg'));
  await expect(page.locator('#vHome')).toBeVisible();
  await expect(page.locator('#vCfg')).toBeHidden();
  // y si la sección se pintara igual (pintarCfg la pinta al abrir Ajustes), para un equipo queda oculta y vacía
  await enRadar(page, () => pintarSeguridad());
  await expect(page.locator('#cfgSeguridad')).toHaveAttribute('hidden', '');
  await expect(page.locator('#cfgSesionDias')).toHaveCount(0);
  expect(errores).toEqual([]);
});
