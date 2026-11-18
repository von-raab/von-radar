// Mejoras después de la v4 · Contactos a pedido. Antes la carga bajaba de `contactos` el RUT, el teléfono, la
// dirección, el correo y `extra` de todos (en producción, 6.504 filas en 7 páginas y 1,29 MB): una copia masiva de
// datos personales en cada navegador, para usarla casi solo en la ficha y el editor. Ahora, en B:
//   - al entrar, un pedido chico: `contactos?select=persona_id,tarifa&tarifa=not.is.null` (la tarifa la usan Scouting
//     y el canje de invitados);
//   - al abrir la ficha (o el editor), un pedido de la fila de esa persona; la ficha dice "Cargando…" mientras llega y
//     "Reintentar" si falla;
//   - Auditoría y Kal.AI cuentan con la base (HEAD, count=exact), sin bajar filas.
// En A (build de pruebas) la carga es la de siempre. Los tests miran pedidos, columnas, bytes y conteos; nunca imprimen
// ni comparan valores de contacto del seed (que además es sintético).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const enB = page => page.addInitScript(() => {
  if (localStorage.getItem('radar_diseno_clasico') === null) localStorage.setItem('radar_diseno_clasico', '0');
});
// Los pedidos a /rest/v1/contactos que hizo la página: método, select, filtros y, al contestar, los bytes del cuerpo.
const pedidosContactos = page => {
  const pedidos = [];
  page.on('request', r => {
    const u = new URL(r.url());
    if (!u.pathname.endsWith('/rest/v1/contactos')) return;
    const filtros = Object.fromEntries([...u.searchParams].filter(([k]) => !['select', 'order', 'offset', 'limit'].includes(k)));
    pedidos.push({ req: r, metodo: r.method(), select: (u.searchParams.get('select') || '').replace(/\s/g, ''), filtros,
      bytes: null, claves: null });
  });
  page.on('response', async res => {
    const p = pedidos.find(x => x.req === res.request());
    if (!p || p.metodo !== 'GET') return;
    try {
      const cuerpo = await res.body();
      p.bytes = cuerpo.length;
      p.claves = [...new Set(JSON.parse(cuerpo.toString()).flatMap(f => Object.keys(f)))].sort();
    } catch { /* un pedido cortado no trae cuerpo */ }
  });
  return pedidos;
};
const COMPLETAS = 'persona_id,rut,telefono,direccion,email,tarifa,extra';
// Cuántas personas en memoria tienen algún dato personal de contacto (solo el conteo).
const conDatosPersonales = page => enRadar(page, () =>
  P.filter(p => p.contacto && (p.contacto.telefono || p.contacto.email || p.contacto.rut || p.contacto.direccion)).length);
// del seed: con contacto completo y tarifa (como en solo-b-contacto)
const idConContacto = async () => (await leerBase('personas?select=id&usuario=eq.sintetica_20'))[0].id;
const abrirFicha = async (page, id) => {
  await enRadar(page, x => abrir(x), id);
  await page.waitForSelector('#ficha.on');
};
const valorDe = (page, lista, rotulo) => page.locator(`#ficha .${lista} .cfil`, { has: page.locator('.k', { hasText: rotulo }) })
  .locator('.v');

test('en B, al entrar: un solo pedido chico a contactos (persona_id y tarifa) y ningún dato personal en memoria', async ({ page }) => {
  await enB(page);
  const pedidos = pedidosContactos(page);
  const errores = await abrirRadar(page);
  await expect(page.locator('html')).toHaveAttribute('data-diseno', 'b');
  await expect.poll(() => pedidos.filter(p => p.bytes !== null).length).toBe(1);
  expect(pedidos).toHaveLength(1);
  const [p] = pedidos;
  expect(p.metodo).toBe('GET');
  expect(p.select).toBe('persona_id,tarifa');
  expect(p.filtros).toEqual({ tarifa: 'not.is.null' });
  expect(p.claves).toEqual(['persona_id', 'tarifa']);
  // las filas con tarifa del seed, y nada más
  const conTarifa = await leerBase('contactos?select=persona_id&tarifa=not.is.null', { contar: true });
  expect(conTarifa).toBeGreaterThan(0);
  expect(p.bytes).toBeLessThan(200 * conTarifa + 100);
  expect(await enRadar(page, () => P.filter(p => p.contacto?.tarifa).length)).toBeGreaterThan(0);
  expect(await conDatosPersonales(page)).toBe(0);
  expect(errores).toEqual([]);
});

