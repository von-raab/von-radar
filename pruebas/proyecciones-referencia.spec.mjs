// 2026-11-18 · Hallazgo datos-y-calculos-4: la proyección usaba un solo alcance por pieza, medido con piezas Nano y
// Micro, para todos los tamaños, y la pantalla no lo decía. En B, Ajustes y fórmulas trae "Alcance por pieza según
// tamaño" (solo el admin escribe; el equipo lo ve) y Crear campaña dice de dónde sale la referencia. La configuración
// no se guarda en la base: el guardado se contesta acá (configSinGuardar). Lo puro está en src/calculo/referencia.test.js
// y src/vistas/proyeccion-textos.test.js.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, configSinGuardar } from './radar.mjs';

test('en B, un admin ajusta el alcance de Macro en Ajustes y Crear campaña lo dice', async ({ page }) => {
  await configSinGuardar(page);
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const errores = await abrirRadar(page, { rol: 'admin' });

  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  await expect(page.locator('#vCfg')).toBeVisible();
  const campo = page.locator('#ref_Macro_INSTA');
  await expect(campo).toBeEditable();
  await expect(page.locator('#cfgSalida .cfgref [data-ref-alcance]')).toContainText('Referencia de alcance:');

  // un valor fuera de rango se avisa en su campo y no se guarda nada
  await campo.fill('900');
  await page.click('#cfgSave');
  await expect(page.locator('#cfgSalida .cfgref .cfgaviso')).toContainText('Fuera de rango');
  expect(await enRadar(page, () => CFG.ref_tramo?.Macro)).toBeUndefined();

  await campo.fill('7');
  await page.click('#cfgSave');
  await expect.poll(() => enRadar(page, () => CFG.ref_tramo?.Macro?.imp_seg_INSTA)).toBeCloseTo(0.07, 9);
  await expect(page.locator('#ref_Macro_INSTA')).toHaveValue('7');

  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  const pie = page.locator('#pieCamp [data-ref-alcance]');
  await expect(pie).toContainText(/en Macro, ajustada por un admin: Instagram 7%/i);
  await expect(pie).not.toContainText('undefined');

  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.click('#bArmar');
  await expect(page.locator('#proyNota [data-ref-alcance]')).toContainText('Referencia de alcance:');
  expect(errores).toEqual([]);
});

// En B, Ajustes es solo del admin (S79, calculo/permisos.js): el equipo no edita la referencia, pero lee de dónde sale
// en Crear campaña.
test('en B, el equipo lee de dónde sale la referencia de alcance en Crear campaña', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const errores = await abrirRadar(page, { rol: 'equipo' });
  await expect(page.locator('#bSecciones [data-ir-b="cfg"]')).toBeHidden();
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  const pie = page.locator('#pieCamp [data-ref-alcance]');
  await expect(pie).toContainText('Referencia de alcance:');
  await expect(pie).not.toContainText('undefined');
  expect(errores).toEqual([]);
});
