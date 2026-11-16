// S41 · El buscador global de B: Ctrl/⌘ + K (o "Buscar…" en la barra lateral) abre una paleta con creadores,
// campañas, propuestas y vistas. Teclado completo (flechas, Enter, Escape, el foco se queda adentro y vuelve
// al cerrar), ARIA de combobox/listbox, sin tildes ni mayúsculas y rápida. En A el atajo no hace nada.
// Solo lee: la campaña y la propuesta son las del seed sintético.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page, opciones);
};
const paleta = page => page.locator('#paleta');
const abrirPaleta = async page => {
  await page.keyboard.press('Control+k');
  await expect(paleta(page)).toHaveAttribute('open', '');
  await expect(page.locator('#palQ')).toBeFocused();
};
const activo = page => page.locator('#palLista [role="option"][aria-selected="true"]');
// baja con la flecha hasta que el resaltado sea el de ese título (como lo haría una persona)
const bajarHasta = async (page, titulo) => {
  const n = await page.locator('#palLista [role="option"]').count();
  for (let i = 0; i < n; i++) {
    if ((await activo(page).locator('b').textContent()) === titulo) return;
    await page.keyboard.press('ArrowDown');
  }
  throw new Error(`No aparece «${titulo}» en la paleta`);
};

test('en B, Ctrl+K abre la paleta con ARIA de combobox; un creador se encuentra sin tildes ni mayúsculas y Enter abre su ficha',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  const u = await enRadar(page, () => P.find(p => p.u && p.u.length > 4).u);
  await abrirPaleta(page);

  const q = page.locator('#palQ');
  await expect(q).toHaveAttribute('role', 'combobox');
  await expect(q).toHaveAttribute('aria-controls', 'palLista');
  await expect(page.locator('#palLista')).toHaveAttribute('role', 'listbox');
  // sin texto: las vistas y acciones, con la primera resaltada
  await expect(page.locator('#palLista .pal-gtit').first()).toHaveText('Vistas y acciones');
  await expect(activo(page)).toHaveCount(1);
  expect(await q.getAttribute('aria-activedescendant')).toBe(await activo(page).getAttribute('id'));

  // el usuario en mayúsculas y con @: igual lo encuentra, en el grupo Creadores
  await q.fill('@' + u.toUpperCase());
  const creadores = page.locator('#palLista [role="group"]', { has: page.locator('.pal-gtit', { hasText: 'Creadores' }) });
  await expect(creadores.locator('[role="option"] b', { hasText: '@' + u }).first()).toBeVisible();
  await expect(page.locator('#palEstado')).toHaveText(/\d+ resultados?/);

  // las flechas mueven el resaltado y dan la vuelta
  const n = await page.locator('#palLista [role="option"]').count();
  const primero = await activo(page).getAttribute('id');
  if (n > 1) {
    await page.keyboard.press('ArrowDown');
    expect(await activo(page).getAttribute('id')).not.toBe(primero);
    await page.keyboard.press('ArrowUp');
  }
  await page.keyboard.press('ArrowUp');
  expect(await activo(page).getAttribute('id')).toBe(`palO${n - 1}`);
  await page.keyboard.press('ArrowDown');
  expect(await activo(page).getAttribute('id')).toBe(primero);

  // Tab no saca el foco de la paleta
  await page.keyboard.press('Tab');
  await expect(q).toBeFocused();

  await bajarHasta(page, '@' + u);
  await page.keyboard.press('Enter');
  await expect(paleta(page)).not.toHaveAttribute('open', '');
  await expect(page.locator('#ficha')).toHaveClass(/\bon\b/);
  await expect(page.locator('#ficha h2')).toContainText(u);
  expect(errores).toEqual([]);
});

