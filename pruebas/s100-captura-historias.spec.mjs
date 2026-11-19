// S100 · Captura automática: "Historias capturadas" en la vista de una campaña (solo en B). Sin APIFY_TOKEN (como en la
// CI: la función `captura` del Supabase local responde `configurado: false`) la sección no existe. Con la función
// simulada por page.route (configurada y encendida) y las historias y sus URLs firmadas también simuladas, aparecen las
// miniaturas con creador, fecha y qué coincidió, y la nota de que pueden faltar. Nada llama a Apify ni a Instagram: todo
// lo simulado queda en el navegador. Nombres e imágenes sintéticos, con un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, cambiarDiseno } from './radar.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const FUNCION = /\/functions\/v1\/captura(\/|$|\?)/;
const HISTORIAS = /\/rest\/v1\/historias_capturadas(\?|$)/;
const FIRMAR = /\/storage\/v1\/object\/sign\/historias(\?|$)/;
const IMAGEN = /\/storage\/v1\/object\/sign\/historias\/.+/;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const ENCENDIDA = { configurado: true, encendida: true, tipos: { historias: true, posts: true, perfiles_activos: true, perfiles_base: false },
  mes: { gastado: 0, tope: 20 }, enfriar_horas: 6 };
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="#777"/></svg>';

/** La función `captura`, las filas de historias_capturadas y Storage, de mentira. Anota lo que se pidió. */
const simular = async (page, { estado, historias = [] }) => {
  const pedidos = { funcion: [], historias: 0, firmas: [] };
  const responder = (route, cuerpo, status = 200) => route.fulfill({ status, headers: { ...CORS, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo) });
  await page.route(FUNCION, async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const cuerpo = route.request().postDataJSON() || {};
    pedidos.funcion.push(cuerpo);
    return responder(route, cuerpo.accion === 'estado' ? estado : { ok: false });
  });
  await page.route(HISTORIAS, async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    pedidos.historias++;
    return responder(route, historias);
  });
  await page.route(IMAGEN, route => route.fulfill({ status: 200, headers: { ...CORS, 'Content-Type': 'image/svg+xml' }, body: SVG }));
  await page.route(FIRMAR, async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const { paths = [] } = route.request().postDataJSON() || {};
    pedidos.firmas.push(paths);
    return responder(route, paths.map(p => ({ path: p, signedURL: `/object/sign/historias/${p}?token=sintetico`, error: null })));
  });
  return pedidos;
};

const abrirEnB = async page => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page);
};

/** Crea en B una campaña con un creador y deja abierta su vista. */
const crearCampana = async (page, nombre) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cHasta', '2026-12-20');
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', 'Cliente S100');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  return (await page.textContent('#cvCod')).trim();
};

const historia = (o = {}) => ({ id: 1, persona_id: 'sintetica:nadie', cuenta_id: 1, publicada_en: '2026-11-17T20:06:40.000Z',
  creada: '2026-11-17T23:00:00Z', tipo: 'imagen', menciona_marca: true, hashtag_campana: false, enlace_campana: false, pagada: false,
  imagen: 'sintetica/p1/3500000000000000001.jpg', pieza_id: null, ...o });

test('sin APIFY_TOKEN (la función del Supabase local) no hay "Historias capturadas" y no se leen', async ({ page }) => {
  let leidas = 0;
  await page.route(HISTORIAS, route => { leidas++; return route.fallback(); });
  const errores = await abrirEnB(page);
  await crearCampana(page, `Historias sin token ${SUF}`);
  await page.waitForTimeout(500);   // que llegue la respuesta de `estado`
  await expect(page.locator('#cvHistorias')).toBeHidden();
  await expect(page.locator('#cvHistorias')).toBeEmpty();
  expect(leidas).toBe(0);
  expect(errores).toEqual([]);
});

test('configurada pero apagada: tampoco', async ({ page }) => {
  const pedidos = await simular(page, { estado: { ...ENCENDIDA, encendida: false }, historias: [historia()] });
  const errores = await abrirEnB(page);
  await crearCampana(page, `Historias apagada ${SUF}`);
  await expect.poll(() => pedidos.funcion.filter(p => p.accion === 'estado').length).toBeGreaterThan(0);
  await expect(page.locator('#cvHistorias')).toBeHidden();
  expect(pedidos.historias).toBe(0);
  expect(errores).toEqual([]);
});

test('encendida y con historias: miniaturas, creador, fecha y hora, qué coincidió y la nota; en A no está', async ({ page }) => {
  const pedidos = await simular(page, { estado: ENCENDIDA, historias: [
    historia(),
    historia({ id: 2, imagen: null, tipo: 'video', menciona_marca: false, pagada: true, publicada_en: '2026-11-16T15:00:00.000Z' }),
  ] });
  const errores = await abrirEnB(page);
  await crearCampana(page, `Historias encendida ${SUF}`);
  const s = page.locator('#cvHistorias');
  await expect(s).toBeVisible();
  await expect(s.locator('h2')).toHaveText('Historias capturadas');
  await expect(s).toContainText('2 historias');
  await expect(s).toContainText('Capturadas automáticamente: pueden faltar historias (cuentas privadas, días en que el servicio falló).');
  await expect(s.locator('.hc-item')).toHaveCount(2);
  await expect(s.locator('img.hc-img')).toHaveCount(1);
  await expect(s.locator('img.hc-img')).toHaveAttribute('alt', /^Historia de .+, 17 nov, 17:06$/);
  await expect(s.locator('.hc-sinimg')).toContainText('16 nov, 12:00');
  await expect(s).toContainText('Menciona a la marca');
  await expect(s).toContainText('Colaboración pagada');
  await expect(s).toContainText('Video');
  expect(pedidos.firmas).toEqual([['sintetica/p1/3500000000000000001.jpg']]);

  await cambiarDiseno(page, 'a');
  await page.waitForSelector('#vCamps:not(.oculto)');
  await expect(page.locator('#cvHistorias .hc-item')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('en el celular (390 px) las miniaturas caben en la pantalla', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await simular(page, { estado: ENCENDIDA, historias: Array.from({ length: 4 }, (_, i) => historia({ id: i + 1,
    imagen: `sintetica/p1/${i + 1}.jpg`, publicada_en: `2026-11-1${i}T15:00:00.000Z` })) });
  const errores = await abrirEnB(page);
  await crearCampana(page, `Historias celular ${SUF}`);
  await expect(page.locator('#cvHistorias .hc-item')).toHaveCount(4);
  for (const caja of await page.locator('#cvHistorias .hc-item').evaluateAll(l => l.map(e => e.getBoundingClientRect().toJSON())))
    expect(caja.x + caja.width).toBeLessThanOrEqual(390);
  expect(errores).toEqual([]);
});
