// S102 · Captura automática: Ajustes → Captura automática y el tope propio de una campaña (solo en B, solo admin). La
// función `captura` va simulada por page.route (sin Apify: nada sale del navegador); `captura_config`, `campanas` y las
// RPC de gasto son las del Supabase local. Las corridas de la tabla también van simuladas (las escribe solo la función
// con la clave secreta). Nombres sintéticos con un sufijo de esta corrida.
//
// `captura_config` es una sola fila: los tests que la cambian corren en serie dentro de este archivo y la dejan como
// estaba (apagada, con los topes por defecto). Ningún otro spec la lee de la base (los demás simulan `estado`).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { escribirBase, leerBase } from './sesiones.mjs';

test.describe.configure({ mode: 'serial' });

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const FUNCION = /\/functions\/v1\/captura(\/|$|\?)/;
const CAPTURAS = /\/rest\/v1\/capturas(\?|$)/;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const CONFIGURADA = { configurado: true, encendida: false, tipos: { historias: true, posts: true, perfiles_activos: true, perfiles_base: false },
  mes: { gastado: 0, tope: 20 }, enfriar_horas: 6 };
const DE_FABRICA = { encendida: false, historias: true, posts: true, perfiles_activos: true, perfiles_base: false, actor_historias: 'principal',
  tope_mes_usd: 20, tope_campana_usd: 6, tope_corrida_usd: 2, cierre_dias: 2, guardar_imagen_historias: true, dias_imagen: 180 };
const hace = min => new Date(Date.now() - min * 60_000).toISOString();
const CORRIDAS = [
  { id: 900002, tipo: 'historias', motivo: 'diaria', campana_id: null, estado: 'sin_presupuesto', items_pedidos: 40, items_recibidos: null,
    costo_usd: null, costo_final: false, creada: hace(30) },
  { id: 900001, tipo: 'posts', motivo: 'manual', campana_id: null, estado: 'terminada', items_pedidos: 15, items_recibidos: 12,
    costo_usd: 0.04, costo_final: true, creada: hace(90) },
];

/** La función y las corridas, de mentira. Anota cada pedido a la función. */
const simular = async (page, { estado = CONFIGURADA, probar = { ok: true, plan: 'STARTER', limites: { maxMensualUsd: 25, usadoMesUsd: 3.1 } } } = {}) => {
  const pedidos = [];
  const responder = (route, cuerpo) => route.fulfill({ status: 200, headers: { ...CORS, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  await page.route(FUNCION, async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const cuerpo = route.request().postDataJSON() || {};
    pedidos.push(cuerpo);
    return responder(route, cuerpo.accion === 'estado' ? estado : cuerpo.accion === 'probar' ? probar : { ok: false });
  });
  await page.route(CAPTURAS, async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    return responder(route, CORRIDAS);
  });
  return pedidos;
};

const abrirEnB = async (page, rol = 'admin') => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page, { rol });
};
const irAjustes = page => enRadar(page, () => irA('cfg'));
const aviso = (page, texto) => page.locator('#avisos .aviso-b', { hasText: texto });
const restablecer = () => escribirBase('captura_config?id=eq.true', { rol: 'admin', metodo: 'PATCH', cuerpo: DE_FABRICA });
const config = async () => (await leerBase('captura_config?select=encendida,historias,tope_mes_usd,tope_corrida_usd,version', { rol: 'admin' }))[0];

test.beforeAll(async () => { expect((await restablecer()).status).toBe(200); });
test.afterAll(async () => { await restablecer(); });

test('sin token (la función dice configurado: false): solo el estado "No configurada" y el enlace al manual', async ({ page }) => {
  const pedidos = await simular(page, { estado: { configurado: false } });
  const errores = await abrirEnB(page);
  await irAjustes(page);
  const seccion = page.locator('#cfgCaptura');
  await expect(seccion.locator('#capEstado')).toHaveText('No configurada: falta el token de Apify');
  await expect(seccion.getByRole('link', { name: '«Captura automática» en el manual' })).toHaveAttribute('href', '/manual.html#captura-automatica');
  for (const sel of ['#capMaestro', '#capProbar', '#capTopes', '#capCorridas']) await expect(seccion.locator(sel)).toHaveCount(0);
  expect(pedidos.every(p => p.accion === 'estado')).toBe(true);
  expect(errores).toEqual([]);
});

