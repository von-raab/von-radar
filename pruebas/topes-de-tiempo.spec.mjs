// Auditoría de fiabilidad (2026-11-18): topes de tiempo y la base caída.
// - fiabilidad-1: ningún pedido a Supabase tenía tope salvo la carga inicial. Un PATCH sin respuesta dejaba la barra en
//   "Guardando…" para siempre y los cambios siguientes no salían; con Auth o la membresía sin contestar, la pantalla
//   quedaba en blanco o en "Revisando tu acceso" sin botón. Ahora cada pedido de la Data API se corta (20 s para un
//   PATCH, datos/cliente.js) y revisar el acceso espera cada paso como mucho 15 s y muestra "Reintentar".
// - fiabilidad-4: con la base en pausa o con 5xx, el arranque decía "Revisa tu conexión". Ahora dice que el Radar no
//   está respondiendo (S75), y "Revisa tu conexión" queda para cuando el aparato no tiene red.
// Las fallas se simulan con page.route; el tiempo, con page.clock. Todo sintético y con un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, ponerSesion, bloquearRedExterna } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const SIN_RESPUESTA = 'El Radar no está respondiendo';

// Lo que hace abrirRadar antes de cargar, sin esperar el Home: la sesión de equipo, sin intro, en A, sin red externa.
const prepararArranque = async (page) => {
  const errores = [];
  await ponerSesion(page);
  await page.addInitScript(() => {
    localStorage.setItem('radar_intro_modo', 'nunca');
    if (localStorage.getItem('radar_diseno_clasico') === null) localStorage.setItem('radar_diseno_clasico', '1');
  });
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  return errores;
};
// Contesta con ese estado (con Retry-After: 0, supabase-js reintenta sin esperar; un 503 de Auth no bota a nadie).
const contestar = (status, cuerpo) => (route) => route.fulfill({
  status, contentType: 'application/json', headers: { 'Retry-After': '0' }, body: JSON.stringify(cuerpo),
});
const EN_PAUSA = { message: 'Service Unavailable' };

