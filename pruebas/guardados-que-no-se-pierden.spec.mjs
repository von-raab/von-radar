// Auditoría de fiabilidad (2026-11-18), paquete "guardados que no se pierden":
// - E3 (fiabilidad-2): con la red cortada, un cambio en la propuesta no se guardaba y, al volver la red, la barra decía
//   "Guardado" sin reintentar. Ahora dice "Sin guardar…" y Scouting vuelve a guardar solo; recién entonces "Guardado".
// - E4 (fiabilidad-3): escribir en la propuesta y apretar "Salir" antes del segundo del autoguardado no la guardaba.
//   Ahora el PATCH sale antes de /auth/v1/logout.
// - E4b: cerrar la pestaña con un guardado programado o en curso no preguntaba. Ahora el navegador pide confirmar
//   (solo en B), y sin nada pendiente cierra sin preguntar.
// Todo sintético, con un sufijo de esta corrida. E4 sale de Auth: usa una cuenta propia (e2e.s76.guardados.*), no la
// sesión del globalSetup que comparten los demás tests.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';
import { crearCuentas, abrirConSesion } from './codigo.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const RED_CORTADA = /Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch/;
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));

// Arma una propuesta con lo que calce y la guarda con el botón; devuelve su id.
const guardarPropuesta = async (page, cli) => {
  await enRadar(page, (cli) => {
    irA('scout');
    $('scLimpiar').click();
    $('scCli').value = cli; $('scCamp').value = '';
    $('scMin').value = '0'; $('scPres').value = '0'; $('scPz').value = '1';
    $('scComuna').value = ''; $('scNicho').value = ''; $('scRed').value = '';
    $('scSoloDesp').checked = false;
    SC_TRAMOS.clear();
    scProponer();
  }, cli);
  await page.click('#scSalvar');
  await enRadar(page, () => guardadosPendientes());
  const id = await enRadar(page, () => scActual().id);
  expect(id).toBeTruthy();
  return id;
};
const patchesDePropuestas = (page) => {
  const vistos = [];
  page.on('response', r => {
    if (r.request().method() === 'PATCH' && /\/rest\/v1\/propuestas/.test(r.url())) vistos.push(r.status());
  });
  return vistos;
};

test('E3: al volver la red, la propuesta que no se guardó se guarda sola, y recién entonces dice "Guardado"', async ({ page, context }) => {
  const errores = await abrirRadar(page);
  const cli = `Cliente guardados ${SUF} red`;
  const id = await guardarPropuesta(page, cli);
  const patches = patchesDePropuestas(page);

  await context.setOffline(true);
  await page.fill('#scCamp', 'Cambio sin red');
  await expect(page.locator('#guardado')).toHaveText('Sin conexión: no se guardó la propuesta', { timeout: 10_000 });

  await context.setOffline(false);
  // lo que falló sigue sin guardar: no dice "Guardado" mientras no salga el guardado nuevo
  await expect(page.locator('#guardado')).toHaveText('Sin guardar: la propuesta. Vuelve a intentarlo');
  await expect(page.locator('#guardado')).toHaveAttribute('data-estado', 'guardado', { timeout: 10_000 });
  expect(patches).toEqual([200]);
  const [fila] = await leerBase(`propuestas?select=brief&id=eq.${id}`);
  expect(fila.brief.camp).toBe('Cambio sin red');
  await expect(page.locator('#scConflicto')).toBeHidden();
  expect(errores.filter(e => !RED_CORTADA.test(e))).toEqual([]);
});

test.describe('salir y cerrar sin perder el último cambio', () => {
  const cuentas = crearCuentas('guardados');
  test.afterAll(() => cuentas.eliminar());

  test('E4: escribir en la propuesta y apretar "Salir" al tiro la guarda antes de cerrar la sesión', async ({ page }) => {
    const c = await cuentas.nueva('salir');
    const errores = await abrirConSesion(page, await c.entrar());
    const cli = `Cliente guardados ${SUF} salir`;
    const id = await guardarPropuesta(page, cli);
    const orden = [];
    page.on('request', r => {
      if (r.method() === 'PATCH' && /\/rest\/v1\/propuestas/.test(r.url())) orden.push('patch');
      if (/\/auth\/v1\/logout/.test(r.url())) orden.push('logout');
    });

    await page.fill('#scCamp', 'Último cambio antes de salir');
    // el autoguardado espera 1 s: "Salir" llega antes
    expect(await enRadar(page, () => scGuardadoProgramado())).toBe(true);
    await page.click('#navMas');
    await page.click('#bSalir');
    await expect(page.locator('#accEntrar')).toBeVisible({ timeout: 15_000 });

    expect(orden).toEqual(['patch', 'logout']);
    const [fila] = await leerBase(`propuestas?select=brief&id=eq.${id}`, { rol: 'admin' });
    expect(fila.brief.camp).toBe('Último cambio antes de salir');
    expect(errores).toEqual([]);
  });
});

test.describe('E4b: el aviso al cerrar la pestaña (solo en B)', () => {
  test('con un guardado programado, cerrar la pestaña pide confirmar; quedarse lo guarda', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page);
    const cli = `Cliente guardados ${SUF} cerrar`;
    const id = await guardarPropuesta(page, cli);

    await page.click('#scCamp');               // un gesto de la persona: sin él, el navegador no muestra el aviso
    await page.keyboard.type('Antes de cerrar');
    const dialogo = page.waitForEvent('dialog');
    await page.close({ runBeforeUnload: true });
    const d = await dialogo;
    expect(d.type()).toBe('beforeunload');
    await d.dismiss();                         // "Quedarse": la pestaña sigue y el guardado sale

    await enRadar(page, () => scGuardarYa());
    await enRadar(page, () => guardadosPendientes());
    const [fila] = await leerBase(`propuestas?select=brief&id=eq.${id}`);
    expect(fila.brief.camp).toBe('Antes de cerrar');
    expect(errores).toEqual([]);
  });

  test('sin nada por guardar, cierra sin preguntar', async ({ page }) => {
    await enB(page);
    await abrirRadar(page);
    await guardarPropuesta(page, `Cliente guardados ${SUF} sin nada`);
    await page.click('#scCamp');
    expect(await enRadar(page, () => scGuardadoProgramado())).toBe(false);
    let preguntó = false;
    page.on('dialog', d => { preguntó = true; d.accept(); });
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => page.isClosed()).toBe(true);
    expect(preguntó).toBe(false);
  });
});
