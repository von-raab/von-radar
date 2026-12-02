// S30, cimientos de la v2: al cambiar A ↔ B (src/diseno.js despacha `radar:diseno`) main.js vuelve a
// pintar la vista visible sin recargar, sin errores de consola, con la ficha abierta reabierta para el
// mismo creador y el scroll de la página donde estaba. Desde S60 el selector A | B no está a la vista y desde el
// 2026-11-16 A existe solo en el build de pruebas, sin interruptor en Ajustes: los tests cambian de versión con
// cambiarDiseno (radar.mjs), que llama a elegirDiseno por el puente.
import { test, expect } from '@playwright/test';
import { abrirRadar, cambiarDiseno } from './radar.mjs';

const html = page => page.locator('html');

test('con Campañas abierta, pasar a B y volver a A no da errores y la vista sigue visible', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navCamps');
  await page.waitForSelector('#vCamps:not(.oculto)');

  await cambiarDiseno(page, 'b');
  await expect(html(page)).toHaveAttribute('data-diseno', 'b');
  await expect(page.locator('#vCamps')).toBeVisible();
  await expect(page.locator('#vHome')).toBeHidden();

  await cambiarDiseno(page, 'a');
  await expect(html(page)).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('#vCamps')).toBeVisible();
  await expect(page.locator('#vHome')).toBeHidden();
  await expect(page.locator('#navCamps')).toHaveAttribute('aria-current', 'page');   // 2026-11-17: navegación, no pestañas
  expect(errores).toEqual([]);
});

test('la ficha abierta se vuelve a abrir con el mismo creador y el scroll de Creadores se conserva', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await page.waitForSelector('#grid .carta');

  // el scroll de la página se queda donde estaba (irA lo sube a 0 y S30 lo devuelve)
  await page.evaluate(() => window.scrollTo({ top: 240, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const antes = await page.evaluate(() => window.scrollY);
  await cambiarDiseno(page, 'b');
  await expect(html(page)).toHaveAttribute('data-diseno', 'b');
  await expect(page.locator('#vBusca')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(antes);
  await cambiarDiseno(page, 'a');
  await expect(html(page)).not.toHaveAttribute('data-diseno', /./);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(antes);

  // la ficha abierta sigue abierta, con el mismo creador, en B y de vuelta en A
  await page.click('#grid .carta >> nth=0');
  await page.waitForSelector('#ficha.on');
  const id = await page.evaluate(() => document.querySelector('#ficha .carta').dataset.id);
  const titulo = await page.locator('#ficha h2').textContent();
  // S60: el selector A | B ya no está a la vista; se cambia con cambiarDiseno (radar.mjs)
  const elegir = d => cambiarDiseno(page, d);
  for (const d of ['b', 'a']) {
    await elegir(d);
    await expect(page.locator('#ficha')).toHaveClass(/\bon\b/);
    expect(await page.evaluate(() => document.querySelector('#ficha .carta').dataset.id)).toBe(id);
    await expect(page.locator('#ficha h2')).toHaveText(titulo);
  }
  await page.click('#fc');
  await expect(page.locator('#ficha')).not.toHaveClass(/\bon\b/);
  // cerrada, cambiar de versión no la vuelve a abrir
  await elegir('b');
  await expect(html(page)).toHaveAttribute('data-diseno', 'b');
  await expect(page.locator('#ficha')).not.toHaveClass(/\bon\b/);
  expect(errores).toEqual([]);
});
