// S30, cimientos de la v2: al cambiar A ↔ B (src/diseno.js despacha `radar:diseno`) main.js vuelve a
// pintar la vista visible sin recargar, sin errores de consola, con la ficha abierta reabierta para el
// mismo creador y el scroll de la página donde estaba.
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';

const html = page => page.locator('html');

test('con Campañas abierta, pasar a B y volver a A no da errores y la vista sigue visible', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navCamps');
  await page.waitForSelector('#vCamps:not(.oculto)');

  await page.click('[data-diseno-btn="b"]');
  await expect(html(page)).toHaveAttribute('data-diseno', 'b');
  await expect(page.locator('#vCamps')).toBeVisible();
  await expect(page.locator('#vHome')).toBeHidden();

  await page.click('[data-diseno-btn="a"]');
  await expect(html(page)).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('#vCamps')).toBeVisible();
  await expect(page.locator('#vHome')).toBeHidden();
  await expect(page.locator('#navCamps')).toHaveAttribute('aria-selected', 'true');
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
  await page.click('[data-diseno-btn="b"]');
  await expect(html(page)).toHaveAttribute('data-diseno', 'b');
  await expect(page.locator('#vBusca')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(antes);
  await page.click('[data-diseno-btn="a"]');
  await expect(html(page)).not.toHaveAttribute('data-diseno', /./);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(antes);

  // la ficha abierta sigue abierta, con el mismo creador, en B y de vuelta en A
  await page.click('#grid .carta >> nth=0');
  await page.waitForSelector('#ficha.on');
  const id = await page.evaluate(() => document.querySelector('#ficha .carta').dataset.id);
  const titulo = await page.locator('#ficha h2').textContent();
  // con la ficha abierta el velo (#ovl) tapa la barra: el clic en el selector va directo al botón
  const elegir = d => page.$eval(`[data-diseno-btn="${d}"]`, b => b.click());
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
