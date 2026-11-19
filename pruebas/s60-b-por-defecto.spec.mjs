// S60: B es la versión por defecto (decisión P1 del PRD v4). Una visita nueva, sin nada guardado en el
// navegador, abre B. El selector A | B ya no está en la barra ni en el menú Más. El interruptor "Diseño clásico (la
// versión anterior)" que S60 había dejado en Ajustes para admin se fue el 2026-11-16 (ver abajo).
// 2026-11-19 (decisión del usuario): el diseño clásico (A) se retiró del todo, también del build de pruebas. Un
// navegador que lo tenía guardado (radar_diseno_clasico = '1') entra a B sin aviso y la clave se borra: en dist-test/
// (el de estos E2E) y en dist/ (lo que se publica, al final con vite preview, como s22-csp y s46). También lo prueba
// src/diseno.test.js.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { loadEnv, preview } from 'vite';
import { abrirRadar, ponerSesion, bloquearRedExterna, verificarPuente, simularTurnstile } from './radar.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');

const html = page => page.locator('html');
// Abre "/" como una persona: con la sesión del rol, sin intro y sin pasar por abrirRadar.
const abrirComoPersona = async (page, rol, errores) => {
  await ponerSesion(page, rol);
  await page.addInitScript(() => {
    if (localStorage.getItem('radar_intro_modo') === null) localStorage.setItem('radar_intro_modo', 'nunca');
  });
  await bloquearRedExterna(page, errores);
  page.on('console', msg => { if (msg.type() === 'error') errores.push(msg.text()); });
  page.on('pageerror', err => errores.push(String(err)));
  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');
  await verificarPuente(page);
};

test('una visita nueva, sin nada guardado, abre B y no muestra el selector A | B', async ({ page }) => {
  const errores = [];
  await abrirComoPersona(page, 'equipo', errores);

  expect(await page.evaluate(() => localStorage.getItem('radar_diseno_clasico'))).toBeNull();
  expect(await page.evaluate(() => document.documentElement.dataset.diseno)).toBe('b');
  // ni en la barra ni en el menú Más
  await expect(page.locator('.abtest, [data-diseno-btn], #abMenu')).toHaveCount(0);
  await expect(page.locator('[aria-label*="prueba A/B"], [title*="en prueba"]')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('la elección vieja del selector A | B no cuenta: con radar_diseno = "a" guardado, equipo abre B', async ({ page }) => {
  // Alguien del equipo que apretó "A" en el selector de antes quedaría atrapado en A: el interruptor es solo de admin.
  const errores = [];
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('s60-viejo')) {
      sessionStorage.setItem('s60-viejo', '1');
      localStorage.setItem('radar_diseno', 'a');
    }
  });
  await abrirComoPersona(page, 'equipo', errores);
  expect(await page.evaluate(() => document.documentElement.dataset.diseno)).toBe('b');
  expect(await page.evaluate(() => localStorage.getItem('radar_diseno'))).toBeNull();
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  expect(await page.evaluate(() => document.documentElement.dataset.diseno)).toBe('b');
  expect(errores).toEqual([]);
});

test('con el diseño clásico guardado ("1"), el build de pruebas también abre B, borra la clave y no vuelve a A', async ({ page }) => {
  // 2026-11-19: quien lo tenía guardado entra a B sin aviso (sin cartel ni errores en la consola)
  const errores = [];
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('s60-clasico')) {
      sessionStorage.setItem('s60-clasico', '1');
      localStorage.setItem('radar_diseno_clasico', '1');
    }
  });
  await abrirComoPersona(page, 'equipo', errores);
  await expect(html(page)).toHaveAttribute('data-diseno', 'b');
  expect(await page.evaluate(() => localStorage.getItem('radar_diseno_clasico'))).toBeNull();
  await expect(page.locator('#navClientes')).toBeVisible();   // Clientes, que nunca existió en A
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(html(page)).toHaveAttribute('data-diseno', 'b');
  expect(errores).toEqual([]);
});

test('abrirRadar abre B sin fijar nada del diseño', async ({ page }) => {
  const errores = await abrirRadar(page);
  await expect(html(page)).toHaveAttribute('data-diseno', 'b');
  expect(await page.evaluate(() => localStorage.getItem('radar_diseno_clasico'))).toBeNull();
  expect(errores).toEqual([]);
});

