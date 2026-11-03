// S31, Home v2 (solo en B): el Home se llama "Home" y dice la versión, no muestra flechas de demostración,
// trae "Tus campañas" (las que creó quien entró) y el "+" de la cabecera con tres acciones, y "Dónde rinde
// mejor cada seguidor" sale del Home y pasa a Estadística → Rendimiento. En A nada cambia.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, idDe } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno', 'b'));
const desborde = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const RINDE = 'Dónde rinde mejor cada seguidor';

// Desde S19 las campañas creadas quedan en el Supabase local que comparten todos los tests: cada una
// lleva un nombre único, o la de otro test haría saltar el aviso de código repetido.
const unico = base => `${base} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const crearCampana = async (page, nom) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.click('#sug [data-add]');
  await page.fill('#cNom', nom);
  await page.fill('#cCli', 'Cliente S31');
  // Desde S36, en B el brief exige la fecha de término (el inicio parte en hoy): un mes desde el inicio,
  // para que la campaña quede "En curso".
  const desde = await page.inputValue('#cDesde');
  const hasta = new Date(Date.parse(desde + 'T00:00:00Z') + 30 * 864e5).toISOString().slice(0, 10);
  await page.fill('#cHasta', hasta);
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');   // S38: en B se abre la vista de la campaña
  const cod = (await page.textContent('#cvCod')).trim();
  await enRadar(page, () => guardadosPendientes());
  return cod;
};

test('en B el Home dice "Home" y "Versión 1.0", sin flechas de demostración; en A sigue igual', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await expect(page.locator('#hTit')).toHaveText('Home');
  await expect(page.locator('#hSub')).toContainText('Versión 1.0');
  await expect(page.locator('#hSub')).toContainText('última carga');
  await expect(page.locator('#hBanner')).not.toContainText('demostración');
  await expect(page.locator('#hBanner')).not.toContainText('flechas apagadas');
  expect(await page.locator('#vHome .tr.demo').count()).toBe(0);
  await expect(page.locator('#hMas')).toBeVisible();
  await expect(page.locator('#hMias')).toBeVisible();
  for (const ancho of [1280, 390]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    expect(await desborde(page), `Home en B a ${ancho} px`).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  // de vuelta en A (sin recargar: S30 vuelve a pintar el Home) todo es lo de siempre
  await page.click('[data-diseno-btn="a"]');
  await expect(page.locator('#hTit')).toHaveText('Panorámica de la cartera');
  await expect(page.locator('#hSub')).not.toContainText('Versión');
  await expect(page.locator('#hMas')).toBeHidden();
  await expect(page.locator('#hMias')).toBeHidden();
  await expect(page.locator('#hDist')).toContainText(RINDE);
  expect(errores).toEqual([]);
});

test('"Tus campañas" lista solo las que creó quien entró, y cada una lleva a Campañas', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const nom = unico('Mía S31');
  const cod = await crearCampana(page, nom);

  await page.click('#navHome');
  await page.waitForSelector('#vHome:not(.oculto)');
  const mias = page.locator('#hMias .hmia');
  await expect(page.locator('#hMias')).toContainText('Tus campañas');
  await expect(page.locator('#hMias')).toContainText(nom);
  await expect(page.locator(`#hMias .hmia[data-id="${cod}"] .est`)).toHaveText('En curso');
  // ninguna del importador (sin autor) y, contra la base, ninguna que no sea de esta persona
  await expect(page.locator('#hMias')).not.toContainText('Campaña Semilla Uno');
  await expect(page.locator('#hMias')).not.toContainText('Pool Semilla');
  const enBase = new Set((await leerBase(`campanas?select=id&created_by=eq.${idDe('equipo')}`)).map(c => c.id));
  const ids = await mias.evaluateAll(els => els.map(el => el.dataset.id));
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) expect(enBase.has(id), `la campaña ${id} no es de quien entró`).toBe(true);

  // el enlace: la lista de Campañas con esa campaña a la vista
  await page.click(`#hMias .hmia[data-id="${cod}"]`);
  await page.waitForSelector('#vCamps:not(.oculto)');
  await expect(page.locator(`#cpsLista [data-camp="${cod}"]`)).toBeVisible();
  expect(errores).toEqual([]);
});

test('otra persona no ve en "Tus campañas" la campaña que creó el equipo', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const nom = unico('Ajena S31');
  await crearCampana(page, nom);

  const otra = await page.context().browser().newContext();
  const pagina = await otra.newPage();
  await enB(pagina);
  const erroresOtra = await abrirRadar(pagina, { rol: 'admin' });
  await expect(pagina.locator('#hMias')).toBeVisible();
  await expect(pagina.locator('#hMias')).not.toContainText(nom);
  await otra.close();
  expect(errores).toEqual([]);
  expect(erroresOtra).toEqual([]);
});

