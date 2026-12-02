// S44 · Cargas sin espera (solo en B): mientras un bloque lee aparte, su diseño final con barras grises planas (sin
// brillo ni degradado) que no corren nada al llegar el dato; los avisos breves abajo a la izquierda, con "Deshacer"
// donde la acción se revierte limpio, que se van solos y se quedan con el mouse encima; y si una lectura falla, la
// frase y "Reintentar" dentro del mismo bloque. En A nada de esto aparece. Filtros con nombre único por corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const q = s => encodeURIComponent(s);
const SUF = Date.now().toString(36);
const FILTROS = '**/rest/v1/filtros_guardados*';
const PASOS = '**/rest/v1/campana_pasos*';
const irACreadores = async page => {
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await page.waitForSelector('#grid .carta');
};
const fila = (page, nombre) => page.locator('#fGuardMenu .fgfila', { has: page.locator('.fgaplicar b', { hasText: nombre }) });
/** Una ruta GET que espera a que el test la suelte. */
const retener = async (page, patron) => {
  let soltar;
  const suelta = new Promise(r => { soltar = r; });
  await page.route(patron, async route => {
    if (route.request().method() === 'GET') await suelta;
    await route.fallback();
  });
  return () => soltar();
};
const esPlana = loc => loc.evaluate(el => {
  const c = getComputedStyle(el);
  return { fondo: c.backgroundImage, animacion: c.animationName, alto: el.getBoundingClientRect().height };
});

test('44.1 · mientras una lectura tarda se ve el esqueleto (plano, del tamaño real) y al llegar el dato no se corre nada',
  async ({ page }) => {
  const soltarPasos = await retener(page, PASOS);
  await enB(page);
  const errores = await abrirRadar(page);

  // las tareas manuales del banner del Home: una línea gris mientras se leen
  const banner = page.locator('#hAlertas');
  const esq = banner.locator('[data-esqueleto] .esq');
  await expect(esq).toBeVisible();
  await expect(banner.locator('[data-esqueleto]')).toHaveAttribute('aria-busy', 'true');
  expect(await esPlana(esq)).toMatchObject({ fondo: 'none', animacion: 'none' });
  const cabAntes = await banner.locator('.hal-cab').boundingBox();
  soltarPasos();
  await expect(banner.locator('[data-esqueleto]')).toHaveCount(0, { timeout: 15000 });
  const cabDespues = await banner.locator('.hal-cab').boundingBox();
  expect(cabDespues?.y).toBe(cabAntes?.y);

  // los filtros guardados: filas grises del alto de las de verdad, con el título y el pie al tiro
  const soltarFiltros = await retener(page, FILTROS);
  await irACreadores(page);
  await page.click('#fGuardBtn');
  const menu = page.locator('#fGuardMenu');
  await expect(menu.locator('#fGuardTit')).toBeVisible();
  await expect(menu.locator('[data-esqueleto] .fgfila')).toHaveCount(3);
  const barra = menu.locator('[data-esqueleto] .esq').first();
  const b = await esPlana(barra);
  expect(b.fondo).toBe('none');
  expect(b.animacion).toBe('none');
  expect(b.alto).toBeGreaterThanOrEqual(10);
  const titAntes = await menu.locator('#fGuardTit').boundingBox();
  soltarFiltros();
  await expect(menu.locator('[data-esqueleto]')).toHaveCount(0, { timeout: 15000 });
  expect((await menu.locator('#fGuardTit').boundingBox())?.y).toBe(titAntes?.y);
  expect(errores).toEqual([]);
});