test('en B, el botón "Buscar…" de la barra abre la paleta con el atajo a la vista; Escape la cierra y devuelve el foco',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  const boton = page.locator('#bPaleta');
  await expect(boton).toBeVisible();
  await expect(boton.locator('kbd')).toHaveText(/(Ctrl|⌘) K/);
  await expect(boton).toHaveAttribute('aria-haspopup', 'dialog');
  await boton.click();
  await expect(paleta(page)).toHaveAttribute('open', '');
  await expect(page.locator('#palQ')).toBeFocused();
  await page.keyboard.type('zzzq sin nada');
  await expect(page.locator('#palLista .pal-nada')).toBeVisible();
  await expect(page.locator('#palEstado')).toHaveText('Sin resultados');
  await page.keyboard.press('Escape');
  await expect(paleta(page)).not.toHaveAttribute('open', '');
  await expect(boton).toBeFocused();
  // Ctrl+K abre y vuelve a cerrar
  await page.keyboard.press('Control+k');
  await expect(paleta(page)).toHaveAttribute('open', '');
  await page.keyboard.press('Control+k');
  await expect(paleta(page)).not.toHaveAttribute('open', '');
  expect(errores).toEqual([]);
});

test('en B, la paleta abre una campaña en su vista, una propuesta en Scouting y las vistas y acciones', async ({ page }) => {
  const errores = await abrirEnB(page, { rol: 'admin' });   // S79: Ajustes es solo de admin en B
  const elegir = async (texto, titulo) => {
    await abrirPaleta(page);
    await page.locator('#palQ').fill(texto);
    await expect(activo(page)).toHaveCount(1);
    await bajarHasta(page, titulo);
    await page.keyboard.press('Enter');
    await expect(paleta(page)).not.toHaveAttribute('open', '');
  };

  // la campaña del seed, sin tilde: abre la vista tipo Lefty
  await elegir('campana semilla uno', 'Campaña Semilla Uno');
  await expect(page.locator('#vCampana')).toBeVisible();
  await expect(page.locator('#cvTit')).toHaveText('Campaña Semilla Uno');

  // la propuesta del seed: Scouting con esa propuesta abierta
  await elegir('sintetica de moda', 'Propuesta sintética de moda');
  await expect(page.locator('#vScout')).toBeVisible();
  await expect(page.locator('#scActual')).toContainText('Propuesta sintética de moda');
  await expect(page.locator('#scCli')).toHaveValue('Cliente Ficticio A');

  // vistas y acciones (también por otras palabras: "configuracion")
  await elegir('configuracion', 'Ajustes y fórmulas');
  await expect(page.locator('#vCfg')).toBeVisible();
  await elegir('crear campana', 'Crear campaña');
  await expect(page.locator('#vCamp')).toBeVisible();
  await elegir('home', 'Home');
  await expect(page.locator('#vHome')).toBeVisible();
  expect(errores).toEqual([]);
});

test('en B, cada tecla busca en menos de 50 ms y con un clic se elige un resultado', async ({ page }) => {
  const errores = await abrirEnB(page, { rol: 'admin' });   // S79: Estadística es solo de admin en B
  await abrirPaleta(page);
  const tiempos = await page.evaluate(() => {
    const q = /** @type {HTMLInputElement} */ (document.getElementById('palQ'));
    return ['a', 'ma', 'sin', 'semilla', 'sintetica', 'zz'].map(t => {
      q.value = t; const t0 = performance.now();
      q.dispatchEvent(new Event('input'));
      return performance.now() - t0;
    });
  });
  for (const t of tiempos) expect(t).toBeLessThan(50);
  await page.locator('#palQ').fill('estadistica');
  await page.locator('#palLista [role="option"]', { hasText: 'Estadística' }).click();
  await expect(paleta(page)).not.toHaveAttribute('open', '');
  await expect(page.locator('#vEst')).toBeVisible();
  expect(errores).toEqual([]);
});

test('en B a 390 px la lupa abre la paleta sin desbordar la página', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errores = await abrirEnB(page);
  await page.locator('#bPaleta').click();
  await expect(paleta(page)).toHaveAttribute('open', '');
  await page.locator('#palQ').fill('semilla');
  await expect(activo(page)).toHaveCount(1);
  const caja = await paleta(page).boundingBox();
  expect(caja.x).toBeGreaterThanOrEqual(0);
  expect(caja.x + caja.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errores).toEqual([]);
});

test('en A, Ctrl+K no hace nada y el botón no se ve', async ({ page }) => {
  const errores = await abrirRadar(page);
  await expect(page.locator('#bPaleta')).toBeHidden();
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(150);
  await expect(paleta(page)).not.toHaveAttribute('open', '');
  await expect(paleta(page)).toBeHidden();
  expect(errores).toEqual([]);
});
