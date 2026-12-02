// Auditoría de fiabilidad (2026-11-18) · Pantallas tras un deploy. Ver src/ui/recarga-vista.js.
//
// Vercel borra los /assets/*-hash.js del deploy anterior y la sesión dura días: una pestaña abierta desde antes pide el
// archivo viejo de una vista que carga aparte (S46) y recibe 404. "Reintentar" volvía a pedir ese mismo archivo. Ahora,
// con red, recarga la página (el index.html nuevo trae los nombres nuevos) y vuelve a la misma vista; sin red, vuelve a
// pedirla como antes, sin recargar.
//
// Como s46-cargar-por-vista, esto se prueba contra el build de producción (dist/) servido por `vite preview`: en el build
// de test todas las vistas vienen en el archivo de main.js y no hay nada que se cargue aparte. Sin puente: con clics.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { preview } from 'vite';
import { bloquearRedExterna, ponerSesion } from './radar.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const CLIENTES = /\/assets\/clientes-[\w-]{8}\.js$/;

let servidor;
let base;
test.beforeAll(async () => {
  servidor = await preview({ root: RAIZ, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  base = servidor.resolvedUrls.local[0].replace(/\/$/, '');
});
test.afterAll(() => servidor?.close());

// En B y como admin (Clientes es de B). `pedidos.clientes` cuenta los pedidos al archivo de Clientes; `cargas`, las veces
// que la página cargó (la primera es la de entrar).
const abrir = async (page) => {
  const errores = [];
  const pedidos = { clientes: 0 };
  let cargas = 0;
  await bloquearRedExterna(page, errores);
  page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('pageerror', (e) => errores.push(String(e)));
  page.on('request', (r) => { if (CLIENTES.test(new URL(r.url()).pathname)) pedidos.clientes++; });
  page.on('load', () => { cargas++; });
  await ponerSesion(page, 'admin');
  await page.addInitScript(() => {
    localStorage.setItem('radar_intro_modo', 'nunca');
    localStorage.setItem('radar_diseno_clasico', '0');
  });
  await page.goto(base + '/');
  await page.waitForSelector('#hKpis .hk');
  return { errores, pedidos, cargas: () => cargas };
};

// El archivo de Clientes "del deploy anterior": 404 la primera vez, como en Vercel después de un deploy.
const clientesBorradoUnaVez = async (page) => {
  let veces = 0;
  await page.route(CLIENTES, (ruta) => (veces++ === 0
    ? ruta.fulfill({ status: 404, contentType: 'text/plain', body: 'Not Found' })
    : ruta.fallback()));
};

const errorDeVista = (page) => page.locator('#vClientes .vista-cargando .bloque-error');

test('tras un deploy, Reintentar recarga la página y abre la vista que no había llegado', async ({ page }) => {
  const { errores, pedidos, cargas } = await abrir(page);
  await clientesBorradoUnaVez(page);

  await page.click('#navClientes');
  await expect(errorDeVista(page)).toContainText('No se pudo cargar esta pantalla.');
  expect(pedidos.clientes).toBe(1);
  const antes = cargas();

  // Reintentar: la página se recarga (no se vuelve a pedir el mismo archivo en la misma página) y vuelve a Clientes.
  await Promise.all([
    page.waitForEvent('load'),
    errorDeVista(page).getByRole('button', { name: 'Reintentar' }).click(),
  ]);
  expect(cargas()).toBe(antes + 1);
  // lo que pasó antes de recargar (el 404 y el error de la vista) quedó atrás: desde acá, nada
  errores.length = 0;
  await page.waitForSelector('#hKpis .hk', { state: 'attached' });
  await expect(page.locator('#vClientes')).not.toHaveClass(/\boculto\b/);
  await expect(page.locator('#clCuerpo')).not.toBeEmpty();
  await expect(page.locator('.vista-cargando')).toHaveCount(0);
  await expect(page.locator('#navClientes')).toHaveAttribute('aria-current', 'page');
  // el archivo se volvió a pedir, ya en la página nueva (y ahí llegó)
  expect(pedidos.clientes).toBeGreaterThan(1);
  // la marca de "volver a Clientes" se usó una sola vez: recargar otra vez abre el Home
  expect(await page.evaluate(() => sessionStorage.getItem('radar_vista_tras_recargar'))).toBeNull();
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(page.locator('#vHome')).not.toHaveClass(/\boculto\b/);
  await expect(page.locator('#vClientes')).toHaveClass(/\boculto\b/);
  expect(errores).toEqual([]);
});

test('sin red, Reintentar no recarga: vuelve a pedir la vista y, con la red de vuelta, la abre', async ({ page, context }) => {
  const { cargas } = await abrir(page);
  // cuántas veces la vista no llegó (main.js lo anota en la consola) y una marca en la página, que una recarga borraría
  const fallos = [];
  page.on('console', (m) => { if (m.text().startsWith('No se pudo cargar la vista')) fallos.push(m.text()); });
  await page.evaluate(() => { window.sinRecargar = true; });
  await context.setOffline(true);
  await page.click('#navClientes');
  await expect(errorDeVista(page)).toContainText('No se pudo cargar esta pantalla.');
  await expect.poll(() => fallos.length).toBe(1);
  const antes = cargas();

  await errorDeVista(page).getByRole('button', { name: 'Reintentar' }).click();
  // la vuelve a pedir en la misma página, sin recargar, y sigue el error
  await expect.poll(() => fallos.length).toBe(2);
  await expect(errorDeVista(page)).toContainText('No se pudo cargar esta pantalla.');
  expect(await page.evaluate(() => window.sinRecargar)).toBe(true);
  expect(cargas()).toBe(antes);

  // con la red de vuelta, Reintentar recarga (podría ser un deploy) y la vista abre
  await context.setOffline(false);
  await Promise.all([
    page.waitForEvent('load'),
    errorDeVista(page).getByRole('button', { name: 'Reintentar' }).click(),
  ]);
  await expect(page.locator('#vClientes')).not.toHaveClass(/\boculto\b/);
  await expect(page.locator('#clCuerpo')).not.toBeEmpty();
  expect(await page.evaluate(() => window.sinRecargar)).toBeUndefined();
});