test('44.2 · borrar un filtro guardado avisa con "Deshacer", que lo vuelve a guardar; el aviso se va solo y se queda con el mouse encima',
  async ({ page }) => {
  const nombre = `Prueba S44 ${SUF}`;
  const r = await escribirBase('filtros_guardados', { cuerpo: { nombre, filtros: { orden: 'er' } } });
  expect(r.status).toBe(201);
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await irACreadores(page);
    await page.click('#fGuardBtn');
    await expect(fila(page, nombre)).toBeVisible({ timeout: 15000 });

    // borrar, con su confirmación de siempre: sale de la lista y de la base
    await fila(page, nombre).locator('[data-accion="fg-borrar"]').click();
    await page.click('#fGuardMenu [data-accion="fg-borrar-si"]');
    await expect(fila(page, nombre)).toHaveCount(0);
    const caja = page.locator('#avisos');
    await expect(caja).toHaveAttribute('role', 'status');
    const aviso = caja.locator('.aviso-b', { hasText: 'Filtro borrado' });
    await expect(aviso).toBeVisible();
    await expect.poll(() => leerBase(`filtros_guardados?select=id&nombre=eq.${q(nombre)}`)).toEqual([]);

    // "Deshacer": el filtro vuelve, a la lista y a la base, con sus filtros
    await aviso.locator('.aviso-deshacer').click();
    await expect(caja.locator('.aviso-b', { hasText: 'Deshecho' })).toBeVisible();
    await page.click('#fGuardBtn');
    if (!(await page.locator('#fGuardMenu').isVisible())) await page.click('#fGuardBtn');
    await expect(fila(page, nombre)).toBeVisible();
    await expect.poll(async () => (await leerBase(`filtros_guardados?select=filtros&nombre=eq.${q(nombre)}`)).map(f => f.filtros))
      .toEqual([{ orden: 'er' }]);

    // se va solo; con el mouse encima, se queda
    await enRadar(page, () => duracionAvisos(1200));
    await enRadar(page, () => avisar('Guardado'));
    await expect(caja.locator('.aviso-b', { hasText: 'Guardado' })).toBeHidden({ timeout: 5000 });
    await enRadar(page, () => avisar('Guardado'));
    // el de "Guardado": con la suite en paralelo puede haber otros avisos a la vista (cambios en vivo de otros tests)
    await caja.locator('.aviso-b', { hasText: /^\s*Guardado/ }).hover();
    await page.waitForTimeout(2000);
    await expect(caja.locator('.aviso-b', { hasText: 'Guardado' })).toBeVisible();
    await page.mouse.move(900, 100);
    await expect(caja.locator('.aviso-b', { hasText: /^\s*Guardado/ })).toHaveCount(0, { timeout: 5000 });
    expect(errores).toEqual([]);
  } finally {
    await escribirBase(`filtros_guardados?nombre=eq.${q(nombre)}`, { metodo: 'DELETE' });
  }
});

test('44.3 · si la lectura falla, el bloque dice qué y "Reintentar" la vuelve a pedir', async ({ page }) => {
  await page.route(FILTROS, route => route.request().method() === 'GET'
    ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'falla simulada' }) })
    : route.fallback());
  await enB(page);
  const errores = await abrirRadar(page);
  await irACreadores(page);
  await page.click('#fGuardBtn');
  const error = page.locator('#fGuardMenu .bloque-error');
  await expect(error).toContainText('No se pudieron cargar tus filtros.');
  await expect(error).toHaveAttribute('role', 'alert');
  await expect(page.locator('#avisos .aviso-b')).toHaveCount(0);       // el error no es un aviso global
  await page.unroute(FILTROS);
  await error.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.locator('#fGuardMenu .bloque-error')).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('#fGuardMenu [data-esqueleto]')).toHaveCount(0, { timeout: 15000 });
  // el navegador anota en la consola la respuesta 500: es la falla simulada
  expect(errores.filter(e => !/Failed to load resource/.test(e))).toEqual([]);
});

test('44.4 · en A no hay avisos ni esqueletos de B', async ({ page }) => {
  const soltarPasos = await retener(page, PASOS);
  const errores = await abrirRadar(page);
  await expect(page.locator('[data-esqueleto]')).toHaveCount(0);
  expect(await enRadar(page, () => avisar('Guardado'))).toBeNull();
  await expect(page.locator('#avisos')).toHaveCount(0);
  soltarPasos();
  expect(errores).toEqual([]);
});
