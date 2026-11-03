// S40 · Fallos de B que encontró la prueba funcional: Crear campaña sin valores de ejemplo y con su título, las
// cifras de la lista de Campañas iguales a las de la vista de cada campaña, la navegación (Eficiencia en el menú
// Más, Enter en el buscador de Creadores) y detalles visuales (el dock de comparar bajo los diálogos, el selector
// A | B dentro del menú en el celular, "Ver la propuesta" con Escape, sin el hueco sobre los paneles de
// Eficiencia). La navegación desde alertas, calendario y "Tus campañas" la prueban S31 y S32. En A nada cambia.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const enB = page => page.addInitScript(() => { if (!localStorage.getItem('radar_diseno')) localStorage.setItem('radar_diseno', 'b'); });

test('Crear campaña en B: nombre y cliente vacíos con un ejemplo gris y el título visible; en A, como siempre', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto)');
  await expect(page.locator('#vCamp h1.tit1')).toBeVisible();
  await expect(page.locator('#vCamp h1.tit1')).toHaveText('Crear campaña');
  for (const id of ['#cNom', '#cCli']) {
    await expect(page.locator(id)).toHaveValue('');
    await expect(page.locator(id)).toHaveAttribute('placeholder', /^Ej\.: /);
  }
  // en A vuelve el ejemplo escrito de siempre y el título no se ve
  await page.click('[data-diseno-btn="a"]');
  await expect(page.locator('#cNom')).toHaveValue('Lanzamiento Primavera');
  await expect(page.locator('#cCli')).toHaveValue('Apivita');
  await expect(page.locator('#cNom')).not.toHaveAttribute('placeholder', /./);
  await expect(page.locator('#vCamp h1.tit1')).toBeHidden();
  // lo que se escribe no se pierde al cambiar de versión
  await page.click('[data-diseno-btn="b"]');
  await page.fill('#cNom', 'Mi campaña');
  await page.click('[data-diseno-btn="a"]');
  await page.click('[data-diseno-btn="b"]');
  await expect(page.locator('#cNom')).toHaveValue('Mi campaña');
  expect(errores).toEqual([]);
});

test('en B, las cifras de cada campaña en la lista son las mismas que en su vista', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navCamps');
  await page.waitForSelector('#vCamps:not(.oculto) #cpsLista [data-camp]');
  const cifra = (tarjeta, etiqueta) => tarjeta.locator('.cpnums > div', { has: page.locator('span', { hasText: new RegExp(`^${etiqueta}$`) }) }).locator('b');
  const deVista = etiqueta => page.locator('#cvCifras .cv-cifra', { has: page.locator('span', { hasText: new RegExp(`^${etiqueta}$`) }) }).locator('b');
  // las campañas (no los pools) dicen "invitados" en la lista, como su vista
  const ids = await page.locator('#cpsLista [data-camp]').evaluateAll(l => l.map(x => x.dataset.camp));
  const conVista = [];
  for (const id of ids) {
    const t = page.locator(`#cpsLista [data-camp="${id}"]`);
    if (await t.locator('.cpnums span', { hasText: /^invitados?$/ }).count()) conVista.push(id);
  }
  expect(conVista.length).toBeGreaterThan(0);
  for (const id of conVista.slice(0, 6)) {
    const t = page.locator(`#cpsLista [data-camp="${id}"]`);
    const invitados = (await cifra(t, 'invitados?').textContent()).trim();
    const publicaron = (await cifra(t, 'publicaron').textContent()).trim();
    await t.click();
    await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
    await expect(page.locator('#cvCod')).toHaveText(id);
    await expect(deVista('Invitados')).toHaveText(invitados);
    await expect(deVista('Publicaron')).toHaveText(publicaron);
    await page.click('#navCamps');
    await page.waitForSelector('#vCamps:not(.oculto)');
  }
  // el pie ya no promete "abre su reporte": en B se abre la vista
  await expect(page.locator('#pieCamps')).toContainText('abre su vista');
  await expect(page.locator('#pieCamps')).not.toContainText('abre su reporte');
  expect(errores).toEqual([]);
});

test('en B, Eficiencia está en el menú Más con la barra plegada y en el celular (solo admin)', async ({ page }) => {
  await enB(page);
  await page.addInitScript(() => localStorage.setItem('radar_menu', 'plegado'));
  await page.setViewportSize({ width: 1280, height: 800 });
  const errores = await abrirRadar(page, { rol: 'admin' });
  await expect(page.locator('html')).toHaveAttribute('data-menu', 'plegado');
  await page.click('#navMas');
  await page.locator('#menuMas .mit[data-ir="efic"]').click();
  await page.waitForSelector('#vEfic:not(.oculto) #efSecciones:not([hidden])');
  // sin el hueco sobre el título de cada panel
  const hueco = await page.evaluate(() => {
    const c = document.querySelector('#efSecciones .campana');
    return c.querySelector('h4').getBoundingClientRect().top - c.getBoundingClientRect().top;
  });
  expect(hueco).toBeLessThanOrEqual(24);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#navHome');
  await page.click('#navMas');
  await expect(page.locator('#menuMas .mit[data-ir="efic"]')).toBeVisible();
  expect(errores).toEqual([]);
});

