// S34, Creadores v2 (solo en B): el rango de seguidores con sus atajos, sin las tres etiquetas de flag,
// "+ Agregar creador" como botón principal, armar una campaña marcando plantillas, y las medidas nuevas de
// la plantilla (Eng/100, Eng/1000, likes y comentarios collab). En A nada cambia. Fixture sintético.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, cambiarDiseno } from './radar.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const irACreadores = async page => {
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await page.waitForSelector('#grid .carta');
};
// cuántos creadores deja la búsqueda y si todos caen en el rango de seguidores [desde, hasta]
const enRango = (page, desde, hasta) => enRadar(page, (d, h) => {
  const r = filtrar();
  return { n: r.length, total: P.length, todos: r.every(p => p.seg >= d && p.seg <= h) };
}, desde, hasta);

test('34.1 · en B, el rango 10.000–100.000 deja solo cuentas en ese rango y los atajos ponen los cortes', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await irACreadores(page);
  await expect(page.locator('#fSeg')).toBeVisible();

  await page.fill('#fSegDesde', '10000');
  await page.fill('#fSegHasta', '100000');
  await page.press('#fSegHasta', 'Enter');
  await expect.poll(() => enRadar(page, () => [F.segDesde, F.segHasta])).toEqual([10000, 100000]);
  const r = await enRango(page, 10000, 100000);
  expect(r.n).toBeGreaterThan(0);
  expect(r.n).toBeLessThan(r.total);
  expect(r.todos).toBe(true);
  // lo pintado también: cada plantilla de la grilla está en el rango
  expect(await enRadar(page, () => [...document.querySelectorAll('#grid .item[data-id]')]
    .every(it => { const p = PID.get(it.dataset.id); return p.seg >= 10000 && p.seg <= 100000; }))).toBe(true);
  await expect(page.locator('#rc')).toContainText('creadores');

  // el atajo Micro escribe los cortes de tramoDe (10 mil a 99.999) y queda apretado
  await page.click('#fSeg [data-tramo="Micro"]');
  await expect(page.locator('#fSegDesde')).toHaveValue('10000');
  await expect(page.locator('#fSegHasta')).toHaveValue('99999');
  await expect(page.locator('#fSeg [data-tramo="Micro"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await enRadar(page, () => filtrar().every(p => p.tramo === 'Micro'))).toBe(true);
  // Celebrity no tiene techo
  await page.click('#fSeg [data-tramo="Celebrity"]');
  await expect(page.locator('#fSegHasta')).toHaveValue('');
  await expect.poll(() => enRadar(page, () => [F.segDesde, F.segHasta])).toEqual([1000000, null]);
  // "Cualquiera" lo quita
  await page.click('#fSeg [data-accion="segLimpiar"]');
  await expect.poll(() => enRadar(page, () => filtrar().length === P.length)).toBe(true);
  expect(errores).toEqual([]);
});

test('34.2 · en B no están las tres etiquetas y la plantilla trae Eng/100 y Eng/1000; en A nada cambia', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await irACreadores(page);
  const flags = page.locator('#tags .tag[data-t="flag"]');
  await expect(flags).toHaveCount(0);
  expect(await page.locator('#tags .tag').count()).toBeGreaterThan(0);
  await expect(page.locator('#grid .carta .cstats span[data-b="Eng/100"]').first()).toBeAttached();
  await expect(page.locator('#grid .carta .cstats span[data-b="Eng/1000"]').first()).toBeAttached();
  await expect(page.locator('#grid .carta .cstats span[data-b="Likes collab"]').first()).toBeAttached();
  await expect(page.locator('#bArmarCamp')).toBeVisible();
  // el engagement por 100 de la primera plantilla es el que calcula calculo/plantilla.js
  const ok = await enRadar(page, () => {
    const it = document.querySelector('#grid .item[data-id]');
    const p = PID.get(it.dataset.id);
    const v = engPor100(p);
    const txt = it.querySelector('.cstats li b').textContent.trim();
    return v == null ? txt === '—' : txt === v.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  });
  expect(ok).toBe(true);

  // en A: las tres etiquetas están, el rango y Crear campaña no se ven, y la plantilla es la de siempre
  await cambiarDiseno(page, 'a');
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  await expect(flags).toHaveCount(3);
  await expect(page.locator('#fSeg')).toBeHidden();
  await expect(page.locator('#bArmarCamp')).toBeHidden();
  await expect(page.locator('#armarBarra')).toBeHidden();
  await expect(page.locator('#grid .carta .cstats span[data-b="Eng/100"]')).toHaveCount(0);
  await expect(page.locator('#grid .carta .cstats span[data-b="Eng."]').first()).toBeAttached();
  // una etiqueta de flag apretada en A se suelta al pasar a B (no puede filtrar sin su botón)
  await page.click('#tags .tag[data-v="act"]');
  await expect.poll(() => enRadar(page, () => F.flag.has('act'))).toBe(true);
  await cambiarDiseno(page, 'b');
  await expect(flags).toHaveCount(0);
  await expect.poll(() => enRadar(page, () => F.flag.size)).toBe(0);
  expect(errores).toEqual([]);
});

test('34.3 · marcar 3 creadores y "Crear campaña" abre Crear campaña con los 3 invitados', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await irACreadores(page);
  await expect(page.locator('#grid .celegir')).toHaveCount(0);

  await page.click('#bArmarCamp');
  await expect(page.locator('#bArmarCamp')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#armarBarra')).toBeVisible();
  await expect(page.locator('#armarBarra')).toContainText('0 elegidos');
  await expect(page.locator('#armarBarra [data-accion="armarCrear"]')).toBeDisabled();
  expect(await page.locator('#grid .celegir').count()).toBeGreaterThanOrEqual(3);

  // la casilla y la plantilla marcan; volver a apretar desmarca
  await page.click('#grid .item >> nth=0 >> .celegir');
  await page.click('#grid .item >> nth=1 >> .carta');
  await page.click('#grid .item >> nth=2 >> .celegir');
  await page.click('#grid .item >> nth=3 >> .celegir');
  await page.click('#grid .item >> nth=3 >> .celegir');
  await expect(page.locator('#armarBarra')).toContainText('3 elegidos');
  await expect(page.locator('#grid .item.elegido')).toHaveCount(3);
  await expect(page.locator('#grid .celegir[aria-checked="true"]')).toHaveCount(3);
  await expect(page.locator('#ficha')).not.toHaveClass(/\bon\b/);   // el clic en la plantilla no abrió la ficha
  const ids = await page.$$eval('#grid .item.elegido', els => els.map(e => e.dataset.id));

  await page.click('#armarBarra [data-accion="armarCrear"]');
  await page.waitForSelector('#vCamp:not(.oculto)');
  expect(await enRadar(page, () => [...SEL.keys()].sort())).toEqual([...ids].sort());
  expect(await enRadar(page, () => [...SEL.values()])).toEqual([1, 1, 1]);
  await expect(page.locator('#selC')).toHaveText('3 creadores');
  await expect(page.locator('#selBody tbody tr')).toHaveCount(3);

  // de vuelta en Creadores el modo selección quedó apagado
  await irACreadores(page);
  await expect(page.locator('#armarBarra')).toBeHidden();
  await expect(page.locator('#grid .celegir')).toHaveCount(0);
  await expect(page.locator('#bArmarCamp')).toHaveAttribute('aria-pressed', 'false');
  expect(errores).toEqual([]);
});
