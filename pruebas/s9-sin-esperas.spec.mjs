// S9 — Sin esperas falsas y búsqueda fluida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, inyectarAccesoAlIIFE } from './radar.mjs';

// Abre el Radar SIN tocar radar_intro_modo, para poder mirar el valor por defecto.
// abrirRadar siempre deja una preferencia guardada, así que acá se repite su inyección a mano.
const abrirSinPreferencia = async (page) => {
  await page.route(
    (url) => url.pathname === '/' || url.pathname === '/index.html',
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: inyectarAccesoAlIIFE(await response.text()) });
    },
  );
  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');
};

// Deja la vista de Crear campaña con n creadores elegidos, como en los tests de S5.
const armarSeleccion = async (page, {n = 1, nom = 'Prueba S9', cli = 'Cliente S9'} = {}) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  for (let i = 0; i < n; i++) await page.click('#sug [data-add]');
  await page.fill('#cNom', nom);
  await page.fill('#cCli', cli);
};

/* ---------- 9.1 cargar ejecuta el trabajo, no espera ---------- */

test('cargar devuelve lo que devuelve el trabajo y no muestra el loader si es instantáneo',
  async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, async () => {
    let asomo = false;
    const mirar = setInterval(() => {
      if ($('loader').classList.contains('on')) asomo = true; }, 10);
    const valor = await cargar([['Probando', 'nada que esperar']], () => 6504);
    clearInterval(mirar);
    return {valor, asomo, encendido: $('loader').classList.contains('on')};
  });
  expect(r).toEqual({valor: 6504, asomo: false, encendido: false});
  expect(errores).toEqual([]);
});

test('el loader aparece solo si el trabajo pasa de 150 ms, y después se apaga', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, async () => {
    let asomo = false;
    const mirar = setInterval(() => {
      if ($('loader').classList.contains('on')) asomo = true; }, 10);
    await cargar([['Probando', 'esto demora']], () => new Promise(res => setTimeout(res, 400)));
    clearInterval(mirar);
    return {asomo, encendido: $('loader').classList.contains('on')};
  });
  expect(r).toEqual({asomo: true, encendido: false});
  expect(errores).toEqual([]);
});

test('armar la proyección termina en menos de 500 ms', async ({ page }) => {
  const errores = await abrirRadar(page);
  await armarSeleccion(page, {n: 2});

  const t0 = Date.now();
  await page.click('#bArmar');
  await page.waitForSelector('#proyKpis:not(.oculto)');
  const ms = Date.now() - t0;

  expect(ms).toBeLessThan(500);
  expect(errores).toEqual([]);
});

test('crear la campaña termina en menos de 500 ms', async ({ page }) => {
  const errores = await abrirRadar(page);
  await armarSeleccion(page, {n: 2, nom: 'Rápida', cli: 'Cliente S9'});

  const t0 = Date.now();
  await page.click('#bCrear');
  await page.waitForSelector('#flujo .fcab');
  const ms = Date.now() - t0;

  expect(ms).toBeLessThan(500);
  expect(errores).toEqual([]);
});

/* ---------- 9.2 la intro no bloquea ---------- */

test('el Home queda pintado detrás de la intro en menos de 1,5 s', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'siempre'));
  const t0 = Date.now();
  const errores = await abrirRadar(page);          // espera a #hKpis .hk
  const ms = Date.now() - t0;

  await expect(page.locator('#intro')).toBeVisible();
  expect(ms).toBeLessThan(1500);
  expect(errores).toEqual([]);
});

test('un clic cierra la intro', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'siempre'));
  const errores = await abrirRadar(page);

  await expect(page.locator('#intro')).toBeVisible();
  await page.click('#intro');
  await expect(page.locator('#intro')).toHaveCount(0);
  expect(await enRadar(page, () => INTRO_MODO)).toBe('siempre');
  expect(errores).toEqual([]);
});

test('sin preferencia guardada la intro sale una vez al día', async ({ page }) => {
  await abrirSinPreferencia(page);

  expect(await enRadar(page, () => INTRO_MODO)).toBe('dia');
  await expect(page.locator('#intro')).toBeVisible();

  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(page.locator('#intro')).toHaveCount(0);
});