test('configurada: Probar conexión, encender (con Deshacer), cambiar topes y la corrida sin presupuesto en la tabla', async ({ page }) => {
  const pedidos = await simular(page);
  const errores = await abrirEnB(page);
  await irAjustes(page);
  const s = page.locator('#cfgCaptura');
  await expect(s.locator('#capEstado')).toHaveText('Apagada');
  await expect(s.locator('#capGastoTxt')).toHaveText(/^US\$[\d,]+ de US\$20 · \d+ %$/);
  // cada tipo con su costo aproximado
  await expect(s.locator('.cap-tipo')).toHaveCount(4);
  await expect(s.locator('.cap-tipo .cap-costo').first()).toHaveText(/^aprox\. /);

  await s.locator('#capProbar').click();
  await expect(s.locator('#capProbarTxt')).toHaveText('Conectado · plan Starter');
  await expect(s.locator('#capApify')).toHaveText('Apify dice: US$3,10 de US$25 este mes.');
  expect(pedidos.some(p => p.accion === 'probar')).toBe(true);

  // encender: se guarda en captura_config y Deshacer lo apaga
  await s.locator('#capMaestro').click();
  await expect(s.locator('#capMaestro')).toHaveAttribute('aria-checked', 'true');
  await expect(aviso(page, 'Captura automática: encendida')).toBeVisible();
  await expect.poll(async () => (await config()).encendida).toBe(true);
  await aviso(page, 'Captura automática: encendida').getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(async () => (await config()).encendida).toBe(false);
  await expect(s.locator('#capMaestro')).toHaveAttribute('aria-checked', 'false');

  // un tipo
  await s.locator('#capTipo-historias').click();
  await expect(aviso(page, 'Captura automática: historias apagadas')).toBeVisible();
  await expect.poll(async () => (await config()).historias).toBe(false);

  // topes: fuera de rango lo dice y no guarda; bien, guarda (US$ con coma)
  await s.locator('#capTopeMes').fill('600');
  await s.locator('#capGuardarTopes').click();
  await expect(s.locator('#capTopesMsg')).toHaveText('Tope del mes: Escribe un monto entre US$0 y US$500.');
  await expect(s.locator('#capTopeMes')).toHaveAttribute('aria-invalid', 'true');
  expect(Number((await config()).tope_mes_usd)).toBe(20);
  await s.locator('#capTopeMes').fill('25');
  await s.locator('#capTopeCorrida').fill('1,5');
  await s.locator('#capGuardarTopes').click();
  await expect(aviso(page, 'Captura automática: topes')).toBeVisible();
  await expect.poll(async () => { const c = await config(); return [Number(c.tope_mes_usd), Number(c.tope_corrida_usd)]; }).toEqual([25, 1.5]);
  await expect(s.locator('#capGastoTxt')).toHaveText(/ de US\$25 · /);

  // las últimas corridas: la sin presupuesto en ámbar, con su palabra
  const fila = s.locator('#capCorridas tr[data-aviso="ambar"]');
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText('Historias');
  await expect(fila).toContainText('Sin presupuesto');
  await expect(s.locator('#capCorridas tbody tr').nth(1)).toContainText('12 de 15');
  expect(errores).toEqual([]);
});

