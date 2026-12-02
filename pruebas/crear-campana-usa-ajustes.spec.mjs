// 2026-11-18 · Crear campaña cita los valores de Ajustes que usa el cálculo, no el benchmark medido. Un admin cambia el
// EMV por impresión en Ajustes; la nota "Cómo se calcula" y el pie de Crear campaña muestran el valor nuevo con
// "(ajustado por el equipo; medido: …)" y calzan con el EMV de los KPI. La configuración no se guarda en la base: el
// guardado se contesta acá (configSinGuardar). Lo puro está en src/vistas/proyeccion-textos.test.js.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, configSinGuardar } from './radar.mjs';

test('en B, con el EMV por impresión cambiado en Ajustes, la nota y el pie de Crear campaña citan ese valor', async ({ page }) => {
  await configSinGuardar(page);
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const errores = await abrirRadar(page, { rol: 'admin' });

  // un valor entero, distinto del medido y dentro del rango de Ajustes (0,5 a 5.000)
  const medido = await enRadar(page, () => CFG_DEF.emv_imp);
  const nuevo = Math.min(4000, Math.round(medido || 0) + 17);
  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  await expect(page.locator('#vCfg')).toBeVisible();
  await page.fill('#cfg_emv_imp', String(nuevo));
  await page.click('#cfgSave');
  await expect.poll(() => enRadar(page, () => CFG.emv_imp)).toBe(nuevo);

  const pesos = n => '$' + Math.round(n).toLocaleString('es-CL');
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await expect(page.locator('#pieCamp')).toContainText(pesos(nuevo));
  await expect(page.locator('#pieCamp')).toContainText('ajustado por el equipo');
  await expect(page.locator('#pieCamp')).not.toContainText('undefined');

  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.click('#bArmar');
  const nota = page.locator('#proyNota');
  await expect(nota).toBeVisible();
  await expect(nota).toContainText(`${pesos(nuevo)} por impresión (ajustado por el equipo; medido:`);
  await expect(nota).not.toContainText('la tarifa que aplica la industria');
  expect(errores).toEqual([]);
});