test('en B, abrir la ficha pide la fila de esa persona (un pedido), la muestra y la vuelve a leer al reabrirla', async ({ page }) => {
  await enB(page);
  const pedidos = pedidosContactos(page);
  const errores = await abrirRadar(page);
  await expect.poll(() => pedidos.length).toBe(1);
  const id = await idConContacto();
  await abrirFicha(page, id);
  await expect(valorDe(page, 'contenvio', 'RUT')).not.toHaveText('—');
  await expect(valorDe(page, 'contenvio', 'Dirección')).not.toHaveText('—');
  await expect(page.locator('#ficha .contpend')).toHaveCount(0);
  await expect(page.locator('#ficha [data-accion="copiar-contacto"]')).toBeVisible();
  expect(pedidos).toHaveLength(2);
  expect(pedidos[1].metodo).toBe('GET');
  expect(pedidos[1].select).toBe(COMPLETAS);
  expect(pedidos[1].filtros).toEqual({ persona_id: `in.(${id})` });
  // solo esa persona quedó con sus datos en memoria
  expect(await conDatosPersonales(page)).toBe(1);

  await page.keyboard.press('Escape');
  await expect(page.locator('#ficha.on')).toHaveCount(0);
  await abrirFicha(page, id);
  await expect.poll(() => pedidos.length).toBe(3);
  // con la fila ya leída la ficha se pinta al tiro con ella (sin "Cargando…") mientras se vuelve a leer
  await expect(valorDe(page, 'contenvio', 'RUT')).not.toHaveText('—');
  expect(errores).toEqual([]);
});

test('en B, mientras llega la fila la ficha dice "Cargando…" (sin "falta" ni copiar) y se completa sola', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const id = await idConContacto();
  let soltar;
  const suelta = new Promise(r => { soltar = r; });
  await page.route(/\/rest\/v1\/contactos\?.*persona_id=in\./, async route => { await suelta; await route.continue(); });
  await abrirFicha(page, id);
  await expect(page.locator('#ficha .contpend')).toBeVisible();
  await expect(page.locator('#ficha .contpend')).toContainText('Cargando el celular, el mail, el RUT y la dirección');
  await expect(page.locator('#ficha .contenvio')).toHaveCount(0);
  await expect(page.locator('#ficha')).not.toContainText('Para enviar producto falta');
  await expect(page.locator('#ficha [data-accion="copiar-contacto"]')).toHaveCount(0);
  soltar();
  await expect(page.locator('#ficha .contpend')).toHaveCount(0);
  await expect(valorDe(page, 'contenvio', 'RUT')).not.toHaveText('—');
  await expect(page.locator('#ficha.on')).toBeVisible();
  expect(errores).toEqual([]);
});

test('en B, si no se puede leer la fila lo dice, y "Reintentar" la trae', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const id = await idConContacto();
  let fallar = true;
  await page.route(/\/rest\/v1\/contactos\?.*persona_id=in\./, route => (fallar
    ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"XX000","message":"falla de prueba"}' })
    : route.continue()));
  await abrirFicha(page, id);
  await expect(page.locator('#ficha .contpend')).toContainText('No se pudieron cargar');
  const reintentar = page.locator('#ficha [data-accion="contacto-reintentar"]');
  await expect(reintentar).toBeVisible();
  fallar = false;
  await reintentar.click();
  await expect(page.locator('#ficha .contpend')).toHaveCount(0);
  await expect(valorDe(page, 'contenvio', 'RUT')).not.toHaveText('—');
  await expect(page.locator('#ficha.on')).toBeVisible();
  // el navegador anota en la consola el 500 de mentira: es la falla simulada
  expect(errores.filter(e => !/Failed to load resource/.test(e))).toEqual([]);
});

test('en B, "Editar plantilla" muestra lo que tiene la base de la fila recién leída', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const id = await idConContacto();
  await abrirFicha(page, id);
  await expect(valorDe(page, 'contenvio', 'RUT')).not.toHaveText('—');
  await page.click('#fedit');
  const rut = page.locator('#ed_rut').locator('xpath=..').locator('.edorig');
  await expect(rut).toContainText('en la base:');
  await expect(page.locator('#cmpbox')).not.toContainText('Buscando lo que tiene la base');
  expect(errores).toEqual([]);
});

test('en B, Auditoría cuenta teléfono, RUT y dirección con la base (HEAD), sin bajar filas', async ({ page }) => {
  await enB(page);
  const pedidos = pedidosContactos(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await expect.poll(() => pedidos.length).toBe(1);
  await enRadar(page, () => irA('audit'));
  await expect(page.locator('#audSalud')).not.toContainText('Contando');
  await expect(page.locator('#audSalud .barfila', { hasText: 'Con teléfono' }).locator('.n')).toHaveText(/^\d[\d.]* · \d+%$/);
  const conteos = pedidos.slice(1);
  expect(conteos.length).toBeGreaterThanOrEqual(3);
  for (const p of conteos) {
    expect(p.metodo).toBe('HEAD');
    expect(p.select).toBe('persona_id');
  }
  expect(await conDatosPersonales(page)).toBe(0);
  expect(errores).toEqual([]);
});

test('en A (build de pruebas) nada cambia: los contactos llegan enteros y la ficha no pide nada más', async ({ page }) => {
  const pedidos = pedidosContactos(page);
  const errores = await abrirRadar(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  expect(pedidos.length).toBeGreaterThan(0);
  for (const p of pedidos) {
    expect(p.select).toBe(COMPLETAS);
    expect(p.filtros).toEqual({});
  }
  const antes = pedidos.length;
  expect(await conDatosPersonales(page)).toBeGreaterThan(0);
  await abrirFicha(page, await idConContacto());
  await page.waitForTimeout(300);
  expect(pedidos).toHaveLength(antes);
  expect(errores).toEqual([]);
});
