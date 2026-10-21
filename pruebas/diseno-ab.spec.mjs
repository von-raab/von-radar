// Prueba A/B del diseño (src/diseno.js y src/estilos/b/): el selector A | B, que la versión elegida se
// recuerde en este navegador, que A siga siendo la de siempre (sin el atributo) y que B no rompa ninguna
// vista ni desborde la página de lado, en escritorio y en celular.
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';

const VISTAS = [
  ['#navHome', '#vHome'], ['#navBusca', '#vBusca'], ['#navCamps', '#vCamps'], ['#navScout', '#vScout'],
  ['#navAud', '#vAud'], ['#navEst', '#vEst'], ['#navRep', '#vRep'],
];
// En B, Despacho y Ajustes también están a la vista en la barra lateral (Auditoría solo para admin).
const ATAJOS = [['desp', '#vDesp'], ['cfg', '#vCfg']];

const desborde = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('A es la versión por defecto; el selector pasa a B sin recargar y B se recuerda', async ({ page }) => {
  const errores = await abrirRadar(page);
  const html = page.locator('html');
  await expect(html).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('[data-diseno-btn="a"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#bSecciones')).toBeHidden();

  await page.click('[data-diseno-btn="b"]');
  await expect(html).toHaveAttribute('data-diseno', 'b');
  await expect(page.locator('[data-diseno-btn="b"]')).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(html).toHaveAttribute('data-diseno', 'b');

  await page.click('[data-diseno-btn="a"]');
  await expect(html).not.toHaveAttribute('data-diseno', /./);
  expect(await page.evaluate(() => localStorage.getItem('radar_diseno'))).toBe('a');
  expect(errores).toEqual([]);
});

test('en B se abren todas las vistas sin errores y sin desbordar la página, en escritorio y en celular', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno', 'b'));
  const errores = await abrirRadar(page);
  for (const ancho of [1280, 390]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    for (const [boton, vista] of VISTAS) {
      await page.click(boton);
      await page.waitForSelector(`${vista}:not(.oculto)`);
      expect(await desborde(page), `${vista} a ${ancho} px`).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const [ir, vista] of ATAJOS) {
    await page.click(`#bSecciones [data-ir-b="${ir}"]`);
    await page.waitForSelector(`${vista}:not(.oculto)`);
    expect(await desborde(page), vista).toBeLessThanOrEqual(1);
  }
  expect(errores).toEqual([]);
});

test('en B la barra lateral se pliega con el botón o con Ctrl + \\, se recuerda, y "/" lleva al buscador', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('radar_diseno')) localStorage.setItem('radar_diseno', 'b'); });
  await page.setViewportSize({ width: 1280, height: 800 });
  const errores = await abrirRadar(page);
  const html = page.locator('html');
  const ancho = () => page.evaluate(() => document.querySelector('header').getBoundingClientRect().width);
  expect(await ancho()).toBeGreaterThan(200);

  await page.click('#bPlegar');
  await expect(html).toHaveAttribute('data-menu', 'plegado');
  await expect.poll(ancho).toBeLessThan(80);
  await expect(page.locator('#bPlegar')).toHaveAttribute('aria-pressed', 'true');
  // plegada, todas las secciones siguen ahí y se abren
  await page.click('#navCamps');
  await page.waitForSelector('#vCamps:not(.oculto)');

  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(html).toHaveAttribute('data-menu', 'plegado');

  await page.keyboard.press('Control+\\');
  await expect(html).not.toHaveAttribute('data-menu', /./);

  await page.keyboard.press('/');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await expect(page.locator('#q')).toBeFocused();
  expect(errores).toEqual([]);
});
