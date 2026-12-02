// S58 · El panel por cliente o marca (solo en B): "Clientes" en la barra lateral abre la lista de clientes con sus
// cifras; un cliente abre su detalle (cifras con el cambio frente al período anterior, EMV por mes, mejores
// creadores y la tabla de campañas), el período se cambia, se exporta a Excel y una campaña de la tabla abre su
// vista. Las cifras son las de la lista de Campañas (cifrasDeCampana). En A la entrada no aparece.
// Solo lee: las campañas son las del seed sintético y del fixture del importador.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page, opciones);
};

test('en B, Clientes lista los clientes con sus cifras; el detalle cambia de período, exporta y abre una campaña',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  const nav = page.locator('#navClientes');
  await expect(nav).toBeVisible();
  await nav.click();
  await expect(page.locator('#vClientes')).toBeVisible();
  await expect(nav).toHaveAttribute('aria-current', 'page');   // 2026-11-17: navegación, no pestañas
  await expect(page.locator('#clTit')).toHaveText('Clientes');

  // "Todo": no depende de la fecha en que corre la prueba
  await page.locator('#vClientes .cl-per [data-per="todo"]').click();
  await expect(page.locator('#vClientes .cl-per [data-per="todo"]')).toHaveAttribute('aria-pressed', 'true');
  const filas = page.locator('#clLista tbody tr');
  await expect(filas.first()).toBeVisible();
  expect(await filas.count()).toBeGreaterThan(0);

  // el primer cliente (el de más EMV) y sus cifras calculadas con la misma fuente que la lista de Campañas
  const esperado = await enRadar(page, () => {
    const l = panelClientes({ campanas: todasCampanas(), personas: P, periodo: 'todo', hoy: hoyISO() });
    const x = l[0];
    const deCampanas = x.r.filas.reduce((a, f) => a + (cifrasDeCampana(P, f.c).emv || 0), 0);
    return { nombre: x.nombre, campanas: x.r.campanas, emv: x.r.emv, deCampanas, emvTxt: clpk(x.r.emv),
      campanaConVista: x.r.filas.find(f => f.c.tipo === 'campana')?.c.id || null };
  });
  expect(esperado.emv || 0).toBe(esperado.deCampanas);
  const primera = filas.first();
  await expect(primera.locator('td').first()).toHaveText(esperado.nombre);
  await expect(primera.locator('td').nth(1)).toHaveText(String(esperado.campanas));

  // el detalle
  await primera.click();
  await expect(page.locator('#clTit')).toHaveText(esperado.nombre);
  await expect(page.locator('#clTit')).toBeFocused();
  const kpis = page.locator('#clKpis .cl-kpi');
  await expect(kpis).toHaveCount(6);
  await expect(kpis.filter({ hasText: 'EMV' }).first().locator('b')).toHaveText(esperado.emvTxt);
  await expect(kpis.filter({ hasText: 'Campañas' }).locator('b')).toHaveText(String(esperado.campanas));
  await expect(page.locator('#clGrafTit')).toHaveText('EMV por mes');
  await expect(page.locator('#clCampanas tbody tr')).toHaveCount(esperado.campanas);

  // otro período: el botón queda marcado, el subtítulo lo dice y las cifras traen el cambio frente al anterior
  await page.locator('#vClientes .cl-per [data-per="12m"]').click();
  await expect(page.locator('#vClientes .cl-per [data-per="12m"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#vClientes .tit2')).toContainText('últimos 12 meses');
  await expect(page.locator('#clKpis .cl-delta').first()).toBeVisible();
  await page.locator('#vClientes .cl-per [data-per="todo"]').click();
  await expect(page.locator('#clCampanas tbody tr')).toHaveCount(esperado.campanas);

  // Exportar a Excel descarga un .xlsx con el nombre del cliente
  const [descarga] = await Promise.all([page.waitForEvent('download'), page.locator('#clExcel').click()]);
  expect(descarga.suggestedFilename()).toMatch(/^Cliente .+ \d{4}-\d{2}-\d{2}\.xlsx$/);
  await expect(page.locator('#clMsg')).toContainText('Se descargó el Excel');

  // una campaña de la tabla abre su vista
  await page.locator(`#clCampanas tbody tr[data-id="${esperado.campanaConVista}"]`).click();
  await expect(page.locator('#vCampana')).toBeVisible();
  await expect(page.locator('#cvTit')).toBeVisible();

  // volver a Clientes desde la barra deja la lista
  await nav.click();
  await expect(page.locator('#clTit')).toHaveText('Clientes');
  expect(errores).toEqual([]);
});

test('en B, un mejor creador abre su ficha y Clientes también está en la paleta (Ctrl+K)', async ({ page }) => {
  const errores = await abrirEnB(page);
  await page.keyboard.press('Control+k');
  await expect(page.locator('#paleta')).toHaveAttribute('open', '');
  await page.locator('#palQ').fill('clientes');
  await page.locator('#palLista [role="option"]', { hasText: 'Clientes' }).first().click();
  await expect(page.locator('#vClientes')).toBeVisible();
  await page.locator('#vClientes .cl-per [data-per="todo"]').click();
  // el primer cliente que tenga creadores con EMV
  const clave = await enRadar(page, () => panelClientes({ campanas: todasCampanas(), personas: P, periodo: 'todo', hoy: hoyISO() })
    .find(x => x.r.mejores.length)?.clave ?? null);
  test.skip(clave == null, 'los datos de prueba no traen EMV medido');
  await page.locator(`#clLista tbody tr[data-clave="${clave}"]`).click();
  const creador = page.locator('#clMejores tbody tr .abrir').first();
  const id = await creador.getAttribute('data-id');
  await creador.click();
  await page.waitForSelector('#ficha.on');
  expect(await page.evaluate(() => document.querySelector('#ficha .carta')?.dataset.id)).toBe(id);
  expect(errores).toEqual([]);
});

test('en A no aparece la entrada Clientes (ni con el atajo de la paleta)', async ({ page }) => {
  const errores = await abrirRadar(page);
  await expect(page.locator('#navClientes')).toBeHidden();
  await page.keyboard.press('Control+k');
  await expect(page.locator('#paleta')).not.toHaveAttribute('open', '');
  // y si algo pidiera la vista en A, vuelve al Home
  await enRadar(page, () => irA('clientes'));
  await expect(page.locator('#vHome')).toBeVisible();
  await expect(page.locator('#vClientes')).toBeHidden();
  expect(errores).toEqual([]);
});