test('conflicto de versión: si alguien guardó antes, no se pisa y la sección vuelve a leer', async ({ page }) => {
  await simular(page);
  const errores = await abrirEnB(page);
  await irAjustes(page);
  const s = page.locator('#cfgCaptura');
  await expect(s.locator('#capMaestro')).toBeVisible();
  // otro admin guarda mientras tanto (sube la versión)
  const antes = (await config()).version;
  expect((await escribirBase('captura_config?id=eq.true', { rol: 'admin', metodo: 'PATCH', cuerpo: { tope_corrida_usd: 3 } })).status).toBe(200);
  expect((await config()).version).toBeGreaterThan(antes);
  await s.locator('#capMaestro').click();
  await expect(page.locator('#guardado')).toContainText('Alguien más cambió la captura automática');
  await expect.poll(async () => (await config()).encendida).toBe(false);
  // volvió a leer: muestra lo del otro, apagada
  await expect(s.locator('#capTopeCorrida')).toHaveValue('3');
  await expect(s.locator('#capMaestro')).toHaveAttribute('aria-checked', 'false');
  expect(errores).toEqual([]);
});

test('en el celular (390 px) se usa sin scroll horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await simular(page);
  const errores = await abrirEnB(page);
  await irAjustes(page);
  await expect(page.locator('#cfgCaptura #capCorridas tr[data-aviso="ambar"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const sel of ['#capMaestro', '#capGuardarTopes', '#capProbar']) {
    const caja = await page.locator(sel).boundingBox();
    expect(caja.x + caja.width, sel).toBeLessThanOrEqual(390);
  }
  expect(errores).toEqual([]);
});

test('`equipo` no ve la sección ni la línea de captura de la campaña', async ({ page }) => {
  await simular(page);
  const errores = await abrirEnB(page, 'equipo');
  await irAjustes(page);   // Ajustes es de admin (S79): lo deja en el Home
  await expect(page.locator('#cfgCaptura')).toHaveAttribute('hidden', '');
  await expect(page.locator('#capMaestro')).toHaveCount(0);
  expect(errores).toEqual([]);
});

/** Crea en B una campaña con un creador y deja abierta su vista. */
const crearCampana = async (page, nombre) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cHasta', '2026-12-20');
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', 'Cliente S102');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  return (await page.textContent('#cvCod')).trim();
};

test('la campaña (admin): "Captura: … este mes" y su tope propio, con Deshacer; el equipo no lo ve', async ({ page, browser }) => {
  await simular(page);
  const errores = await abrirEnB(page);
  const cod = await crearCampana(page, `Captura tope ${SUF}`);
  await expect(page.locator('#cvCapGasto')).toHaveText('Captura: US$0 de US$6 este mes');
  await page.click('#cvCapTopeBtn');
  await page.fill('#cvCapTope', '3');
  await page.locator('#cvCapTopeForm button[type="submit"]').click();
  await expect(page.locator('#cvCapGasto')).toHaveText('Captura: US$0 de US$3 este mes (tope propio)');
  await expect(aviso(page, 'Tope de captura de la campaña: US$3')).toBeVisible();
  await expect.poll(async () => (await leerBase(`campanas?select=extra&id=eq.${encodeURIComponent(cod)}`, { rol: 'admin' }))[0]?.extra?.tope_captura_usd)
    .toBe(3);
  // un `equipo` no lo cambia por la API (aquí, ni la ve: RLS; en una suya o importada, el trigger campanas_tope_captura)
  const r = await escribirBase(`campanas?id=eq.${encodeURIComponent(cod)}`, { rol: 'equipo', metodo: 'PATCH', cuerpo: { extra: { tope_captura_usd: 50 } } });
  expect(r.filas?.length ?? 0).toBe(0);
  await aviso(page, 'Tope de captura de la campaña: US$3').getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.locator('#cvCapGasto')).toHaveText('Captura: US$0 de US$6 este mes');
  expect(errores).toEqual([]);

  // el equipo, con la misma campaña a la vista, no ve la línea
  const ctx = await browser.newContext();
  const otra = await ctx.newPage();
  await simular(otra);
  await abrirEnB(otra, 'equipo');
  await enRadar(otra, id => abrirCampanaVista(id), cod).catch(() => {});
  await otra.waitForTimeout(500);
  await expect(otra.locator('#cvCapGasto')).toHaveCount(0);
  await ctx.close();
});
