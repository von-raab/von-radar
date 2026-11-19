// S90 · Atajos a la vista y hoja de atajos (solo en B). Un registro único (src/calculo/atajos.js) arma la hoja de "?",
// los tooltips de los botones, la columna de atajos de ⌘K y el único keydown (src/ui/atajos.js).
//
//   * "?" abre la hoja con todos los atajos del registro, en tres grupos; el tooltip de "Buscar…" dice el atajo según
//     el sistema (⌘ K en un Mac, Ctrl K en lo demás).
//   * "G luego D" abre Mi día (y G luego C, Campañas); escribir "gd" en un campo no navega.
//   * ⌘K muestra el atajo de cada comando y trae "Atajos de teclado".
//   * Con "Atajos de una sola tecla" apagado: X no elige, ? y G no hacen nada y la hoja igual se abre desde el menú;
//     Ctrl/⌘ K sigue. La preferencia queda en el aparato.
//   * N con un creador abierto lleva a la nota del Historial; H sigue abriendo "Recordarme".
//   * En A nada de esto existe.
// No crea ni cambia datos: solo navega y lee.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { ATAJOS } from '../src/calculo/atajos.js';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const vista = page => enRadar(page, () => vistaActual);
const esMac = page => page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
const hoja = page => page.locator('#ayuda');

test('90.1 · "?" abre la hoja con todos los atajos del registro, en tres grupos; el tooltip de Buscar dice el atajo',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const mac = await esMac(page);
  await expect(page.locator('#bPaleta')).toHaveAttribute('title', `Buscar en todo el Radar (${mac ? '⌘' : 'Ctrl'} K)`);
  await expect(page.locator('#bPaleta')).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K');
  await expect(page.locator('#navMiDia')).toHaveAttribute('title', 'Mi día (G luego D)');
  await expect(page.locator('#navCamps')).toHaveAttribute('title', 'Campañas (G luego C)');

  await page.locator('body').press('?');
  await expect(hoja(page)).toHaveAttribute('open', '');
  await expect(hoja(page).locator('h3')).toHaveText(['En todo el Radar', 'En una lista', 'En una ficha']);
  await expect(hoja(page).locator('.ay-atajos dt')).toHaveCount(ATAJOS.length);
  const texto = (await hoja(page).textContent()).replace(/\s+/g, ' ');
  for (const a of ATAJOS) expect(texto, a.id).toContain(a.texto);
  await expect(hoja(page).locator('.ay-atajos dt').first()).toHaveText(`${mac ? '⌘' : 'Ctrl'} K`);
  await expect(hoja(page).getByRole('switch', { name: 'Atajos de una sola tecla' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(hoja(page)).not.toHaveAttribute('open', '');
  expect(errores).toEqual([]);
});

test('90.2 · "G luego D" abre Mi día y "G luego C" Campañas; "gd" escrito en un campo no navega', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.locator('body').press('g');
  await page.locator('body').press('d');
  await expect.poll(() => vista(page)).toBe('midia');
  await page.locator('body').press('g');
  await page.locator('body').press('c');
  await expect.poll(() => vista(page)).toBe('camps');

  // en el buscador de Creadores, "gd" son dos letras y nada más
  await enRadar(page, () => irA('busca'));
  await page.fill('#q', '');
  await page.locator('#q').pressSequentially('gd');
  await expect(page.locator('#q')).toHaveValue('gd');
  await page.waitForTimeout(300);
  expect(await vista(page)).toBe('busca');
  // la G sola se vence: G, una pausa larga y D no navegan
  await page.locator('#q').blur();
  await page.locator('body').press('g');
  await page.waitForTimeout(1700);
  await page.locator('body').press('d');
  await page.waitForTimeout(300);
  expect(await vista(page)).toBe('busca');
  expect(errores).toEqual([]);
});

test('90.3 · ⌘K muestra el atajo de cada comando y trae "Atajos de teclado"', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.locator('#paleta')).toHaveAttribute('open', '');
  await expect(page.locator('#palLista .pal-op[data-tipo="vista"]', { hasText: 'Mi día' }).locator('.pal-kbd')).toHaveText('G luego D');
  await expect(page.locator('#palLista .pal-op', { hasText: 'Creadores' }).first().locator('.pal-kbd')).toHaveText('/');
  await page.keyboard.type('atajos');
  const op = page.locator('#palLista .pal-op', { hasText: 'Atajos de teclado' });
  await expect(op.locator('.pal-kbd')).toHaveText('?');
  await page.keyboard.press('Enter');
  await expect(hoja(page)).toHaveAttribute('open', '');
  expect(errores).toEqual([]);
});

