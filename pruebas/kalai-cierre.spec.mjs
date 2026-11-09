// Kal.AI cerrado no puede tapar nada. El panel (#tutw) se desvanece con opacity, y la tarjeta (#tutCard)
// pedía clics con pointer-events:auto aunque su padre ya no: al cerrarla quedaba invisible en el centro de la
// pantalla, comiéndose los clics de lo que hay detrás. Acá se abre, se cierra y se hace clic de verdad (sin
// force) justo donde estaba la tarjeta. También: Escape cierra y el foco vuelve al botón que lo abrió. En A y en B.
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';

const enB = page => page.addInitScript(() => { if (!localStorage.getItem('radar_diseno_clasico')) localStorage.setItem('radar_diseno_clasico', '0'); });

// Marca el elemento de la página que queda debajo del centro de la tarjeta (sin contar Kal.AI) y le cuenta los
// clics. Devuelve el punto, relativo a ese elemento, donde hay que hacer clic.
const marcarLoDeAbajo = page => page.evaluate(() => {
  const r = document.getElementById('tutCard').getBoundingClientRect();
  const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
  const tutw = document.getElementById('tutw');
  const abajo = document.elementsFromPoint(x, y).find(e => !tutw.contains(e) && e !== document.documentElement);
  abajo.setAttribute('data-prueba-debajo', '');
  window.__clicsDebajo = 0;
  abajo.addEventListener('click', () => { window.__clicsDebajo++; });
  const a = abajo.getBoundingClientRect();
  return { x: x - a.left, y: y - a.top };
});

for (const diseno of ['a', 'b']) {
  test(`${diseno.toUpperCase()}: con Kal.AI cerrado, lo que estaba debajo de la tarjeta recibe el clic`, async ({ page }) => {
    if (diseno === 'b') await enB(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const errores = await abrirRadar(page);

    await page.click('#bTut');
    await expect(page.locator('#tutw.on #tutX')).toBeVisible();
    const punto = await marcarLoDeAbajo(page);
    await page.click('#tutX');
    await expect(page.locator('#tutw')).not.toHaveClass(/\bon\b/);

    // Sin force: si la tarjeta invisible sigue encima, Playwright avisa que "intercepts pointer events".
    await page.click('[data-prueba-debajo]', { position: punto, timeout: 5000 });
    expect(await page.evaluate(() => window.__clicsDebajo)).toBe(1);
    expect(errores).toEqual([]);
  });

  test(`${diseno.toUpperCase()}: Escape cierra Kal.AI y el foco vuelve al botón que lo abrió`, async ({ page }) => {
    if (diseno === 'b') await enB(page);
    const errores = await abrirRadar(page);

    await page.focus('#bTut');
    await page.keyboard.press('Enter');
    await expect(page.locator('#tutw.on #tutX')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tutw')).not.toHaveClass(/\bon\b/);
    await expect(page.locator('#bTut')).toBeFocused();
    // lo que quedó adentro del panel cerrado no se alcanza con el teclado
    await expect(page.locator('#tutw')).toHaveAttribute('inert', '');
    expect(errores).toEqual([]);
  });
}