test.describe('el arranque con la base en pausa o caída', () => {
  test('503 en Auth y en la Data API: "El Radar no está respondiendo", no "Revisa tu conexión"', async ({ page }) => {
    const errores = await prepararArranque(page);
    await page.route(/\/(auth|rest)\/v1\//, contestar(503, EN_PAUSA));
    await page.goto('/');
    await expect(page.locator('#accReintentar')).toBeVisible({ timeout: 14000 });
    await expect(page.locator('#accCargaSub')).toContainText(SIN_RESPUESTA);
    await expect(page.locator('#accCargaSub')).not.toContainText('Revisa tu conexión');
    await expect(page.locator('header')).toBeHidden();
    expect(errores).toEqual([]);
  });

  test('Auth bien y la Data API con 503: lo mismo, y "Reintentar" abre el Radar cuando la base vuelve', async ({ page }) => {
    const errores = await prepararArranque(page);
    await page.route(/\/rest\/v1\//, contestar(503, EN_PAUSA));
    await page.goto('/');
    await expect(page.locator('#accReintentar')).toBeVisible({ timeout: 14000 });
    await expect(page.locator('#accCargaSub')).toContainText(SIN_RESPUESTA);
    await page.unroute(/\/rest\/v1\//);
    await page.click('#accReintentar');
    await page.waitForSelector('#hKpis .hk');
    expect(errores).toEqual([]);
  });

  test('la base contesta con un error propio (un permiso): "No pudimos revisar tu acceso", sin culpar a la red', async ({ page }) => {
    const errores = await prepararArranque(page);
    await page.route(/\/rest\/v1\/miembros/, contestar(403, { code: '42501', message: 'permission denied for table miembros' }));
    await page.goto('/');
    await expect(page.locator('#accReintentar')).toBeVisible({ timeout: 14000 });
    await expect(page.locator('#accCargaSub')).toContainText('No pudimos revisar tu acceso');
    await expect(page.locator('#accCargaSub')).not.toContainText('conexión');
    expect(errores).toEqual([]);
  });

  test('si el aparato no tiene red: "Revisa tu conexión"', async ({ page }) => {
    const errores = await prepararArranque(page);
    await page.route(/\/rest\/v1\/miembros/, async (route) => {
      await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
      return route.abort('internetdisconnected');
    });
    await page.goto('/');
    await expect(page.locator('#accReintentar')).toBeVisible({ timeout: 14000 });
    await expect(page.locator('#accCargaSub')).toContainText('Revisa tu conexión');
    await expect(page.locator('#accCargaSub')).not.toContainText('no está respondiendo');
    expect(errores).toEqual([]);
  });
});

test.describe('el arranque con un pedido que nunca contesta', () => {
  test('Auth colgado (/auth/v1/user): a los 15 s, el error con "Reintentar" en vez de la pantalla en blanco', async ({ page }) => {
    await page.clock.install();
    const errores = await prepararArranque(page);
    await page.route(/\/auth\/v1\/user/, () => {});   // nunca contesta
    const pedido = page.waitForRequest(/\/auth\/v1\/user/);
    await page.goto('/');
    await pedido;
    await page.clock.runFor(16000);
    await expect(page.locator('#accCarga')).toBeVisible();
    await expect(page.locator('#accCargaSub')).toHaveText('La base tardó más de 15 segundos en responder.');
    await expect(page.locator('#accReintentar')).toBeVisible();
    // Auth vuelve: "Reintentar" abre el Radar
    await page.unroute(/\/auth\/v1\/user/);
    await page.click('#accReintentar');
    await page.waitForSelector('#hKpis .hk');
    expect(errores).toEqual([]);
  });

  test('la membresía colgada: a los 15 s, el error con "Reintentar" (antes, "Revisando tu acceso" sin botón)', async ({ page }) => {
    await page.clock.install();
    const errores = await prepararArranque(page);
    await page.route(/\/rest\/v1\/miembros/, () => {});
    const pedido = page.waitForRequest(/\/rest\/v1\/miembros/);
    await page.goto('/');
    await pedido;
    await expect(page.locator('#accCargaMsg')).toHaveText('Revisando tu acceso');
    await page.clock.runFor(16000);
    await expect(page.locator('#accCargaSub')).toHaveText('La base tardó más de 15 segundos en responder.');
    await expect(page.locator('#accReintentar')).toBeVisible();
    await expect(page.locator('header')).toBeHidden();
    expect(errores).toEqual([]);
  });
});

// Arma una propuesta con lo que calce, sin guardarla todavía (como pruebas/s63-scouting-guardado.spec.mjs).
const armarPropuesta = (page, cli) => enRadar(page, (cli) => {
  irA('scout');
  $('scLimpiar').click();
  $('scCli').value = cli; $('scCamp').value = '';
  $('scMin').value = '0'; $('scPres').value = '0'; $('scPz').value = '1';
  $('scComuna').value = ''; $('scNicho').value = ''; $('scRed').value = '';
  $('scSoloDesp').checked = false;
  SC_TRAMOS.clear();
  scProponer();
}, cli);

test('un guardado sin respuesta se corta a los 20 s ("Sin conexión: no se guardó…") y el siguiente sí sale', async ({ page }) => {
  await page.clock.install();
  const errores = await abrirRadar(page);
  const cli = `Cliente topes ${SUF}`;
  await armarPropuesta(page, cli);
  await page.click('#scSalvar');
  await enRadar(page, () => guardadosPendientes());
  const id = await enRadar(page, () => scActual().id);
  expect(id).toBeTruthy();

  // el primer PATCH de la propuesta nunca contesta; los siguientes pasan
  const patches = [];
  await page.route(/\/rest\/v1\/propuestas/, (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    patches.push(route.request().postData());
    if (patches.length === 1) return undefined;
    return route.fallback();
  });
  const primero = page.waitForRequest(r => /\/rest\/v1\/propuestas/.test(r.url()) && r.method() === 'PATCH');
  await page.fill('#scCamp', 'Cambio colgado');
  await enRadar(page, () => { scGuardarYa(); });
  await primero;
  await expect(page.locator('#guardado')).toHaveAttribute('data-estado', 'guardando');

  await page.clock.runFor(20500);
  await expect(page.locator('#guardado')).toHaveAttribute('data-estado', 'sin-conexion');
  await expect(page.locator('#guardado')).toContainText('Sin conexión: no se guardó');
  await enRadar(page, () => guardadosPendientes());   // ya no queda nada esperando para siempre

  // el cambio siguiente sí sale y queda en la base, sin conflicto
  await page.fill('#scCamp', 'Cambio que llega');
  await enRadar(page, () => scGuardarYa());
  await enRadar(page, () => guardadosPendientes());
  expect(patches.length).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#scConflicto')).toBeHidden();
  const [fila] = await leerBase(`propuestas?select=brief&id=eq.${id}`);
  expect(fila.brief.camp).toBe('Cambio que llega');
  await expect(page.locator('#guardado')).toHaveAttribute('data-estado', 'guardado');
  // el navegador anota en la consola el pedido cortado: es la falla simulada
  expect(errores.filter(e => !/Failed to load resource|aborted/i.test(e))).toEqual([]);
});
