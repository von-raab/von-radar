// S46 · Cargar el código por vista. Ver docs/slices/S46-cargar-por-vista.md.
//
// Como la CSP (s22-csp.spec.mjs), esto se prueba contra el build de producción (dist/) servido por `vite preview`:
// en el build de test todas las vistas vienen en el archivo de main.js (vistas/cargadores-test.js, para el puente
// de pruebas), así que ahí no hay nada que se cargue aparte. Sin puente: todo con clics, como una persona.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { preview } from 'vite';
import { bloquearRedExterna, ponerSesion } from './radar.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');

let servidor;
let base;
test.beforeAll(async () => {
  servidor = await preview({ root: RAIZ, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  base = servidor.resolvedUrls.local[0].replace(/\/$/, '');
});
test.afterAll(() => servidor?.close());

// Los archivos .js que pide la página, por nombre (kalai-XXXX.js → kalai), las poses de Kal.AI (assets/<pose>-XXXX.webp,
// desde el 2026-11-16 archivos aparte) y los errores de consola y de página.
// S79: en B, Estadística, Audiencia, Reportes y Ajustes son solo de admin, así que el recorrido entra como admin.
const abrir = async (page, diseno, rol = 'admin') => {
  const errores = [];
  const pedidos = [];
  const poses = [];
  await bloquearRedExterna(page, errores);
  page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('pageerror', (e) => errores.push(String(e)));
  page.on('request', (r) => {
    const ruta = new URL(r.url()).pathname;
    const m = /\/assets\/([a-z-]+?)-[\w-]{8}\.js$/i.exec(ruta);
    if (m) pedidos.push(m[1]);
    const pose = /\/assets\/([a-z]+)-[\w-]{8}\.webp$/i.exec(ruta);
    if (pose) poses.push(pose[1]);
  });
  await ponerSesion(page, rol);
  await page.addInitScript((d) => {
    localStorage.setItem('radar_intro_modo', 'nunca');
    localStorage.setItem('radar_diseno_clasico', d === 'a' ? '1' : '0');
  }, diseno);
  await page.goto(base + '/');
  await page.waitForSelector('#hKpis .hk');
  return { errores, pedidos, poses };
};

// Cómo está la pose de Kal.AI en el primer cuadro: se anota en el mismo momento en que aparece la tarjeta (un
// MutationObserver corre antes de pintar). Con las poses en archivos aparte, Kal.AI abre con la de su primer cuadro ya
// cargada y sin esperar las otras 11, que pide detrás (2026-11-16).
const mirarPrimerCuadro = (page) => page.evaluate(() => {
  window.primerCuadro = null;
  const obs = new MutationObserver(() => {
    const img = document.querySelector('#tutw.on .kalimg');
    if (!img || window.primerCuadro) return;
    window.primerCuadro = { src: img.getAttribute('src'), completa: img.complete, ancho: img.naturalWidth };
    obs.disconnect();
  });
  obs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
});
const primerCuadro = async (page) => {
  await expect.poll(() => page.evaluate(() => window.primerCuadro)).not.toBeNull();
  return page.evaluate(() => window.primerCuadro);
};

// 2026-11-16: lo que se publica ya no tiene diseño clásico (solo B; s60-b-por-defecto lo prueba contra dist/): 46.1
// corría también en A y ahora corre solo en B.
test('46.1 · en B, al entrar no se bajan Kal.AI ni Reportes; al abrirlas se bajan y funcionan', async ({ page }) => {
  const { errores, pedidos, poses } = await abrir(page, 'b');
  // El Home y lo que necesita llegan al entrar; Estadística, Audiencia y Ajustes, cuando el navegador queda libre.
  expect(pedidos).toContain('main');
  await expect.poll(() => pedidos.includes('estadistica') && pedidos.includes('audiencia') && pedidos.includes('mas'),
    { timeout: 15000 }).toBe(true);
  expect(pedidos).not.toContain('kalai');
  expect(pedidos).not.toContain('reportes');
  expect(pedidos).not.toContain('pptxgen');
  // 2026-11-18: comprimir el .pptx usa jszip, que es CommonJS; el runtime de Rolldown no tiene que dejar
  // exportar-google.js en el camino de main.js (por eso ui/pptx-libs.js va en el archivo de pptxgenjs)
  expect(pedidos).not.toContain('exportar-google');
  // La carita de Kal en el botón ya está (ui/kal-cara.js viene con el Radar).
  await expect(page.locator('#bTut .pt')).toHaveAttribute('style', /data:image\/webp;base64/);

  // Reportes: se baja al abrirlo, y el reporte de cartera se arma.
  await page.click('#navRep');
  await expect.poll(() => pedidos.includes('reportes')).toBe(true);
  await page.click('#repCards [data-rep="car"]');
  await expect(page.locator('#repSalida .doc')).toBeVisible();
  // en B, los botones de Google (S39); pptxgenjs sigue esperando a que alguien los apriete
  await expect(page.locator('#repSalida [data-accion="google-slides"]')).toBeVisible();
  expect(pedidos).not.toContain('pptxgen');
  expect(pedidos).not.toContain('kalai');

  // Kal.AI: se baja al abrirlo, con sus poses (archivos aparte, que antes de abrirlo no se piden). Abre con la pose de
  // su primer cuadro ya cargada aunque las otras 11 no lleguen (acá se retienen a propósito), y las pide detrás.
  expect(poses).toEqual([]);
  const retenidas = [];
  const POSE = /\/assets\/[a-z]+-[\w-]{8}\.webp$/;
  await page.route(POSE, (ruta) => (/\/piensa-/.test(ruta.request().url()) ? ruta.fallback() : retenidas.push(ruta)));
  await mirarPrimerCuadro(page);
  await page.click('#bTut');
  const cuadro = await primerCuadro(page);
  expect(cuadro.src).toMatch(/\/assets\/piensa-[\w-]{8}\.webp$/);
  expect(cuadro.completa).toBe(true);
  expect(cuadro.ancho).toBeGreaterThan(0);
  await expect.poll(() => retenidas.length).toBe(11);
  await Promise.all(retenidas.map((r) => r.fallback()));
  await page.unroute(POSE);
  expect(new Set(poses).size).toBe(12);
  expect(pedidos).toContain('kalai');
  await page.locator('#tutw [data-preg]').first().click();
  await expect(page.locator('#tutw.on .kalimg')).toBeVisible();

  // Abrir de nuevo no vuelve a pedir nada.
  const veces = pedidos.filter((x) => x === 'kalai' || x === 'reportes').length;
  await page.click('#tutX');
  await expect(page.locator('#tutw')).not.toHaveClass(/\bon\b/);
  await page.click('#navEst');
  await page.waitForSelector('#vEst:not(.oculto)');
  await page.click('#navRep');
  await page.waitForSelector('#vRep:not(.oculto) #repSalida .doc');
  expect(pedidos.filter((x) => x === 'kalai' || x === 'reportes').length).toBe(veces);
  expect(errores).toEqual([]);
});

test('46.2 · Estadística, Audiencia, Ajustes y el "?" del Home funcionan aunque su código llegue después', async ({ page }) => {
  // Sin esperar la precarga: se abren al tiro, con el código todavía en camino si hace falta.
  const { errores } = await abrir(page, 'b');
  const nfo = page.locator('#vHome [data-nfo]').first();
  if (await nfo.count()) {
    await nfo.click();
    await expect(page.locator('#nfow.on')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#nfow.on')).toHaveCount(0);
  }
  await page.click('#navEst');
  await expect(page.locator('#vEst:not(.oculto) #eCtrl select, #vEst:not(.oculto) #eCtrl input').first()).toBeAttached();
  await page.click('#navAud');
  await expect(page.locator('#vAud:not(.oculto) #pieAud')).not.toBeEmpty();
  await expect(page.locator('.vista-cargando')).toHaveCount(0);
  expect(errores).toEqual([]);
});

// S79: en B, a quien no es admin no se le precarga el código de las vistas que no tiene. (El caso "en A" se fue el
// 2026-11-16: lo que se publica abre siempre B, aunque el navegador tenga guardado el diseño clásico.) Desde el
// 2026-11-16 el equipo también abre Audiencia (desde la plantilla de un creador): esa sí se le precarga, y con ella
// llega el código de Estadística que Audiencia importa (invalidarUniversos), aunque la vista Estadística no la tiene.
test('S79 · en B, a un miembro del equipo se le precarga Audiencia y no Ajustes, Reportes ni Eficiencia', async ({ page }) => {
  const { errores, pedidos } = await abrir(page, 'b', 'equipo');
  expect(pedidos).toContain('main');
  await expect.poll(() => pedidos.includes('audiencia'), { timeout: 15000 }).toBe(true);
  // se deja pasar el reposo del navegador (la precarga de un admin sale ahí) y se abre algo que sí carga aparte
  await page.evaluate(() => new Promise(r => requestIdleCallback(() => requestIdleCallback(() => requestIdleCallback(r)))));
  await page.click('#navClientes');
  await page.waitForSelector('#vClientes:not(.oculto)');
  await expect.poll(() => pedidos.includes('clientes')).toBe(true);
  await page.waitForTimeout(1500);
  for (const m of ['mas', 'reportes', 'eficiencia']) expect(pedidos, m).not.toContain(m);
  // y lo suyo sigue funcionando: Kal.AI se baja al abrirlo, con sus poses
  await page.click('#bTut');
  await expect(page.locator('#tutw.on .kalimg')).toHaveAttribute('src', /\/assets\/piensa-[\w-]{8}\.webp$/);
  expect(pedidos).toContain('kalai');
  expect(errores).toEqual([]);
});
