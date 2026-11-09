// S60: B es la versión por defecto (decisión P1 del PRD v4). Una visita nueva, sin nada guardado en el
// navegador, abre B. El selector A | B ya no está en la barra ni en el menú Más: queda el interruptor
// "Diseño clásico (la versión anterior)" en Ajustes, solo para admin, visible también en A para poder volver.
// Ojo: abrirRadar fija radar_diseno = 'a' si el test no lo fijó (así los E2E viejos siguen en A); el primer
// test abre a su manera, con ponerSesion + page.goto, justamente para no pasar por eso.
import { test, expect } from '@playwright/test';
import { abrirRadar, ponerSesion, bloquearRedExterna, verificarPuente } from './radar.mjs';

const html = page => page.locator('html');
const enB = page => page.addInitScript(() => {
  if (localStorage.getItem('radar_diseno') === null) localStorage.setItem('radar_diseno', 'b');
});

test('una visita nueva, sin radar_diseno guardado, abre B y no muestra el selector A | B', async ({ page }) => {
  const errores = [];
  await ponerSesion(page, 'equipo');
  await page.addInitScript(() => {
    if (localStorage.getItem('radar_intro_modo') === null) localStorage.setItem('radar_intro_modo', 'nunca');
  });
  await bloquearRedExterna(page, errores);
  page.on('console', msg => { if (msg.type() === 'error') errores.push(msg.text()); });
  page.on('pageerror', err => errores.push(String(err)));
  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');
  await verificarPuente(page);

  expect(await page.evaluate(() => localStorage.getItem('radar_diseno'))).toBeNull();
  expect(await page.evaluate(() => document.documentElement.dataset.diseno)).toBe('b');
  // ni en la barra ni en el menú Más
  await expect(page.locator('.abtest, [data-diseno-btn], #abMenu')).toHaveCount(0);
  await expect(page.locator('[aria-label*="prueba A/B"], [title*="en prueba"]')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('abrirRadar sin radar_diseno sigue abriendo A, como los E2E de siempre', async ({ page }) => {
  const errores = await abrirRadar(page);
  await expect(html(page)).not.toHaveAttribute('data-diseno', /./);
  expect(await page.evaluate(() => localStorage.getItem('radar_diseno'))).toBe('a');
  expect(errores).toEqual([]);
});

test('equipo no ve el interruptor "Diseño clásico" en Ajustes', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  await page.waitForSelector('#vCfg:not(.oculto)');
  await expect(page.locator('#cfgClasico')).toBeHidden();
  await expect(page.locator('#cfgDiseno')).toBeHidden();
  expect(errores).toEqual([]);
});

test('admin ve el interruptor: pasa a A, A se recuerda al recargar, y desde A vuelve a B', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  await page.waitForSelector('#vCfg:not(.oculto)');
  const interruptor = page.locator('#cfgClasico');
  await expect(interruptor).toBeVisible();
  await expect(interruptor).toHaveAttribute('role', 'switch');
  await expect(interruptor).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#cfgDiseno')).toContainText('Diseño clásico (la versión anterior)');

  await interruptor.click();
  await expect(html(page)).not.toHaveAttribute('data-diseno', /./);
  await expect(interruptor).toHaveAttribute('aria-checked', 'true');
  // sigue en Ajustes: la vista visible se vuelve a pintar, no se va al Home
  await expect(page.locator('#vCfg')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('radar_diseno'))).toBe('a');

  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(html(page)).not.toHaveAttribute('data-diseno', /./);

  // en A, Ajustes está en el menú Más, y el interruptor sigue ahí para volver
  await page.click('#navMas');
  await page.locator('#menuMas [data-ir="cfg"]').click();
  await page.waitForSelector('#vCfg:not(.oculto)');
  await expect(interruptor).toBeVisible();
  await expect(interruptor).toHaveAttribute('aria-checked', 'true');
  await interruptor.click();
  await expect(html(page)).toHaveAttribute('data-diseno', 'b');
  await expect(interruptor).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => localStorage.getItem('radar_diseno'))).toBe('b');
  expect(errores).toEqual([]);
});
