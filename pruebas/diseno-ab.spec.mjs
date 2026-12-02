// Prueba A/B del diseño (src/diseno.js y src/estilos/b/): desde S60 B es la versión por defecto y desde el 2026-11-16
// la única para las personas: el interruptor "Diseño clásico" de Ajustes ya no existe y lo que se publica abre siempre
// B (s60-b-por-defecto lo prueba contra dist/). A sigue solo en el build de pruebas, donde corren los E2E de siempre.
// Que no haya interruptor, que la versión que fija un E2E se recuerde en este navegador, que A siga siendo la de
// siempre (sin el atributo) y que B no rompa ninguna vista ni desborde la página de lado, en escritorio y en celular.
import { test, expect } from '@playwright/test';
import { abrirRadar, cambiarDiseno } from './radar.mjs';

const VISTAS = [
  ['#navHome', '#vHome'], ['#navBusca', '#vBusca'], ['#navCamps', '#vCamps'], ['#navScout', '#vScout'],
  ['#navAud', '#vAud'], ['#navEst', '#vEst'], ['#navRep', '#vRep'],
];
// En B, Despacho y Ajustes también están a la vista en la barra lateral (Auditoría solo para admin).
const ATAJOS = [['desp', '#vDesp'], ['cfg', '#vCfg']];

const desborde = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('Ajustes ya no trae el interruptor "Diseño clásico"; en el build de pruebas A se fija con cambiarDiseno y se recuerda', async ({ page }) => {
  // Arranca en B como admin, el único que veía el interruptor (la visita nueva de verdad, sin nada guardado, la prueba
  // s60-b-por-defecto.spec.mjs).
  await page.addInitScript(() => { if (!localStorage.getItem('radar_diseno_clasico')) localStorage.setItem('radar_diseno_clasico', '0'); });
  const errores = await abrirRadar(page, { rol: 'admin' });
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-diseno', 'b');
  await expect(page.locator('#bSecciones')).toBeVisible();

  await page.click('#bSecciones [data-ir-b="cfg"]');
  await page.waitForSelector('#vCfg:not(.oculto)');
  await expect(page.locator('#cfgClasico, #cfgDiseno, [data-diseno-clasico]')).toHaveCount(0);
  await expect(page.locator('#vCfg')).not.toContainText('Diseño clásico');

  // solo en el build de pruebas: A sin recargar, y se recuerda
  await cambiarDiseno(page, 'a');
  await expect(html).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('#bSecciones')).toBeHidden();
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(html).not.toHaveAttribute('data-diseno', /./);
  expect(await page.evaluate(() => localStorage.getItem('radar_diseno_clasico'))).toBe('1');
  expect(errores).toEqual([]);
});

test('en B se abren todas las vistas sin errores y sin desbordar la página, en escritorio y en celular', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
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
    await page.click(`#bSecciones [data-ir-b="${ir}"]`);
    await page.waitForSelector(`${vista}:not(.oculto)`);
    expect(await desborde(page), vista).toBeLessThanOrEqual(1);
  }
  expect(errores).toEqual([]);
});

test('en B la barra lateral se pliega con el botón o con Ctrl + \\, se recuerda, y "/" lleva al buscador', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('radar_diseno_clasico')) localStorage.setItem('radar_diseno_clasico', '0'); });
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
