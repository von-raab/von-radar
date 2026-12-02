// Auditoría 2026-11-17 (hueco-rol-equipo-y-celular-6): en el celular no hay teclado. El paso 2 del recorrido de B decía
// "Busca lo que sea con ⌘ K" (en iPhone, esMac() da ⌘) y enseñaba / y ?; la ayuda listaba los atajos sin decir que
// son del teclado. En táctil ((hover:none) and (pointer:coarse), lo que da Chromium con hasTouch + isMobile), el paso
// habla de la lupa de arriba y la ayuda suma una línea arriba de la lista (sin esconderla). En el computador, igual.
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';

const enB = page => page.addInitScript(() => {
  if (!localStorage.getItem('radar_diseno_clasico')) localStorage.setItem('radar_diseno_clasico', '0');
});
const LINEA = /Los atajos son para el teclado; en el celular usa la lupa de arriba y el menú (Mi cuenta|Más)\./;

// Abre Kal.AI en el recorrido y avanza hasta el paso del buscador (el 2).
const pasoBuscar = async (page, tocar) => {
  await (tocar ? page.tap('#bTut') : page.click('#bTut'));
  await page.locator('#tutw [data-tutmodo="recorrido"]').click();
  await expect(page.locator('#tutCard .eyebrow')).toHaveText(/^Paso 1 de \d$/);
  await page.locator('#tutSig').click();
  await expect(page.locator('#tutCard .eyebrow')).toHaveText(/^Paso 2 de \d$/);
};

test.describe('en el celular (390 px, táctil)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('el paso del buscador habla de la lupa, sin ⌘, Ctrl, / ni ?', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page);
    expect(await page.evaluate(() => matchMedia('(hover:none) and (pointer:coarse)').matches)).toBe(true);
    await pasoBuscar(page, true);
    await expect(page.locator('#tutCard h3')).toHaveText('Busca lo que sea con la lupa de arriba');
    const p = (await page.textContent('#tutCard .tutcont > p')).replace(/\s+/g, ' ');
    expect(p).not.toMatch(/⌘|Ctrl|tecla|\/|\?/);
    // el último paso tampoco ofrece la tecla ?
    await page.locator('#tutCard .tutpts .pt').last().click();
    await expect(page.locator('#tutCard #tutSig')).toHaveText('Listo');
    expect((await page.textContent('#tutCard .tutcont > p')).replace(/\s+/g, ' ')).not.toMatch(/con \?/);
    await page.keyboard.press('Escape');
    expect(errores).toEqual([]);
  });

  test('la ayuda trae, arriba de los atajos, la línea para el celular; la lista sigue', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page);
    await page.tap('#navMas');
    await page.tap('#bAyudaM');
    await expect(page.locator('#ayuda')).toHaveAttribute('open', '');
    const nota = page.locator('#ayuda [data-nota-tactil]');
    await expect(nota).toHaveCount(1);
    await expect(nota).toHaveText(LINEA);
    await expect(nota).toHaveText(/Mi cuenta/);   // el equipo: su menú se llama "Mi cuenta"
    // va justo antes de la lista, que sigue a la vista
    expect(await page.evaluate(() => document.querySelector('#ayuda [data-nota-tactil]').nextElementSibling?.matches('.ay-atajos'))).toBe(true);
    await expect(page.locator('#ayuda .ay-atajos')).toBeVisible();
    expect(errores).toEqual([]);
  });
});

test.describe('en el computador (1280 px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('el paso del buscador sigue con el atajo y la ayuda no suma la línea', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page);
    await pasoBuscar(page, false);
    await expect(page.locator('#tutCard h3')).toHaveText(/^Busca lo que sea con (Ctrl|⌘) K$/);
    expect((await page.textContent('#tutCard .tutcont > p')).replace(/\s+/g, ' ')).toContain('La tecla / te lleva al buscador de Creadores');
    await page.keyboard.press('Escape');
    await page.click('#bAyuda');
    await expect(page.locator('#ayuda')).toBeVisible();
    await expect(page.locator('#ayuda [data-nota-tactil]')).toHaveCount(0);
    expect(errores).toEqual([]);
  });
});
