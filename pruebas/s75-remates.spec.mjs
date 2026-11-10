// S75 · Remates de la verificación del 2026-11-10 (docs/slices/S75-remates-de-la-verificacion.md).
//
//   * Home: los KPI "Campañas activas" y "Campañas finalizadas" no cuentan las archivadas en B (A no cambia).
//   * Carga: sin red en el aparato, "Revisa tu conexión"; con red y Supabase sin contestar, "El Radar no está
//     respondiendo…" (ese caso lo prueba s18-login-datos).
//   * Ayuda en el celular: "Atajos y ayuda" y "Tutorial guiado" en el menú Más de B (#bAyuda se oculta bajo 700 px).
// Todo sintético: lo que se crea lleva un nombre único por corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna, ponerSesion } from './radar.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));

// Suma a la memoria (no a la base) una campaña activa y una finalizada, archivadas, y repinta el Home. Todo en una
// sola evaluación, sin esperas: un cambio en vivo de otro test no se cuela entre el antes y el después.
const kpisAntesYDespues = page => enRadar(page, () => {
  const leer = () => ['Campañas activas', 'Campañas finalizadas'].map(l => Number([...document.querySelectorAll('#hKpis .hk')]
    .find(el => el.textContent.includes(l)).querySelector('b').textContent.replace(/\D/g, '')));
  pintarHome();
  const antes = leer();
  M.campanas.push(
    { nombre: 'S75 archivada activa', tipo: 'campana', desde: '2026-01-01', hasta: '2099-01-01',
      archivada_en: '2026-11-01T00:00:00Z' },
    { nombre: 'S75 archivada terminada', tipo: 'campana', desde: '2020-01-01', hasta: '2020-02-01',
      archivada_en: '2026-11-01T00:00:00Z' });
  pintarHome();
  const despues = leer();
  M.campanas.splice(-2);
  pintarHome();
  return { antes, despues };
});

test('75.3 · en B, los KPI de campañas del Home no cuentan las archivadas', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const { antes, despues } = await kpisAntesYDespues(page);
  expect(despues).toEqual(antes);
  expect(errores).toEqual([]);
});

test('75.3 · en A, los KPI siguen contando todas (A no cambia)', async ({ page }) => {
  const errores = await abrirRadar(page);
  const { antes, despues } = await kpisAntesYDespues(page);
  expect(despues).toEqual(antes.map(n => n + 1));
  expect(errores).toEqual([]);
});

test('75.4 · si el aparato no tiene red, la carga dice "Revisa tu conexión"', async ({ page }) => {
  const errores = [];
  await ponerSesion(page);
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  // el aparato se queda sin red justo cuando se piden los contactos
  await page.route('**/rest/v1/contactos*', async (route) => {
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
    return route.abort('internetdisconnected');
  });
  await page.goto('/');
  await expect(page.locator('#accReintentar')).toBeVisible({ timeout: 14000 });
  await expect(page.locator('#accCargaSub')).toContainText('Revisa tu conexión');
  await expect(page.locator('#accCargaSub')).not.toContainText('no está respondiendo');
  expect(errores).toEqual([]);
});

test.describe('75.5 · en el celular (390 px, táctil)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('B: "Atajos y ayuda" y el tutorial están en el menú Más', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page);
    await expect(page.locator('#bAyuda')).toBeHidden();
    await page.tap('#navMas');
    await expect(page.locator('#bAyudaM')).toBeVisible();
    await expect(page.locator('#bTutM')).toBeVisible();
    await page.tap('#bAyudaM');
    await expect(page.locator('#ayuda')).toBeVisible();
    await expect(page.locator('#menuMas')).not.toHaveClass(/\bon\b/);
    await expect(page.locator('#ayuda [data-manual]')).toBeVisible();
    await page.tap('#ayudaTutorial');
    await expect(page.locator('#ayuda')).toBeHidden();
    await expect(page.locator('#tutw.on #tutCard .eyebrow')).toHaveText(/^Paso 1 de \d$/);
    expect(errores).toEqual([]);
  });
});

test('75.5 · A: el menú Más no trae "Atajos y ayuda"', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navMas');
  await expect(page.locator('#bTutM')).toBeVisible();
  await expect(page.locator('#bAyudaM')).toBeHidden();
  expect(errores).toEqual([]);
});
