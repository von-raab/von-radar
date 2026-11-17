// Teclado y accesibilidad en B (2026-11-17): con el teclado de verdad (Tab, Shift+Tab, Enter, flechas, Escape).
// 1. La ficha, «Agregar creador», el duelo, el «?» de los gráficos y la propuesta son modales: el foco entra al abrir,
//    Tab no sale, Escape cierra y el foco vuelve a lo que la abrió; cerradas, nada de adentro se alcanza (ui/capa.js).
// 2. El menú «Más» cerrado no suma paradas de Tab; al abrirlo el foco entra y Escape lo devuelve al botón (ui/menu.js).
// 3. La página dice que está en español.
// 4. En el celular y con el zoom al 200 %, la barra de abajo no tapa lo que tiene el foco (b/base.css).
// 5. El error de «Agregar creador» se anuncia, queda en el campo y le da el foco; las etiquetas dicen si están elegidas.
// 6. La barra lateral es navegación (no pestañas), marca la vista actual y "Saltar al contenido" es el primer Tab.
// Nada de esto guarda en la base.
import { test, expect } from '@playwright/test';
import { abrirRadar } from './radar.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const focoDentroDe = (page, sel) => page.evaluate(s => !!document.activeElement?.closest(s), sel);
// cuántas de `n` teclas dejan el foco fuera de `sel`
const salidas = async (page, sel, n, tecla = 'Tab') => {
  let fuera = 0;
  for (let i = 0; i < n; i++) {
    await page.keyboard.press(tecla);
    if (!(await focoDentroDe(page, sel))) fuera++;
  }
  return fuera;
};
// enfoca lo primero visible y enfocable que calce con `sel`, y lo marca para reconocerlo después
const enfocarPrimero = (page, sel) => page.evaluate(s => {
  const e = [...document.querySelectorAll(s)].find(x => x.tabIndex >= 0 && x.getClientRects().length);
  if (!e) return false;
  e.dataset.prueba = 'origen'; e.focus();
  return true;
}, sel);
const focoEnOrigen = page => page.evaluate(() => document.activeElement?.dataset.prueba === 'origen');

test('3 y 6 · en español; "Saltar al contenido" es el primer Tab y la barra es navegación con la vista actual',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  expect(await page.getAttribute('html', 'lang')).toBe('es');
  // recién cargado, sin nada con foco: el primer Tab
  await page.keyboard.press('Tab');
  await expect(page.locator('#saltar')).toBeFocused();
  await expect(page.locator('#saltar')).toBeInViewport();
  await page.keyboard.press('Enter');
  expect(await focoDentroDe(page, '#vHome')).toBe(true);
  // un landmark de navegación con nombre, sin pestañas que no lo son
  await expect(page.getByRole('navigation', { name: 'Secciones' })).toHaveCount(1);
  await expect(page.locator('#navPrincipal [role="tab"], #navPrincipal[role="tablist"]')).toHaveCount(0);
  await expect(page.locator('#navHome')).toHaveAttribute('aria-current', 'page');
  await page.click('#navBusca');
  await expect(page.locator('#navBusca')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#navHome')).not.toHaveAttribute('aria-current', /./);
  expect(errores).toEqual([]);
});

test('2 · el menú «Más»: cerrado no está en el orden de Tab; Enter lo abre con el foco adentro y Escape lo devuelve',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    expect(await focoDentroDe(page, '#menuMas')).toBe(false);
  }
  await expect(page.locator('#menuMas')).toHaveJSProperty('inert', true);
  await expect(page.locator('#menuMas')).not.toHaveAttribute('role', 'menu');
  await page.locator('#navMas').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#menuMas')).toHaveClass(/\bon\b/);
  await expect(page.locator('#navMas')).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => document.activeElement?.matches('#menuMas .mit'))).toBe(true);
  const primero = await page.evaluate(() => document.activeElement.textContent);
  await page.keyboard.press('ArrowDown');
  expect(await focoDentroDe(page, '#menuMas')).toBe(true);
  expect(await page.evaluate(() => document.activeElement.textContent)).not.toBe(primero);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menuMas')).not.toHaveClass(/\bon\b/);
  await expect(page.locator('#navMas')).toBeFocused();
  await expect(page.locator('#navMas')).toHaveAttribute('aria-expanded', 'false');
  expect(errores).toEqual([]);
});

test('1 · la ficha: Enter sobre una carta la abre con el foco adentro, Tab no sale y Escape vuelve a la carta',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto) [data-accion="ficha"]');
  expect(await enfocarPrimero(page, '#vBusca [data-accion="ficha"]')).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('#ficha')).toHaveClass(/\bon\b/);
  await expect(page.locator('#ficha')).toHaveAttribute('aria-modal', 'true');
  expect(await focoDentroDe(page, '#ficha')).toBe(true);
  expect(await salidas(page, '#ficha', 30)).toBe(0);
  expect(await salidas(page, '#ficha', 30, 'Shift+Tab')).toBe(0);
  await expect(page.locator('header')).toHaveJSProperty('inert', true);   // la página de atrás no se alcanza
  await page.keyboard.press('Escape');
  await expect(page.locator('#ficha')).not.toHaveClass(/\bon\b/);
  expect(await focoEnOrigen(page)).toBe(true);
  await expect(page.locator('#ficha')).toHaveJSProperty('inert', true);
  await expect(page.locator('header')).toHaveJSProperty('inert', false);
  expect(errores).toEqual([]);
});

