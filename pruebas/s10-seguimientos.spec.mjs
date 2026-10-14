// S10 — seguimientos de la fase 1: detalles que las revisiones encontraron fuera del alcance
// de cada slice.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

// 10.1 — "∞×" en el reporte de costos
test('el reporte de costos no compara categorías cuando la razón no es finita', async ({ page }) => {
  const errores = await abrirRadar(page);
  const html = await enRadar(page, () => {
    const antes = M.eficiencia;
    // la categoría de abajo no generó nada de EMV: la razón entre las dos se va al infinito
    M.eficiencia = [
      {tramo:'Micro', invitados:10, publicaron:5, impresiones:1000, emv:500000, seguidores:50000},
      {tramo:'Nano',  invitados:10, publicaron:5, impresiones:1000, emv:0,      seguidores:50000},
    ];
    repCostos();
    const salida = $('repSalida').innerHTML;
    M.eficiencia = antes;
    return salida;
  });
  expect(html).not.toContain('∞');
  expect(html).not.toContain('El hallazgo');
  expect(errores).toEqual([]);
});
