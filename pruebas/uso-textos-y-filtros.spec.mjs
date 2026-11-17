// 2026-11-17 · Mejoras de uso aprobadas por el usuario (solo B): una sola fila de categoría en Creadores, "Compartir con
// el cliente" visible desde antes de guardar, textos viejos fuera, "Vista lista" solo en Creadores, una palabra por
// concepto en el acceso (contraseña, usuario, aparato) y nombre para los filtros sin etiqueta. Lo puro está en
// src/calculo/personas.test.js (rangoDeTramos), filtros.test.js (categoriaComoRango), listas.test.js (estadoCompartir)
// y src/textos.test.js. Fixture y seed sintéticos.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const enB = page => page.addInitScript(() => {
  if (localStorage.getItem('radar_diseno_clasico') === null) localStorage.setItem('radar_diseno_clasico', '0');
});
const irACreadores = async page => {
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await page.waitForSelector('#grid .carta');
};

test('Creadores (B): una sola fila de categoría, y "Macro" da lo mismo que el tramo Macro', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await irACreadores(page);
  // las etiquetas de tramo ya no están: la categoría son los atajos del rango (Nano, Micro, Macro, Celebrity, Cualquiera)
  await expect(page.locator('#tags .tag[data-t="tramo"]')).toHaveCount(0);
  await expect(page.locator('#tags .tag[data-t="red"]').first()).toBeVisible();
  await expect(page.locator('#fSeg [data-tramo]')).toHaveText(['Nano', 'Micro', 'Macro', 'Celebrity']);
  // la nota de abajo nombra las mismas categorías
  await expect(page.locator('#vBusca .pie')).toContainText('(Nano, Micro, Macro o Celebrity)');
  await expect(page.locator('#vBusca .pie')).not.toContainText('mega');

  for (const t of ['Nano', 'Micro', 'Macro']) {
    await page.click(`#fSeg [data-tramo="${t}"]`);
    await expect(page.locator(`#fSeg [data-tramo="${t}"]`)).toHaveAttribute('aria-pressed', 'true');
    const r = await enRadar(page, x => ({ n: filtrar().length, tramo: P.filter(p => p.tramo === x).length }), t);
    expect(r.n, t).toBe(r.tramo);
  }
  await page.click('#fSeg [data-accion="segLimpiar"]');
  await expect.poll(() => enRadar(page, () => filtrar().length === P.length)).toBe(true);
  expect(errores).toEqual([]);
});

test('Creadores (B): una categoría que llega por otro lado (el inventario de Estadística) queda como rango, con su atajo', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, () => irA('est'));
  await page.waitForSelector('#vEst:not(.oculto) .invfila[data-invtramo="Micro"]');
  await page.click('.invfila[data-invtramo="Micro"]');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await expect(page.locator('#fSeg [data-tramo="Micro"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#fSegDesde')).toHaveValue('10000');
  await expect(page.locator('#fSegHasta')).toHaveValue('99999');
  expect(await enRadar(page, () => ({ tramos: F.tramo.size, todos: filtrar().every(p => p.tramo === 'Micro') })))
    .toEqual({ tramos: 0, todos: true });
  expect(errores).toEqual([]);
});
