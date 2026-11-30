// S107 · Teclado, lector y contraste en la app. Dos recorridos solo con teclado:
// - P7: en Creadores con "Vista lista", la fila no se abría con el teclado (el <tr data-accion="ficha"> no era
//   enfocable y el @usuario era un <b>). Ahora el @usuario de cada fila es un botón: Tab llega a él y Enter abre la ficha.
// - P9: en Campañas, las pestañas Lista | Calendario y los botones del mes se rehacían y el foco caía al body; las
//   pestañas no respondían a las flechas. Ahora el foco vuelve al botón equivalente y ← → cambian de pestaña.
// Lo demás del slice (contraste en oscuro, el botón Reintentar del guardado, los nombres de comparar, las casillas al
// tacto) lo prueban los Vitest. No se escribe nada en la base.
import { test, expect } from '@playwright/test';
import { abrirRadar, irACreadores } from './radar.mjs';

// lo que tiene el foco: la etiqueta y los data-* que lo identifican
const foco = page => page.evaluate(() => {
  const el = document.activeElement;
  return el && el !== document.body
    ? { tag: el.tagName, accion: el.getAttribute('data-accion'), modo: el.getAttribute('data-modo'),
      n: el.getAttribute('data-n'), id: el.getAttribute('data-id'), selected: el.getAttribute('aria-selected'),
      enLista: !!el.closest('#lbody'), enPestanas: !!el.closest('#cpsPestanas'), enCal: !!el.closest('#cpsCalendario') }
    : null;
});

test('P7: en "Vista lista" de Creadores, Tab llega al @usuario de cada fila y Enter abre la ficha', async ({ page }) => {
  const errores = await abrirRadar(page);
  await irACreadores(page);
  // "Vista lista" con el teclado
  await page.locator('#bLista').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bLista')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForSelector('#lbody tr');

  const filas = page.locator('#lbody tr');
  const primero = filas.nth(0).locator('button[data-accion="ficha"]');
  const segundo = filas.nth(1).locator('button[data-accion="ficha"]');
  await expect(primero).toBeVisible();
  // de una fila a la siguiente con Tab: la casilla de elegir de la fila (S83) y después el botón del @usuario
  await primero.focus();
  await page.keyboard.press('Tab');
  expect(await foco(page)).toMatchObject({ tag: 'INPUT', enLista: true });
  await page.keyboard.press('Tab');
  const siguiente = await foco(page);
  expect(siguiente).toMatchObject({ tag: 'BUTTON', accion: 'ficha', enLista: true });
  expect(siguiente?.id).toBe(await segundo.getAttribute('data-id'));

  // Enter en el @usuario abre la ficha de esa persona
  const usuario = (await segundo.textContent())?.trim() || '';
  await page.keyboard.press('Enter');
  await expect(page.locator('#ficha.on')).toBeVisible();
  await expect(page.locator('#ficha')).toContainText(usuario);
  expect(errores).toEqual([]);
});

test('P9: Campañas → Calendario → mes siguiente sin perder el foco; las flechas cambian de pestaña', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navCamps');
  await page.waitForSelector('#vCamps:not(.oculto)');
  const pestana = modo => page.locator(`#cpsPestanas [data-modo="${modo}"]`);
  await expect(pestana('lista')).toHaveAttribute('aria-selected', 'true');
  // tabindex móvil: solo la elegida entra con Tab
  await expect(pestana('lista')).toHaveAttribute('tabindex', '0');
  await expect(pestana('calendario')).toHaveAttribute('tabindex', '-1');

  // Enter en Calendario: la pestaña queda elegida y con el foco
  await pestana('calendario').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#cpsCalendario .cal-grilla')).toBeVisible();
  expect(await foco(page)).toMatchObject({ enPestanas: true, modo: 'calendario', selected: 'true' });

  // ← vuelve a Lista y → a Calendario, con el foco en la pestaña nueva
  await page.keyboard.press('ArrowLeft');
  expect(await foco(page)).toMatchObject({ enPestanas: true, modo: 'lista', selected: 'true' });
  await page.keyboard.press('ArrowRight');
  expect(await foco(page)).toMatchObject({ enPestanas: true, modo: 'calendario', selected: 'true' });

  // "Mes siguiente" dos veces: el mes cambia y el foco se queda en el botón
  const mes = page.locator('#cpsCalendario h3.cal-mes');
  const antes = await mes.textContent();
  await page.locator('#cpsCalendario [data-accion="cal-mes"][data-n="1"]').focus();
  await page.keyboard.press('Enter');
  await expect(mes).not.toHaveText(antes || '');
  expect(await foco(page)).toMatchObject({ enCal: true, accion: 'cal-mes', n: '1' });
  await page.keyboard.press('Enter');
  expect(await foco(page)).toMatchObject({ enCal: true, accion: 'cal-mes', n: '1' });

  // "Hoy" vuelve al mes de hoy y queda apagado: el foco va a "Mes siguiente", no al body
  await page.locator('#cpsCalendario [data-accion="cal-hoy"]').focus();
  await page.keyboard.press('Enter');
  await expect(mes).toHaveText(antes || '');
  expect(await foco(page)).toMatchObject({ enCal: true, accion: 'cal-mes', n: '1' });
  expect(errores).toEqual([]);
});
