// S66 — Textos, ayuda y tutorial al día.
// - U13: el tutorial de Kal.AI, de 6 a 8 pasos (Home → Ctrl/⌘ K → propuesta y compartir → campaña e
//   invitados → formulario → publicaciones → reporte final → Clientes); al terminar el panel queda inert y el foco
//   vuelve a quien lo abrió.
// - U14: el botón "?" de la barra (y la tecla ? fuera de un campo) abre los atajos y el enlace al manual.
// - U16: "Importar" y "Exportar" (la migración desde la versión sin login) solo los ve un admin.
// - U3/U22: los textos que se ven en pantalla ya no dicen que el trabajo se guarda en el navegador.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const MANUAL = '/manual.html';   // S75: el manual dentro del Radar

test('66.1 · B: el tutorial recorre sus pasos de B y al cerrar devuelve el foco', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errores = await abrirRadar(page);

  await page.click('#bTut');
  await page.click('#tutw [data-tutmodo="recorrido"]');
  const paso = page.locator('#tutCard .eyebrow');
  await expect(paso).toHaveText(/^Paso 1 de \d+$/);
  const total = Number((await paso.textContent()).match(/de (\d+)/)[1]);
  expect(total).toBeGreaterThanOrEqual(6);
  expect(total).toBeLessThanOrEqual(8);

  const titulos = [];
  for (let i = 1; i <= total; i++) {
    await expect(paso).toHaveText(`Paso ${i} de ${total}`);
    titulos.push((await page.textContent('#tutCard h3')).trim());
    const ultimo = i === total;
    await expect(page.locator('#tutSig')).toHaveText(ultimo ? 'Listo' : 'Siguiente');
    if (!ultimo) await page.click('#tutSig');
  }
  // el recorrido de B habla de lo de B, en orden
  const todo = titulos.join(' | ');
  for (const tema of [/Home/i, /busca/i, /propuesta/i, /campaña/i, /formulario/i, /publicaciones/i, /reporte/i, /Clientes/i]) {
    expect(todo).toMatch(tema);
  }
  // y no es el recorrido viejo (el del diseño clásico)
  expect(todo).not.toContain('Mi truco favorito: el duelo');

  await page.click('#tutSig');
  await expect(page.locator('#tutw')).not.toHaveClass(/\bon\b/);
  await expect(page.locator('#tutw')).toHaveAttribute('inert', '');
  await expect(page.locator('#bTut')).toBeFocused();
  expect(errores).toEqual([]);
});

test('66.3 · B: el botón "?" abre los atajos y el manual; Escape cierra y el foco vuelve', async ({ page }) => {
  const errores = await abrirRadar(page);

  const ayuda = page.locator('#ayuda');
  await expect(page.locator('#bAyuda')).toBeVisible();
  await page.click('#bAyuda');
  await expect(ayuda).toBeVisible();
  const texto = (await ayuda.textContent()).replace(/\s+/g, ' ');
  for (const atajo of ['Buscar en todo el Radar', 'buscador de Creadores', 'Ocultar o mostrar el menú', 'Esta ayuda']) {
    expect(texto).toContain(atajo);
  }
  await expect(ayuda.locator('a[href="' + MANUAL + '"]')).toHaveAttribute('target', '_blank');
  await page.keyboard.press('Escape');
  await expect(ayuda).toBeHidden();
  await expect(page.locator('#bAyuda')).toBeFocused();

  // "Ver el tutorial" cierra la ayuda y abre el recorrido de B
  await page.click('#bAyuda');
  await page.click('#ayudaTutorial');
  await expect(ayuda).toBeHidden();
  await expect(page.locator('#tutw.on #tutCard .eyebrow')).toHaveText(/^Paso 1 de \d$/);
  expect(errores).toEqual([]);
});

test('66.4 · B: la tecla ? abre la ayuda fuera de un campo, y en un campo se escribe', async ({ page }) => {
  const errores = await abrirRadar(page);

  await page.locator('body').press('?');
  await expect(page.locator('#ayuda')).toBeVisible();
  await page.click('#ayudaX');
  await expect(page.locator('#ayuda')).toBeHidden();

  await enRadar(page, () => irA('busca'));
  await page.fill('#q', '');
  await page.locator('#q').press('?');
  await expect(page.locator('#q')).toHaveValue('?');
  await expect(page.locator('#ayuda')).toBeHidden();
  expect(errores).toEqual([]);
});

test(`66.6 · equipo no ve la migración; un admin sí, rotulada como migración`, async ({ browser }) => {
  for (const rol of ['equipo', 'admin']) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const errores = await abrirRadar(page, { rol });
    await page.click('#quien');
    await expect(page.locator('#menuMas')).toHaveClass(/\bon\b/);
    if (rol === 'equipo') {
      await expect(page.locator('#bImportar')).toBeHidden();
      await expect(page.locator('#bExportar')).toBeHidden();
    } else {
      await expect(page.locator('#bImportar')).toBeVisible();
      await expect(page.locator('#bExportar')).toBeVisible();
      await expect(page.locator('#menuMas')).toContainText('Migración desde la versión sin login');
    }
    await expect(page.locator('#bSalir')).toBeVisible();
    expect(errores).toEqual([]);
    await ctx.close();
  }
});

test('66.7 · B: los textos a la vista no dicen que el trabajo queda en el navegador', async ({ page }) => {
  const errores = await abrirRadar(page);
  // Kal.AI: "¿Se guarda lo que hago acá?"
  await page.click('#bTut');
  const i = await enRadar(page, () => PREG.findIndex(p => p.q === '¿Se guarda lo que hago acá?'));
  await page.click(`#tutw [data-preg="${i}"]`);
  const r = (await page.textContent('#tutCard .pregr')).replace(/\s+/g, ' ');
  expect(r).toContain('base del equipo');
  expect(r).not.toMatch(/este navegador|Cuando exista login/);
  expect(errores).toEqual([]);
});
