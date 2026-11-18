// 2026-11-18 · Los despachos, solo para quien abre Despacho. La tabla `despachos` trae el nombre, el RUT y la comuna de
// quien recibe, y solo la usa Despacho (con sus conteos en Estadística y Kal.AI), que en B es de admin (S79). La carga
// (src/datos/cargar.js) la pide solo si cargaDespachos (src/calculo/permisos.js) lo dice: en B, un admin; en A (solo
// en el build de pruebas), cualquiera, como siempre. Y nunca pide el teléfono: no se muestra en ninguna parte.
// Los tests miran pedidos y conteos, nunca valores de las filas.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const enB = page => page.addInitScript(() => {
  if (localStorage.getItem('radar_diseno_clasico') === null) localStorage.setItem('radar_diseno_clasico', '0');
});
// Los pedidos a /rest/v1/despachos que hizo la página, con su `select`.
const pedidosDespachos = page => {
  const pedidos = [];
  page.on('request', r => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/rest/v1/despachos')) pedidos.push({ metodo: r.method(), select: u.searchParams.get('select') || '' });
  });
  return pedidos;
};
const columnas = select => select.split(',').map(c => c.trim());

test('en B, el equipo no pide los despachos: Despacho no es suyo y la carga los deja vacíos', async ({ page }) => {
  await enB(page);
  const pedidos = pedidosDespachos(page);
  const errores = await abrirRadar(page);
  await expect(page.locator('html')).toHaveAttribute('data-diseno', 'b');
  expect(await page.evaluate(() => document.body.dataset.rol)).toBe('equipo');
  expect(pedidos).toEqual([]);
  expect(await enRadar(page, () => (D.meta.despachos || {}).n || 0)).toBe(0);
  // lo demás llegó igual
  expect(await enRadar(page, () => P.length)).toBeGreaterThan(0);
  expect(errores).toEqual([]);
});

test('en B, un admin sí los pide, sin el teléfono, y Despacho los muestra', async ({ page }) => {
  await enB(page);
  const pedidos = pedidosDespachos(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  expect(pedidos.length).toBeGreaterThan(0);
  for (const p of pedidos) {
    expect(p.metodo).toBe('GET');
    expect(columnas(p.select)).toContain('rut');
    expect(columnas(p.select)).not.toContain('telefono');
  }
  const n = await enRadar(page, () => D.meta.despachos.n);
  expect(n).toBeGreaterThan(0);
  expect(await enRadar(page, () => D.meta.despachos.filas.some(f => 'telefono' in f))).toBe(false);
  await enRadar(page, () => irA('desp'));
  await expect(page.locator('#vDesp')).toBeVisible();
  await expect(page.locator('#despBody tr')).toHaveCount(Math.min(n, 120));
  expect(errores).toEqual([]);
});

test('en A (build de pruebas) nada cambia: el equipo los carga, también sin el teléfono, y abre Despacho', async ({ page }) => {
  const pedidos = pedidosDespachos(page);
  const errores = await abrirRadar(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  expect(pedidos.length).toBeGreaterThan(0);
  for (const p of pedidos) expect(columnas(p.select)).not.toContain('telefono');
  const n = await enRadar(page, () => D.meta.despachos.n);
  expect(n).toBeGreaterThan(0);
  await enRadar(page, () => irA('desp'));
  await expect(page.locator('#despBody tr')).toHaveCount(Math.min(n, 120));
  expect(errores).toEqual([]);
});