test('1 y 5 · «Agregar creador»: el foco entra al usuario, el error se anuncia en el campo y Escape vuelve al botón',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  await page.locator('#bAlta').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#cmpw')).toHaveClass(/\bon\b/);
  await expect(page.locator('#ma_u')).toBeFocused();
  await expect(page.locator('#ma_u')).toHaveAttribute('aria-required', 'true');
  expect(await salidas(page, '#cmpw', 30, 'Shift+Tab')).toBe(0);
  // Guardar vacío: el aviso se anuncia (role="alert"), el usuario queda marcado y con el foco
  await page.locator('#maGuardar').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Falta el usuario o los seguidores' })).toBeVisible();
  await expect(page.locator('#ma_u')).toBeFocused();
  await expect(page.locator('#ma_u')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#ma_u')).toHaveAttribute('aria-describedby', /maAviso/);
  // con el usuario, falta lo otro: la marca pasa a los seguidores
  await page.keyboard.type('prueba_teclado');
  await page.locator('#maGuardar').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#ma_seg')).toBeFocused();
  await expect(page.locator('#ma_seg')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#ma_u')).not.toHaveAttribute('aria-invalid', /./);
  // las etiquetas de personalidad dicen si están elegidas
  const chip = page.locator('#maPers [data-mapers]').first();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#cmpw')).not.toHaveClass(/\bon\b/);
  await expect(page.locator('#bAlta')).toBeFocused();
  expect(errores).toEqual([]);
});

test('1 y 5 · «Editar plantilla» desde la ficha: el error del RUT queda en el campo; Escape vuelve a la carta',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto) [data-accion="ficha"]');
  expect(await enfocarPrimero(page, '#vBusca [data-accion="ficha"]')).toBe(true);
  await page.keyboard.press('Enter');
  await page.locator('#fedit').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#cmpw')).toHaveClass(/\bon\b/);
  expect(await focoDentroDe(page, '#cmpw')).toBe(true);
  await expect(page.locator('#cmpbox')).toHaveAttribute('aria-labelledby', /.+/);
  expect(await salidas(page, '#cmpw', 30)).toBe(0);
  // un RUT que no valida no se guarda: se anuncia y el foco vuelve al campo (sintético, dígito verificador malo)
  await page.locator('#ed_rut').fill('12.345.678-4');
  await page.locator('#edGuardar').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'El RUT no valida' })).toBeVisible();
  await expect(page.locator('#ed_rut')).toBeFocused();
  await expect(page.locator('#ed_rut')).toHaveAttribute('aria-invalid', 'true');
  // Escape cierra el editor (la ficha ya se había cerrado al abrirlo) y el foco vuelve a la carta
  await page.keyboard.press('Escape');
  await expect(page.locator('#cmpw')).not.toHaveClass(/\bon\b/);
  expect(await focoEnOrigen(page)).toBe(true);
  expect(errores).toEqual([]);
});

test('1 · el «?» de un gráfico: el foco entra, Tab no sale y Escape vuelve al «?»', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await page.click('#navEst');
  await page.waitForSelector('#vEst:not(.oculto) .nfo[tabindex]');
  expect(await enfocarPrimero(page, '#vEst .nfo[tabindex]')).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('#nfow')).toHaveClass(/\bon\b/);
  await expect(page.locator('#nfobox')).toHaveAttribute('aria-modal', 'true');
  expect(await focoDentroDe(page, '#nfow')).toBe(true);
  expect(await salidas(page, '#nfow', 20)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#nfow')).not.toHaveClass(/\bon\b/);
  expect(await focoEnOrigen(page)).toBe(true);
  expect(errores).toEqual([]);
});

test('1 · cerradas, la ficha y los modales no se alcanzan con Tab ni Shift+Tab', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto) [data-accion="ficha"]');
  for (const id of ['ficha', 'cmpw', 'nfow', 'propw']) await expect(page.locator('#' + id)).toHaveJSProperty('inert', true);
  await page.evaluate(() => document.activeElement?.blur());
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await focoDentroDe(page, '#ficha, #cmpw, #nfow, #propw, #menuMas')).toBe(false);
  }
  expect(errores).toEqual([]);
});

for (const [ancho, alto, que] of [[640, 400, 'una laptop con el zoom al 200 %'], [390, 844, 'el celular']]) {
  test(`4 · en ${que} (${ancho}×${alto}), la barra de abajo no tapa lo que tiene el foco en Creadores`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await enB(page);
    const errores = await abrirRadar(page);
    await page.click('#navBusca');
    await page.waitForSelector('#vBusca:not(.oculto) [data-accion="ficha"]');
    await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement?.blur(); });
    const tapados = [];
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body || a.closest('header nav')) return null;
        const b = a.getBoundingClientRect();
        const x = b.left + b.width / 2, y = b.top + b.height / 2;
        if (y < 0 || y > innerHeight) return null;
        const arriba = document.elementFromPoint(x, y);
        const barra = document.querySelector('header nav');
        return arriba && !a.contains(arriba) && !arriba.contains(a) && barra.contains(arriba)
          ? (a.id || a.textContent.trim().slice(0, 20)) : null;
      });
      if (r) tapados.push(r);
    }
    expect(tapados).toEqual([]);
    expect(errores).toEqual([]);
  });
}
