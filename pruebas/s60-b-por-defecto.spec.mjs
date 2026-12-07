// S60: B es la versión por defecto (decisión P1 del PRD v4). 2026-11-19 (decisión del usuario): el diseño clásico (A)
// se retiró del todo, también del build de pruebas. Un navegador con una preferencia vieja guardada (radar_diseno = 'a'
// del selector A | B, o radar_diseno_clasico = '1' del interruptor de Ajustes) entra a B sin aviso y las claves se
// borran: en dist-test/ (el de estos E2E) y en dist/ (lo que se publica, al final con vite preview, como s22-csp y
// s46). Que A no vuelva al código lo vigila src/revisiones/un-solo-diseno.test.js; la limpieza, src/app/tema-y-barra.test.js.
import { test, expect } from '@playwright/test';
import { loadEnv, preview } from 'vite';
import { abrirRadar, ponerSesion, verificarPuente, simularTurnstile, RAIZ, vigilarErrores } from './radar.mjs';

// Abre "/" como una persona: con la sesión del rol, sin intro y sin pasar por abrirRadar.
const abrirComoPersona = async (page, rol, errores) => {
  await ponerSesion(page, rol);
  await page.addInitScript(() => {
    if (localStorage.getItem('radar_intro_modo') === null) localStorage.setItem('radar_intro_modo', 'nunca');
  });
  await vigilarErrores(page, { errores });
  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');
  await verificarPuente(page);
};

test('una preferencia vieja guardada (radar_diseno = "a" y el diseño clásico, "1") no cuenta: abre B y se borra',
  async ({ page }) => {
  // sin cartel ni errores en la consola
  const errores = [];
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('s60-viejo')) {
      sessionStorage.setItem('s60-viejo', '1');
      localStorage.setItem('radar_diseno', 'a');
      localStorage.setItem('radar_diseno_clasico', '1');
    }
  });
  const viejas = () => page.evaluate(() => ['radar_diseno', 'radar_diseno_clasico'].map(k => localStorage.getItem(k)));
  await abrirComoPersona(page, 'equipo', errores);
  expect(await viejas()).toEqual([null, null]);
  await expect(page.locator('#navClientes')).toBeVisible();   // Clientes, que nunca existió en A
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  expect(await viejas()).toEqual([null, null]);
  expect(errores).toEqual([]);
});

test('Ajustes → Seguridad (S76) tiene su interruptor con estilos', async ({ page }) => {
  // La fila no se quedó sin estilos cuando se fue el interruptor "Diseño clásico" de Ajustes (2026-11-16).
  const errores = await abrirRadar(page, { rol: 'admin' });
  await page.locator('#atajosBarra [data-ir-atajo="cfg"]').click();
  await page.waitForSelector('#vCfg:not(.oculto)');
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
  const estado = page => page.evaluate(() => ({
    diseno: document.documentElement.dataset.diseno, clave: localStorage.getItem('radar_diseno_clasico') }));

  test('la pantalla de entrar ya abre en B y borra el diseño clásico guardado', async ({ page }) => {
    const errores = await vigilarErrores(page);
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
      const errores = await vigilarErrores(page);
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
