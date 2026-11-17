// "Deshacer" siempre a la vista (2026-11-17, solo en B). Todo lo que avisa con "Deshacer" entra al historial de la
// sesión: el botón #bDeshacer de la barra y Ctrl/⌘ Z (fuera de un campo de texto) deshacen lo último aunque su aviso
// ya se haya ido. El botón está apagado sin nada que deshacer y su nombre dice qué va a deshacer y el atajo. Si no se
// puede deshacer, el aviso lo dice con el motivo y esa entrada sale del historial. Filtros con nombre único por corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const q = s => encodeURIComponent(s);
const SUF = Date.now().toString(36);
const fila = (page, nombre) => page.locator('#fGuardMenu .fgfila', { has: page.locator('.fgaplicar b', { hasText: nombre }) });
const filtrosDe = nombre => leerBase(`filtros_guardados?select=filtros&nombre=eq.${q(nombre)}`).then(l => l.map(f => f.filtros));
const aviso = (page, texto) => page.locator('#avisos .aviso-b', { hasText: texto });

/** Borra un filtro guardado desde su menú y espera a que la base lo confirme y a que su aviso se vaya. */
const borrarFiltro = async (page, nombre) => {
  if (!(await page.locator('#fGuardMenu').isVisible())) await page.click('#fGuardBtn');
  await expect(fila(page, nombre)).toBeVisible({ timeout: 15000 });
  await fila(page, nombre).locator('[data-accion="fg-borrar"]').click();
  await page.click('#fGuardMenu [data-accion="fg-borrar-si"]');
  await expect(fila(page, nombre)).toHaveCount(0);
  await expect.poll(() => filtrosDe(nombre)).toEqual([]);
  await expect(aviso(page, 'Filtro borrado')).toHaveCount(0, { timeout: 8000 });
};

test('Deshacer · el botón de la barra y Ctrl/⌘ Z deshacen lo último aunque el aviso ya se haya ido', async ({ page }) => {
  const nombre = `Prueba deshacer ${SUF}`;
  const r = await escribirBase('filtros_guardados', { cuerpo: { nombre, filtros: { orden: 'er' } } });
  expect(r.status).toBe(201);
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(1500));
    const boton = page.locator('#bDeshacer');

    // sin nada que deshacer: a la vista, apagado y lo dice
    await expect(boton).toBeVisible();
    await expect(boton).toHaveAttribute('aria-disabled', 'true');
    await expect(boton).toHaveAttribute('aria-label', 'Deshacer: nada por ahora');
    await expect(boton).toHaveAttribute('aria-keyshortcuts', /Control\+Z/);
    await page.click('#navBusca');
    await page.waitForSelector('#grid .carta');

    // 1. con el botón de la barra
    await borrarFiltro(page, nombre);
    await expect(boton).toHaveAttribute('aria-disabled', 'false');
    const atajo = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘Z' : 'Ctrl+Z');
    await expect(boton).toHaveAttribute('aria-label', `Deshacer: filtro borrado (${nombre}) · ${atajo}`);
    await expect(boton).toHaveAttribute('title', /^Deshacer: filtro borrado/);
    await boton.click();
    await expect(aviso(page, `Deshecho: filtro borrado (${nombre})`)).toBeVisible();
    await expect.poll(() => filtrosDe(nombre)).toEqual([{ orden: 'er' }]);
    await expect(boton).toHaveAttribute('aria-disabled', 'true');
    await expect(boton).toBeFocused();

    // 2. con Ctrl/⌘ Z: en un campo de texto es el deshacer del navegador y no toca el historial; fuera, sí
    await borrarFiltro(page, nombre);
    await page.locator('#q').focus();
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(500);
    expect(await filtrosDe(nombre)).toEqual([]);
    expect(await enRadar(page, () => entradasDeshacer().length)).toBe(1);
    await page.locator('#q').blur();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(aviso(page, `Deshecho: filtro borrado (${nombre})`)).toBeVisible();
    await expect.poll(() => filtrosDe(nombre)).toEqual([{ orden: 'er' }]);
    expect(await enRadar(page, () => entradasDeshacer().length)).toBe(0);
    expect(errores).toEqual([]);
  } finally {
    await escribirBase(`filtros_guardados?nombre=eq.${q(nombre)}`, { metodo: 'DELETE' });
  }
});

test('Deshacer · si no se puede, el aviso dice "No se pudo deshacer" con el motivo y la entrada sale del historial',
  async ({ page }) => {
  const nombre = `Prueba no deshacer ${SUF}`;
  const r = await escribirBase('filtros_guardados', { cuerpo: { nombre, filtros: { orden: 'seg' } } });
  expect(r.status).toBe(201);
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(1500));
    await page.click('#navBusca');
    await page.waitForSelector('#grid .carta');
    await borrarFiltro(page, nombre);
    // la base no acepta volver a guardarlo
    await page.route('**/rest/v1/filtros_guardados*', route => route.request().method() === 'POST'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'falla de prueba', code: 'XX000' }) })
      : route.continue());
    await page.click('#bDeshacer');
    const no = aviso(page, `No se pudo deshacer: filtro borrado (${nombre}).`);
    await expect(no).toBeVisible();
    // el aviso está en la caja role="status": el lector de pantalla lo lee
    await expect(page.locator('#avisos')).toHaveAttribute('aria-live', 'polite');
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-disabled', 'true');
    expect(await enRadar(page, () => entradasDeshacer().length)).toBe(0);
    expect(await filtrosDe(nombre)).toEqual([]);
    expect(errores.filter(e => !/500|falla de prueba/.test(String(e)))).toEqual([]);
  } finally {
    await escribirBase(`filtros_guardados?nombre=eq.${q(nombre)}`, { metodo: 'DELETE' });
  }
});