test('Ajustes ya no trae el interruptor "Diseño clásico", tampoco para un admin', async ({ page }) => {
  // 2026-11-16: era solo de admin; ahora no existe.
  const errores = await abrirRadar(page, { rol: 'admin' });
  const sinInterruptor = async () => {
    await expect(page.locator('#vCfg')).toBeVisible();
    await expect(page.locator('#cfgClasico, #cfgDiseno, [data-diseno-clasico]')).toHaveCount(0);
    await expect(page.locator('#vCfg')).not.toContainText('Diseño clásico');
  };
  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  await page.waitForSelector('#vCfg:not(.oculto)');
  await sinInterruptor();
  // Seguridad (S76) sigue con su interruptor: la fila no se quedó sin estilos
  await expect(page.locator('#cfgExigirCodigo')).toHaveAttribute('role', 'switch');
  expect(await page.locator('#cfgExigirCodigo').evaluate(b => [b.offsetWidth, b.offsetHeight])).toEqual([44, 26]);
  expect(errores).toEqual([]);
});

// 2026-11-16: el build que publica Vercel no tiene diseño clásico. Un navegador que lo tenía guardado ('1', lo que
// dejaba el interruptor de Ajustes) abre B, la clave se borra y no vuelve a A al recargar: nadie queda atrapado en A.
test.describe('en producción (dist/, vite preview) solo existe B', () => {
  let servidor;
  let base;
  test.beforeAll(async () => {
    servidor = await preview({ root: RAIZ, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    base = servidor.resolvedUrls.local[0].replace(/\/$/, '');
  });
  test.afterAll(() => servidor?.close());

  // El diseño clásico guardado solo antes de la primera carga (no en cada navegación): así se ve qué pasa al recargar.
  const conClasicoGuardado = page => page.addInitScript(() => {
    if (!sessionStorage.getItem('s60-clasico')) {
      sessionStorage.setItem('s60-clasico', '1');
      localStorage.setItem('radar_diseno_clasico', '1');
    }
    if (localStorage.getItem('radar_intro_modo') === null) localStorage.setItem('radar_intro_modo', 'nunca');
  });
  const vigilar = async page => {
    const errores = [];
    await bloquearRedExterna(page, errores);
    page.on('console', msg => { if (msg.type() === 'error') errores.push(msg.text()); });
    page.on('pageerror', err => errores.push(String(err)));
    return errores;
  };
  const estado = page => page.evaluate(() => ({
    diseno: document.documentElement.dataset.diseno, clave: localStorage.getItem('radar_diseno_clasico') }));

  test('la pantalla de entrar ya abre en B y borra el diseño clásico guardado', async ({ page }) => {
    const errores = await vigilar(page);
    // S71: si dist/ se armó con la clave del sitio, la pantalla de entrar dibuja el CAPTCHA (acá, el falso)
    const sitio = process.env.VITE_TURNSTILE_SITE_KEY || loadEnv('production', RAIZ, 'VITE_').VITE_TURNSTILE_SITE_KEY;
    if (sitio) await simularTurnstile(page);
    await conClasicoGuardado(page);
    await page.goto(base + '/');
    await expect(page.locator('#accEntrar')).toBeVisible();
    expect(await estado(page)).toEqual({ diseno: 'b', clave: null });
    expect(errores).toEqual([]);
  });

  for (const rol of ['equipo', 'admin']) {
    test(`${rol}: con el diseño clásico guardado abre B, la clave se borra y al recargar sigue en B`, async ({ page }) => {
      const errores = await vigilar(page);
      await ponerSesion(page, rol);
      await conClasicoGuardado(page);
      await page.goto(base + '/');
      await page.waitForSelector('#hKpis .hk');
      expect(await estado(page)).toEqual({ diseno: 'b', clave: null });
      await expect(page.locator('#navClientes')).toBeVisible();   // Clientes solo existe en B
      await page.reload();
      await page.waitForSelector('#hKpis .hk');
      expect(await estado(page)).toEqual({ diseno: 'b', clave: null });
      expect(errores).toEqual([]);
    });
  }
});
