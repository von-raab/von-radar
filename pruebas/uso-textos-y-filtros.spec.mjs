// 2026-11-17 · Mejoras de uso aprobadas por el usuario (solo B): una sola fila de categoría en Creadores, "Compartir con
// el cliente" visible desde antes de guardar, textos viejos fuera, "Vista lista" solo en Creadores, una palabra por
// concepto en el acceso (contraseña, usuario, aparato) y nombre para los filtros sin etiqueta. Lo puro está en
// src/calculo/personas.test.js (rangoDeTramos), filtros.test.js (categoriaComoRango), listas.test.js (estadoCompartir)
// y src/textos.test.js. Fixture y seed sintéticos.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { escribirBase } from './sesiones.mjs';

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

test('Scouting (B): "Compartir con el cliente" se ve antes de guardar, desactivado y con la razón; al guardar se activa', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const cli = `Cliente uso ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await enRadar(page, (cli) => {
    irA('scout');
    $('scLimpiar').click();
    $('scCli').value = cli; $('scCamp').value = '';
    $('scMin').value = '0'; $('scPres').value = '0'; $('scPz').value = '1';
    $('scComuna').value = ''; $('scNicho').value = ''; $('scRed').value = '';
    $('scSoloDesp').checked = false;
    SC_TRAMOS.clear();
    scProponer();
  }, cli);
  const panel = page.locator('#scCliente');
  const compartir = panel.getByRole('button', { name: 'Compartir con el cliente' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('.lc-estado')).toHaveText('Sin guardar');
  await expect(compartir).toBeDisabled();
  await expect(panel.locator('#scClienteFalta')).toHaveText('Guarda la propuesta para compartirla con el cliente.');
  await expect(compartir).toHaveAttribute('aria-describedby', 'scClienteFalta');
  await expect(panel.locator('[data-lc="actualizar"]')).toBeHidden();

  await page.click('#scSalvar');
  await enRadar(page, () => guardadosPendientes());
  const id = await enRadar(page, () => scActual().id);
  try {
    expect(id).toBeTruthy();
    await expect(compartir).toBeEnabled();
    await expect(panel.locator('#scClienteFalta')).toBeHidden();
    await expect(panel.locator('.lc-estado')).toHaveText('Borrador');
    // "Actualizar" dice qué actualiza
    await expect(panel.getByRole('button', { name: 'Actualizar respuestas' })).toBeVisible();
    await compartir.click();
    await expect(compartir).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.locator('#scClienteEnlace [data-accion="enlace-crear"]')).toBeVisible();

    // Limpiar vuelve al recuadro sin guardar, con el botón desactivado
    await page.click('#scLimpiar');
    await expect(compartir).toBeDisabled();
    await expect(panel.locator('#scClienteEnlace')).toBeHidden();
    expect(errores).toEqual([]);
  } finally {
    if (id) await escribirBase(`propuestas?id=eq.${id}`, { metodo: 'DELETE' });
  }
});