test('en B, un miembro del equipo no ve Eficiencia en el menú Más; en A nadie la ve', async ({ page }) => {
  await enB(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const errores = await abrirRadar(page);
  await page.click('#navMas');
  await expect(page.locator('#menuMas .mit[data-ir="desp"]')).toBeVisible();
  await expect(page.locator('#menuMas .mit[data-ir="efic"]')).toBeHidden();
  // a 390 px el selector A | B está en el mismo menú
  await page.click('#menuMas [data-diseno-btn="a"]');
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  await page.keyboard.press('Escape');
  await page.click('#navMas');
  await expect(page.locator('#menuMas .mit[data-ir="desp"]')).toBeVisible();
  await expect(page.locator('#menuMas .mit[data-ir="efic"]')).toBeHidden();
  expect(errores).toEqual([]);
});

test('en B, Enter en el buscador de Creadores busca: abre la ficha solo con un único resultado', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  await page.fill('#q', 'a');
  await page.press('#q', 'Enter');
  await expect.poll(() => page.locator('#grid .carta').count()).toBeGreaterThan(1);
  await page.waitForTimeout(300);
  await expect(page.locator('#ficha')).not.toHaveClass(/\bon\b/);

  // un usuario que solo calza consigo mismo: Enter abre su ficha
  const u = await enRadar(page, () => {
    const antes = F.q;
    const u = P.slice(0, 60).map(p => p.u).find(u => { F.q = u; return u && filtrar().length === 1; });
    F.q = antes;
    return u;
  });
  expect(u).toBeTruthy();
  await page.fill('#q', u);
  await page.press('#q', 'Enter');
  await expect(page.locator('#grid .carta')).toHaveCount(1);
  await expect(page.locator('#ficha')).toHaveClass(/\bon\b/);
  expect(errores).toEqual([]);
});

test('en B, el dock de comparar no se ve con el duelo abierto y vuelve al cerrarlo', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  await page.waitForSelector('#grid .cmpchip[data-cmp]', { state: 'attached' });
  await page.evaluate(() => { const c = document.querySelectorAll('#grid .cmpchip[data-cmp]'); c[0].click(); c[1].click(); });
  const dock = page.locator('#cmpdock');
  await expect(dock).toHaveClass(/\bon\b/);
  await expect(dock).toBeVisible();
  await page.click('#cmpGo');
  await expect(page.locator('#cmpw')).toHaveClass(/\bon\b/);
  await expect(dock).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#cmpw')).not.toHaveClass(/\bon\b/);
  await expect(dock).toBeVisible();
  expect(errores).toEqual([]);
});

test('en B a 390 px, el selector A | B va dentro del menú Más y no flota sobre el contenido; en escritorio, en la barra', async ({ page }) => {
  await enB(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const errores = await abrirRadar(page);
  const selector = page.locator('.abtest');
  await expect(page.locator('#abMenu .abtest')).toHaveCount(1);
  // no flota: va dentro del menú (cerrado, transparente y sin clics) y se ve al abrirlo
  expect(await selector.evaluate(el => getComputedStyle(el).position)).toBe('static');
  await expect(page.locator('#menuMas')).not.toHaveClass(/\bon\b/);
  await page.click('#navMas');
  await expect(page.locator('#menuMas')).toHaveClass(/\bon\b/);
  await expect(selector).toBeVisible();
  // cambiar a A desde el menú lo devuelve a su lugar de siempre (flotando, como en A)
  await page.click('[data-diseno-btn="a"]');
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('#abMenu .abtest')).toHaveCount(0);
  await expect(page.locator('#abMenu')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(selector).toBeVisible();
  await page.click('[data-diseno-btn="b"]');
  await expect(page.locator('#abMenu .abtest')).toHaveCount(1);
  // en escritorio vuelve al pie de la barra lateral
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('header .hcta .abtest')).toHaveCount(1);
  await expect(selector).toBeVisible();
  expect(errores).toEqual([]);
});

test('en B, "Ver la propuesta" de Scouting se cierra con Escape', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navScout');
  await page.click('#scProponer');
  await page.click('#scVer');
  await expect(page.locator('#propw')).toHaveClass(/\bon\b/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#propw')).not.toHaveClass(/\bon\b/);
  await expect(page.locator('#scVer')).toBeFocused();
  expect(errores).toEqual([]);
});