test('90.4 · con "Atajos de una sola tecla" apagado, X no elige y ? no abre nada; desde el menú la hoja sí; Ctrl/⌘ K sigue',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#bAyuda');
  const sw = hoja(page).getByRole('switch', { name: 'Atajos de una sola tecla' });
  await sw.uncheck();
  await expect(hoja(page).locator('.ay-off')).toHaveCount(ATAJOS.filter(a => a.unaTecla).length);
  await page.keyboard.press('Escape');

  // X en la lista de Creadores no elige
  await page.click('#navBusca');
  await page.waitForSelector('#grid .carta');
  if ((await page.locator('#bLista').getAttribute('aria-pressed')) !== 'true') await page.click('#bLista');
  await page.waitForSelector('#lbody tr');
  const casilla = page.locator('#lbody input[data-sel]').first();
  await casilla.focus();
  await page.keyboard.press('x');
  await expect(casilla).not.toBeChecked();
  await expect(casilla).not.toHaveAttribute('aria-keyshortcuts', /./);
  // Ctrl/⌘ A sí (no es de una tecla), y Esc la quita
  await page.keyboard.press('ControlOrMeta+a');
  await expect(casilla).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(casilla).not.toBeChecked();

  // ? y G luego D no hacen nada; el tooltip de Mi día ya no nombra la G
  await casilla.blur();
  await page.locator('body').press('?');
  await page.waitForTimeout(300);
  await expect(hoja(page)).not.toHaveAttribute('open', '');
  await page.locator('body').press('g');
  await page.locator('body').press('d');
  await page.waitForTimeout(300);
  expect(await vista(page)).toBe('busca');
  await expect(page.locator('#navMiDia')).toHaveAttribute('title', 'Mi día');

  // la hoja, desde el menú (y el interruptor sigue apagado: es del aparato)
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await page.click('#navMas');
  await page.click('#bAyudaM');
  await expect(hoja(page)).toHaveAttribute('open', '');
  await expect(sw).not.toBeChecked();
  await page.keyboard.press('Escape');
  // Ctrl/⌘ K sigue andando
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.locator('#paleta')).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  expect(errores).toEqual([]);
});

test('90.5 · con un creador abierto, N lleva a la nota del Historial y H abre "Recordarme"', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const pid = await enRadar(page, () => P[0].id);
  await enRadar(page, id => abrir(id), pid);
  await expect(page.locator('#ficha.on')).toBeVisible();
  await expect(page.locator('#ficha [data-accion="rec-abrir"]')).toHaveAttribute('title', 'Recordarme (H)');
  await page.locator('#ficha h2').click();
  await page.keyboard.press('n');
  const nota = page.locator('#fhist [data-hist-nota]');
  await expect(nota).toBeFocused();
  await expect(nota).toHaveValue('');   // la N no se escribe en la nota
  await nota.blur();
  await page.locator('#ficha h2').click();
  await page.keyboard.press('h');
  await expect(page.locator('#recDlg')).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  expect(errores).toEqual([]);
});

test('90.6 · en A no hay hoja ni atajos de una tecla: ? y G luego D no hacen nada', async ({ page }) => {
  const errores = await abrirRadar(page);   // A (el build de pruebas)
  await page.locator('body').press('?');
  await page.locator('body').press('g');
  await page.locator('body').press('d');
  await page.waitForTimeout(300);
  await expect(hoja(page)).not.toHaveAttribute('open', '');
  expect(await vista(page)).toBe('home');
  expect(errores).toEqual([]);
});
