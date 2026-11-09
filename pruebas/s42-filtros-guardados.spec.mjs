// S42, filtros guardados (solo en B): en Creadores, "Filtros guardados" guarda los filtros de la búsqueda con un
// nombre, los vuelve a aplicar (la búsqueda se pinta al tiro), los renombra y los borra. Son de cada uno: lo que
// guarda `equipo` no lo ve otro usuario (ni un admin). En A nada cambia. Fixture sintético; nombres inventados.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase, idDe } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const irACreadores = async page => {
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await page.waitForSelector('#grid .carta');
};
const abrirPanel = async page => {
  await page.click('#fGuardBtn');
  await expect(page.locator('#fGuardMenu')).toBeVisible();
  await expect(page.locator('#fGuardMenu .fgvacio', { hasText: 'Cargando' })).toHaveCount(0);
};
const fila = (page, nombre) => page.locator('#fGuardMenu .fgfila', { has: page.locator('.fgaplicar b', { hasText: nombre }) });
const q = s => encodeURIComponent(s);
const borrarDeLaBase = nombre => escribirBase(`filtros_guardados?nombre=eq.${q(nombre)}`, { metodo: 'DELETE' });

test('42.1 · en B se guardan, aplican, renombran y borran los filtros; otro usuario no los ve', async ({ page, browser }) => {
  const nombre = `Prueba S42 ${Date.now().toString(36)}`;
  const nuevo = `${nombre} renombrado`;
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await irACreadores(page);
    await expect(page.locator('#fGuard')).toBeVisible();

    // los filtros: una red, el atajo Micro y el orden por engagement
    const red = page.locator('#tags .tag[data-t="red"]').first();
    const redV = await red.getAttribute('data-v');
    await red.click();
    await page.click('#fSeg [data-tramo="Micro"]');
    await page.selectOption('#orden', 'er');
    const antes = await enRadar(page, () => filtrar().map(p => p.id).sort().join(','));

    // "Guardar estos filtros…" con un nombre
    await abrirPanel(page);
    await page.click('#fGuardMenu [data-accion="fg-nuevo"]');
    await page.fill('#fGuardMenu .fginput', nombre);
    await page.press('#fGuardMenu .fginput', 'Enter');
    await expect(fila(page, nombre)).toBeVisible();
    await expect(fila(page, nombre).locator('.fgaplicar')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#fGuardActivo')).toHaveText(`Aplicado: ${nombre}`);
    const [guardada] = await leerBase(`filtros_guardados?select=id,owner,filtros&nombre=eq.${q(nombre)}`);
    expect(guardada.owner).toBe(idDe('equipo'));
    expect(guardada.filtros).toEqual({ red: [redV], orden: 'er', segDesde: 10000, segHasta: 99999 });

    // el mismo nombre otra vez no entra
    await page.click('#fGuardMenu [data-accion="fg-nuevo"]');
    await page.fill('#fGuardMenu .fginput', nombre.toUpperCase());
    await page.press('#fGuardMenu .fginput', 'Enter');
    await expect(page.locator('#fGuardMenu .fgerror')).toContainText('Ya tienes');
    await page.keyboard.press('Escape');                       // cancela el nombre, el panel sigue abierto
    await expect(page.locator('#fGuardMenu .fginput')).toHaveCount(0);
    await page.keyboard.press('Escape');                       // y ahora se cierra
    await expect(page.locator('#fGuardMenu')).toBeHidden();

    // se limpian los filtros a mano y se aplica el guardado: la búsqueda y la barra vuelven a como estaban
    await red.click();
    await page.click('#fSeg [data-accion="segLimpiar"]');
    await page.selectOption('#orden', 'seg');
    await expect(page.locator('#fGuardActivo')).toHaveText('');
    await abrirPanel(page);
    await fila(page, nombre).locator('.fgaplicar').click();
    await expect(page.locator('#fGuardMenu')).toBeHidden();
    await expect(red).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#fSegDesde')).toHaveValue('10000');
    await expect(page.locator('#fSegHasta')).toHaveValue('99999');
    await expect(page.locator('#fSeg [data-tramo="Micro"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#orden')).toHaveValue('er');
    expect(await enRadar(page, () => filtrar().map(p => p.id).sort().join(','))).toBe(antes);
    // pintada al tiro: cada plantilla a la vista cumple el rango
    expect(await enRadar(page, () => [...document.querySelectorAll('#grid .item[data-id]')]
      .every(it => { const p = PID.get(it.dataset.id); return p.seg >= 10000 && p.seg <= 99999; }))).toBe(true);
    await expect(page.locator('#fGuardActivo')).toHaveText(`Aplicado: ${nombre}`);

    // renombrar
    await abrirPanel(page);
    await fila(page, nombre).locator('[data-accion="fg-renombrar"]').click();
    await page.fill('#fGuardMenu .fginput', nuevo);
    await page.press('#fGuardMenu .fginput', 'Enter');
    await expect(fila(page, nuevo)).toBeVisible();
    await expect.poll(async () => (await leerBase(`filtros_guardados?select=nombre&id=eq.${guardada.id}`))[0]?.nombre)
      .toBe(nuevo);

    // otro usuario (un admin) no lo ve: ni por la Data API ni en su panel
    expect(await leerBase(`filtros_guardados?select=id&id=eq.${guardada.id}`, { rol: 'admin' })).toEqual([]);
    const ctx = await browser.newContext();
    const otra = await ctx.newPage();
    await enB(otra);
    const erroresOtra = await abrirRadar(otra, { rol: 'admin' });
    await irACreadores(otra);
    await abrirPanel(otra);
    await expect(otra.locator('#fGuardMenu')).not.toContainText(nombre);
    expect(erroresOtra).toEqual([]);
    await ctx.close();

    // borrar, con su confirmación
    await fila(page, nuevo).locator('[data-accion="fg-borrar"]').click();
    await expect(page.locator('#fGuardMenu .fgfila.borrando')).toContainText(nuevo);
    await page.click('#fGuardMenu [data-accion="fg-borrar-si"]');
    await expect(fila(page, nuevo)).toHaveCount(0);
    await expect.poll(() => leerBase(`filtros_guardados?select=id&id=eq.${guardada.id}`)).toEqual([]);
    await expect(page.locator('#fGuardActivo')).toHaveText('');
    expect(errores).toEqual([]);
  } finally {
    await borrarDeLaBase(nombre);
    await borrarDeLaBase(nuevo);
  }
});

test('42.2 · sin filtros no hay qué guardar, y un clic fuera cierra el panel', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await irACreadores(page);
  await abrirPanel(page);
  await expect(page.locator('#fGuardMenu [data-accion="fg-nuevo"]')).toBeDisabled();
  await expect(page.locator('#fGuardMenu .fgayuda')).toBeVisible();
  await page.click('#vBusca .hero h1');   // fuera del panel (que tapa la barra de resultados)
  await expect(page.locator('#fGuardMenu')).toBeHidden();
  expect(errores).toEqual([]);
});

test('42.3 · en A no está ni pide nada a la base', async ({ page }) => {
  const pedidos = [];
  page.on('request', r => { if (/\/rest\/v1\/filtros_guardados/.test(r.url())) pedidos.push(r.url()); });
  const errores = await abrirRadar(page);
  await irACreadores(page);
  await expect(page.locator('#fGuard')).toBeHidden();
  expect(pedidos).toEqual([]);
  expect(errores).toEqual([]);
});
