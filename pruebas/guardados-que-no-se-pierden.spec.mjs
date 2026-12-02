// Auditoría de fiabilidad (2026-11-18), paquete "guardados que no se pierden":
// - E3 (fiabilidad-2): con la red cortada, un cambio en la propuesta no se guardaba y, al volver la red, la barra decía
//   "Guardado" sin reintentar. Ahora dice "Sin guardar…" y Scouting vuelve a guardar solo; recién entonces "Guardado".
// - E4 (fiabilidad-3): escribir en la propuesta y apretar "Salir" antes del segundo del autoguardado no la guardaba.
//   Ahora el PATCH sale antes de /auth/v1/logout.
// - E4b: cerrar la pestaña con un guardado programado o en curso no preguntaba. Ahora el navegador pide confirmar
//   (solo en B), y sin nada pendiente cierra sin preguntar.
// - E4c (mejoras, 2026-11-18): con un guardado que falló (500, sin red, tope de tiempo) ya no hay nada en curso ni
//   programado y recargar no preguntaba: el cambio se perdía sin aviso. Ahora pregunta (solo en B) hasta que se guarda
//   bien; reintentado con éxito, la barra dice "Guardado" y recarga sin preguntar.
// - E4d (mejoras, 2026-11-18): con un error de la base al guardar la propuesta abierta, la barra decía "Vuelve a
//   intentar" sin decir cómo, y "Guardar propuesta" creaba otra propuesta con lo mismo. Ahora (en B) la barra dice
//   "Haz clic aquí para reintentar" y el clic la guarda; Guardar reintenta esa y no crea otra.
// Todo sintético, con un sufijo de esta corrida. E4 sale de Auth: usa una cuenta propia (e2e.s76.guardados.*), no la
// sesión del globalSetup que comparten los demás tests.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, esperarGuardados } from './radar.mjs';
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
  await expect(page.locator('#guardado')).toHaveText('Sin conexión: no se guardó la propuesta. Vuelve a intentarlo',
    { timeout: 10_000 });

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

test.describe('E4c: el aviso con un guardado que falló (solo en B)', () => {
  test('con un 500 al guardar, recargar pide confirmar; reintentado con éxito, recarga sin preguntar', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page);
    const id = await guardarPropuesta(page, `Cliente guardados ${SUF} falla`);

    // la base contesta 500 al guardar la propuesta
    const PROPUESTAS = /\/rest\/v1\/propuestas/;
    await page.route(PROPUESTAS, route => (route.request().method() === 'PATCH'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'falla de prueba', code: 'XX000' }) })
      : route.fallback()));
    await page.click('#scCamp');               // un gesto de la persona: sin él, el navegador no muestra el aviso
    await page.keyboard.type('Cambio que falla');
    const barra = page.locator('#guardado');
    await expect(barra).toHaveText(/^No se guardó la propuesta\. Haz clic aquí para reintentar/, { timeout: 10_000 });
    // ya no hay nada en curso ni programado: lo que hace preguntar es el cambio que no se guardó
    expect(await enRadar(page, () => [scGuardadoProgramado(), scSinGuardar()])).toEqual([false, true]);

    // recargar pregunta; "Quedarse" deja la pestaña como estaba, con el cambio en la pantalla
    const dialogo = page.waitForEvent('dialog');
    const recarga = page.reload({ timeout: 3_000 }).catch(() => null);   // con "Quedarse" la recarga nunca llega
    const d = await dialogo;
    expect(d.type()).toBe('beforeunload');
    await d.dismiss();
    await recarga;
    await expect(page.locator('#scCamp')).toHaveValue('Cambio que falla');

    // el reintento: la base vuelve a aceptar y seguir escribiendo guarda la propuesta entera
    await page.unroute(PROPUESTAS);
    await page.fill('#scCamp', 'Cambio que sí se guardó');
    await enRadar(page, () => scGuardarYa());
    await enRadar(page, () => guardadosPendientes());
    await expect(barra).toHaveText('Guardado');
    expect(await enRadar(page, () => scSinGuardar())).toBe(false);

    // ya no queda nada sin guardar: recarga sin preguntar
    let preguntó = false;
    page.on('dialog', x => { preguntó = true; x.accept(); });
    await page.reload();
    await page.waitForSelector('#hKpis .hk');
    expect(preguntó).toBe(false);
    const [fila] = await leerBase(`propuestas?select=brief&id=eq.${id}`);
    expect(fila.brief.camp).toBe('Cambio que sí se guardó');
    // el navegador anota en la consola la respuesta 500: es la falla simulada
    expect(errores.filter(e => !/Failed to load resource/.test(e))).toEqual([]);
  });
});

test.describe('E4d: reintentar la propuesta que no se guardó (solo en B)', () => {
  test('con un 500, la barra dice cómo reintentar, Guardar no crea otra propuesta y el clic en la barra la guarda', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page);
    const cli = `Cliente guardados ${SUF} reintento`;
    const id = await guardarPropuesta(page, cli);
    const deEsteCliente = `propuestas?select=id,brief&brief->>cli=eq.${encodeURIComponent(cli)}`;

    // la base contesta 500 al guardar la propuesta
    const PROPUESTAS = /\/rest\/v1\/propuestas/;
    await page.route(PROPUESTAS, route => (route.request().method() === 'PATCH'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'falla de prueba', code: 'XX000' }) })
      : route.fallback()));
    await page.fill('#scCamp', 'Cambio que falla');
    const barra = page.locator('#guardado');
    await expect(barra).toHaveText(
      'No se guardó la propuesta. Haz clic aquí para reintentar; si sigue pasando, avísale a un admin (código XX000).',
      { timeout: 10_000 });

    // "Guardar propuesta" con la propuesta abierta la reintenta: vuelve a fallar, pero no crea otra con lo mismo
    await page.click('#scSalvar');
    await esperarGuardados(page);
    await expect(page.locator('#scNota')).toContainText('La propuesta no quedó guardada.');
    expect(await leerBase(deEsteCliente)).toHaveLength(1);

    // la base vuelve: el clic en la barra guarda esa misma propuesta
    await page.unroute(PROPUESTAS);
    await barra.click();
    await esperarGuardados(page);
    await expect(barra).toHaveAttribute('data-estado', 'guardado');
    expect(await enRadar(page, () => scSinGuardar())).toBe(false);
    const filas = await leerBase(deEsteCliente);
    expect(filas).toHaveLength(1);
    expect(filas[0].id).toBe(id);
    expect(filas[0].brief.camp).toBe('Cambio que falla');

    // y Guardar, con todo guardado, tampoco crea otra: dice que es la abierta y cómo empezar otra
    await page.click('#scSalvar');
    await expect(page.locator('#scNota')).toContainText('Para empezar otra, aprieta Limpiar.');
    expect(await leerBase(deEsteCliente)).toHaveLength(1);
    // el navegador anota en la consola las respuestas 500: es la falla simulada
    expect(errores.filter(e => !/Failed to load resource/.test(e))).toEqual([]);
  });
});
