// Las vistas del Radar y la barra lateral (src/app/tema-y-barra.js, src/estilos/pantallas/): que ninguna vista se rompa
// ni desborde la página de lado, en escritorio y en celular, y que la barra lateral se pliegue. Que una preferencia de
// diseño vieja entre al único diseño lo prueba s60-b-por-defecto.
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';

const VISTAS = [
  ['#navHome', '#vHome'], ['#navBusca', '#vBusca'], ['#navCamps', '#vCamps'], ['#navScout', '#vScout'],
  ['#navAud', '#vAud'], ['#navEst', '#vEst'], ['#navRep', '#vRep'],
];
// Despacho y Ajustes también están a la vista en la barra lateral (Auditoría solo para admin).
const ATAJOS = [['desp', '#vDesp'], ['cfg', '#vCfg']];

const desborde = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('se abren todas las vistas sin errores y sin desbordar la página, en escritorio y en celular', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: todas las vistas las tiene solo un admin
  for (const ancho of [1280, 390]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    for (const [boton, vista] of VISTAS) {
      // S72: en el celular Audiencia, Estadística y Reportes están detrás de "Más", en la barra de abajo
      if (!(await page.locator(boton).isVisible())) await page.click('#navMas');
      await page.click(boton);
      await page.waitForSelector(`${vista}:not(.oculto)`);
      expect(await desborde(page), `${vista} a ${ancho} px`).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const [ir, vista] of ATAJOS) {
    await page.click(`#atajosBarra [data-ir-atajo="${ir}"]`);
    await page.waitForSelector(`${vista}:not(.oculto)`);
    expect(await desborde(page), vista).toBeLessThanOrEqual(1);
  }
  expect(errores).toEqual([]);
});

test('la barra lateral se pliega con el botón o con Ctrl + \\, se recuerda, y "/" lleva al buscador', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errores = await abrirRadar(page);
  const html = page.locator('html');
  const ancho = () => page.evaluate(() => document.querySelector('header').getBoundingClientRect().width);
  expect(await ancho()).toBeGreaterThan(200);

  await page.click('#plegarBarra');
  await expect(html).toHaveAttribute('data-menu', 'plegado');
  await expect.poll(ancho).toBeLessThan(80);
  await expect(page.locator('#plegarBarra')).toHaveAttribute('aria-pressed', 'true');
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
