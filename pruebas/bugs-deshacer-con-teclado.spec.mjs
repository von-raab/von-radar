// Bug #24 (accesibilidad) · "Deshacer" con teclado (solo en B). El aviso dura 5 s y está al final de la página: con
// Ctrl/⌘ Z (fuera de un campo de texto) se deshace lo último que se puede deshacer, sin tener que llegar al aviso.
// Y después de "Deshacer" (con el atajo o con el botón del aviso) el foco vuelve a donde se hizo la acción, o a lo
// más cercano que siga en la página, en vez de quedar en el body. Filtros con nombre único por corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const q = s => encodeURIComponent(s);
const SUF = Date.now().toString(36);
const fila = (page, nombre) => page.locator('#fGuardMenu .fgfila', { has: page.locator('.fgaplicar b', { hasText: nombre }) });
// El aviso del borrado ("Filtro borrado: …"). hasText con un texto no distingue mayúsculas y también tomaría el
// "Deshecho: filtro borrado (…)" del paso anterior, que sigue a la vista: con la expresión, solo el del borrado.
const FILTRO_BORRADO = /Filtro borrado: /;
const focoEnBody = page => page.evaluate(() => !document.activeElement || document.activeElement === document.body);
const focoDentroDe = (page, sel) => page.evaluate(s => !!document.activeElement?.closest(s), sel);

/** Abre el menú de filtros guardados y borra uno con el teclado (Enter en "Borrar" y en la confirmación). */
const borrarConTeclado = async (page, nombre) => {
  if (!(await page.locator('#fGuardMenu').isVisible())) {
    await page.locator('#fGuardBtn').focus();
    await page.keyboard.press('Enter');
  }
  await expect(fila(page, nombre)).toBeVisible({ timeout: 15000 });
  await fila(page, nombre).locator('[data-accion="fg-borrar"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('#fGuardMenu [data-accion="fg-borrar-si"]').focus();
  await page.keyboard.press('Enter');
  await expect(fila(page, nombre)).toHaveCount(0);
  await expect(page.locator('#avisos .aviso-b', { hasText: FILTRO_BORRADO })).toBeVisible();
  await expect.poll(() => leerBase(`filtros_guardados?select=id&nombre=eq.${q(nombre)}`)).toEqual([]);
};

test('bug #24 · Ctrl/⌘ Z deshace lo último y el foco no queda en el body; el botón "Deshacer" tampoco lo deja ahí',
  async ({ page }) => {
  const nombre = `Prueba bug 24 ${SUF}`;
  const r = await escribirBase('filtros_guardados', { cuerpo: { nombre, filtros: { orden: 'er' } } });
  expect(r.status).toBe(201);
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await page.click('#navBusca');
    await page.waitForSelector('#grid .carta');

    // 1. con el atajo, sin ir al aviso
    await borrarConTeclado(page, nombre);
    const deshacer = page.locator('#avisos .aviso-b', { hasText: FILTRO_BORRADO }).locator('.aviso-deshacer');
    await expect(deshacer).toHaveAttribute('aria-keyshortcuts', /Control\+Z/);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.locator('#avisos .aviso-b', { hasText: 'Deshecho' })).toBeVisible();
    await expect.poll(async () => (await leerBase(`filtros_guardados?select=filtros&nombre=eq.${q(nombre)}`)).map(f => f.filtros))
      .toEqual([{ orden: 'er' }]);
    await expect.poll(() => focoEnBody(page)).toBe(false);
    expect(await focoDentroDe(page, '#fGuard')).toBe(true);

    // 2. con el botón del aviso (se llega con Tab; acá se le pone el foco y se aprieta Enter)
    await borrarConTeclado(page, nombre);
    await page.locator('#avisos .aviso-b', { hasText: FILTRO_BORRADO }).locator('.aviso-deshacer').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#avisos .aviso-b', { hasText: 'Deshecho' }).first()).toBeVisible();
    await expect.poll(() => leerBase(`filtros_guardados?select=id&nombre=eq.${q(nombre)}`).then(l => l.length)).toBe(1);
    await expect.poll(() => focoEnBody(page)).toBe(false);
    expect(await focoDentroDe(page, '#fGuard')).toBe(true);

    // 3. en un campo de texto, Ctrl/⌘ Z es el deshacer del campo: no toca los avisos
    await borrarConTeclado(page, nombre);
    await page.locator('#q').focus();
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(500);
    await expect(page.locator('#avisos .aviso-b', { hasText: FILTRO_BORRADO })).toBeVisible();
    expect(await leerBase(`filtros_guardados?select=id&nombre=eq.${q(nombre)}`)).toEqual([]);
    expect(errores).toEqual([]);
  } finally {
    await escribirBase(`filtros_guardados?nombre=eq.${q(nombre)}`, { metodo: 'DELETE' });
  }
});
