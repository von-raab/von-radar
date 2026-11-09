// S67 · Formatos de número y handles (solo en B). En "A quién invitamos", un link corto de TikTok
// (vm.tiktok.com/…, tiktok.com/t/…) no trae el usuario: no se ofrece crear un creador con un handle inventado
// ("zmabc", "t"), se dice que ese link corto no trae el usuario. En Ajustes, un campo de porcentaje lee "0.230"
// como 0,23 (no como 230) y un valor fuera de rango se avisa en vez de descartarse en silencio. La configuración
// no se guarda en la base: el guardado se contesta acá (como configSinGuardar) y se mira qué se mandó.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page, opciones);
};
const espiarGuardados = page => {
  const guardados = [];
  page.route(/\/rest\/v1\/config_equipo/, route => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    guardados.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ version: 999 }]) });
  });
  return guardados;
};
const irAAjustes = async page => {
  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  await expect(page.locator('#vCfg')).toBeVisible();
};

test('en B, pegar un link corto de TikTok no ofrece crear un creador: dice que no trae el usuario', async ({ page }) => {
  const errores = await abrirEnB(page);
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#pegaIn', 'https://vm.tiktok.com/ZMabc/ https://www.tiktok.com/t/XYZ123/');
  await page.click('#pegaBtn');
  await expect(page.locator('#pegaRes .pegaq.no')).toHaveCount(0);
  await expect(page.locator('#pegaRes [data-alta]')).toHaveCount(0);
  const cortos = page.locator('#pegaRes .pegaq.corto');
  await expect(cortos).toHaveCount(2);
  await expect(cortos.first()).toContainText('ese link corto no trae el usuario');
  await expect(page.locator('#pegaRes')).not.toContainText('@zmabc');
  await expect(page.locator('#selC')).toHaveText('nadie todavía');
  expect(errores).toEqual([]);
});

test('en B, Ajustes lee "0.230" en un campo de porcentaje como 0,23 y avisa lo que está fuera de rango', async ({ page }) => {
  const guardados = espiarGuardados(page);
  const errores = await abrirEnB(page, { rol: 'admin' });
  await irAAjustes(page);

  // fuera de rango (900% de alcance por pieza): se avisa en el campo y no se guarda nada
  await page.fill('#cfg_imp_seg_INSTA', '900');
  await page.click('#cfgSave');
  const item = page.locator('#cfg_imp_seg_INSTA').locator('xpath=ancestor::div[contains(@class,"cfitem")]');
  await expect(item.locator('.ferr')).toContainText('Fuera de rango');
  expect(guardados).toEqual([]);

  // con punto decimal: 0,23 % → 0,0023 en la configuración
  await page.fill('#cfg_imp_seg_INSTA', '0.230');
  await page.click('#cfgSave');
  await expect.poll(() => guardados.length).toBe(1);
  expect(guardados[0].cfg.imp_seg_INSTA).toBeCloseTo(0.0023, 10);
  expect(await enRadar(page, () => CFG.imp_seg_INSTA)).toBeCloseTo(0.0023, 10);
  await expect(page.locator('#cfg_imp_seg_INSTA')).toHaveValue('0,23');
  expect(errores).toEqual([]);
});