test('el "+" abre las tres acciones y cada una lleva a su vista', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const menu = page.locator('#hMasMenu');
  await expect(menu).toBeHidden();

  await page.click('#hMasBtn');
  await expect(menu).toBeVisible();
  await expect(page.locator('#hMasBtn')).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.locator('[role="menuitem"]')).toHaveCount(3);
  await expect(menu).toContainText('Nueva campaña');
  await expect(menu).toContainText('Nueva propuesta');
  await expect(menu).toContainText('Agregar creador');
  // Escape lo cierra; un clic fuera también
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await page.click('#hMasBtn');
  await expect(menu).toBeVisible();
  await page.click('#hKpis');
  await expect(menu).toBeHidden();

  await page.click('#hMasBtn');
  await page.click('#hMasMenu [data-accion="mas-campana"]');
  await page.waitForSelector('#vCamp:not(.oculto)');
  await expect(menu).toBeHidden();

  await page.click('#navHome');
  await page.waitForSelector('#vHome:not(.oculto)');
  await page.click('#hMasBtn');
  await page.click('#hMasMenu [data-accion="mas-propuesta"]');
  await page.waitForSelector('#vScout:not(.oculto)');

  await page.click('#navHome');
  await page.waitForSelector('#vHome:not(.oculto)');
  await page.click('#hMasBtn');
  await page.click('#hMasMenu [data-accion="mas-creador"]');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await expect(page.locator('#cmpw')).toHaveClass(/\bon\b/);
  await expect(page.locator('#cmpbox')).toContainText('Agregar creador a mano');
  expect(errores).toEqual([]);
});

test('"Dónde rinde mejor cada seguidor" no está en el Home de B y sí en Estadística → Rendimiento', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await expect(page.locator('#vHome')).not.toContainText(RINDE);

  await page.click('#navEst');
  await page.waitForSelector('#vEst:not(.oculto)');
  const pestana = page.locator('#ePreg .preg[data-modo="rendimiento"]');
  await expect(pestana).toBeVisible();
  await expect(page.locator('#estSalida')).not.toContainText(RINDE);
  await pestana.click();
  await expect(pestana).toHaveClass(/\bon\b/);
  await expect(page.locator('#estSalida')).toContainText(RINDE);
  await expect(page.locator('#estSalida')).toContainText('EMV por pieza, por red');
  // los filtros de las tres preguntas no aplican acá
  expect(await page.locator('#eCtrl .campo:not(.oculto)').count()).toBe(0);
  // el "?" de la tarjeta sigue explicando el cálculo
  await page.click('#estSalida [data-nfo="emvseg"]');
  await expect(page.locator('#nfow')).toHaveClass(/\bon\b/);
  await expect(page.locator('#nfobox')).toContainText('EMV por seguidor, explicado');
  await page.keyboard.press('Escape');

  // de vuelta en A, la pestaña desaparece, Estadística vuelve a la primera pregunta y el Home lo trae
  await page.click('[data-diseno-btn="a"]');
  await expect(pestana).toBeHidden();
  await expect(page.locator('#ePreg .preg[data-modo="reparto"]')).toHaveClass(/\bon\b/);
  await expect(page.locator('#estSalida')).not.toContainText(RINDE);
  await page.click('#navHome');
  await expect(page.locator('#hDist')).toContainText(RINDE);
  expect(errores).toEqual([]);
});

test('en A nada cambia: título de siempre, "dónde rinde" en el Home, sin "+", sin "Tus campañas" ni Rendimiento', async ({ page }) => {
  const errores = await abrirRadar(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('#hTit')).toHaveText('Panorámica de la cartera');
  await expect(page.locator('#hSub')).not.toContainText('Versión');
  await expect(page.locator('#hDist')).toContainText(RINDE);
  await expect(page.locator('#hMas')).toBeHidden();
  await expect(page.locator('#hMias')).toBeHidden();
  expect(await page.locator('#hMias').innerHTML()).toBe('');
  await page.click('#navEst');
  await page.waitForSelector('#vEst:not(.oculto)');
  await expect(page.locator('#ePreg .preg[data-modo="rendimiento"]')).toBeHidden();
  expect(await page.locator('#ePreg .preg:visible').count()).toBe(3);
  expect(errores).toEqual([]);
});
