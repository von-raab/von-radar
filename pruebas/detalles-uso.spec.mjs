// S6 — Detalles de UI, auditoría de uso y fechas.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

test('6.1 el Home no compara contra un EMV por seguidor de 0', async ({ page }) => {
  const errores = await abrirRadar(page);
  // Una categoría con EMV 0 deja el denominador de la comparación en 0: antes salía "∞×".
  await enRadar(page, () => {
    M.eficiencia = [
      {tramo: 'Micro', emv: 1000000, seguidores: 10000},
      {tramo: 'Macro', emv: 0, seguidores: 500000},
    ];
    pintarHome();
  });
  const dist = await page.locator('#hDist').innerHTML();
  expect(dist).not.toContain('∞');
  expect(dist).not.toContain('Infinity');
  expect(errores).toEqual([]);
});

test('6.1 con datos sanos el Home sí compara las categorías', async ({ page }) => {
  const errores = await abrirRadar(page);
  await enRadar(page, () => {
    M.eficiencia = [
      {tramo: 'Micro', emv: 1000000, seguidores: 10000},
      {tramo: 'Macro', emv: 1000000, seguidores: 500000},
    ];
    pintarHome();
  });
  expect(await page.locator('#hDist').innerHTML()).toContain('más EMV por seguidor que');
  expect(errores).toEqual([]);
});

test('6.2 la nota de Audiencia explica de dónde salen los campos a mano', async ({ page }) => {
  const errores = await abrirRadar(page);
  const nota = await enRadar(page, () => {
    A_ID = P.find(p => p.cuentas.length).id;
    aInforme();
    return $('aInf').textContent.replace(/\s+/g, ' ');
  });
  expect(nota).not.toContain('las trae se completan');
  expect(nota).toContain('se completan más abajo y quedan guardadas en la ficha');
  expect(errores).toEqual([]);
});

test('6.3 el pie de Configuración incluye la nota del sonido', async ({ page }) => {
  const errores = await abrirRadar(page);
  const pie = await enRadar(page, () => { irA('cfg'); return $('pieCfg').textContent; });
  expect(pie).toContain('El sonido');
  expect(pie).toContain('valor de referencia');
  expect(errores).toEqual([]);
});
