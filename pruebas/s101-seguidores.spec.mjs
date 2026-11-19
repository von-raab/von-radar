// S101 · Captura: los seguidores en la ficha del creador (solo en B). Sin APIFY_TOKEN (como en la CI: la función
// `captura` del Supabase local responde `configurado: false`) y sin lecturas de Apify, la ficha se ve como antes. Con la
// función simulada por page.route (`configurado: true`) y más de una lectura en perfiles_metricas (también simulada),
// dibuja la línea chica con su texto. Una cuenta con una lectura de Apify cambia la línea de frescura de S94 a
// "(Apify)". Nada llama a Apify. Todo sintético.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const FUNCION = /\/functions\/v1\/captura(\/|$|\?)/;
const LECTURAS = /\/rest\/v1\/perfiles_metricas/;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };

const simularFuncion = page => page.route(FUNCION, route => (route.request().method() === 'OPTIONS'
  ? route.fulfill({ status: 204, headers: CORS })
  : route.fulfill({ status: 200, headers: { ...CORS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ configurado: true, encendida: false, tipos: {}, mes: { gastado: 0, tope: 20 }, enfriar_horas: 6 }) })));

const abrirEnB = async page => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page);
};

/** Un creador del seed con una sola cuenta de Instagram o TikTok: su id, la red y el usuario como lo guarda la base. */
const unCreador = page => enRadar(page, () => {
  const p = P.find(x => x.cuentas.length === 1 && ['INSTA', 'TIK_TOK'].includes(x.cuentas[0].red) && x.cuentas[0].u);
  return { id: p.id, red: p.cuentas[0].red, u: String(p.cuentas[0].u).trim().toLowerCase().replace(/^@+/, '').replace(/\/+$/, ''),
    pids: [p.cuentas[0].persona_id || p.id] };
});
const abrirFicha = async (page, id) => {
  await enRadar(page, x => abrir(x), id);
  await expect(page.locator('#ficha.on')).toBeVisible();
};

test('sin APIFY_TOKEN ni lecturas de Apify, la ficha se ve como antes (sin la línea de seguidores)', async ({ page }) => {
  const pedidas = [];
  page.on('request', r => { if (LECTURAS.test(r.url())) pedidas.push(r.url()); });
  const errores = await abrirEnB(page);
  const c = await unCreador(page);
  await abrirFicha(page, c.id);
  await page.waitForTimeout(500);   // que llegue la respuesta de `estado`
  await expect(page.locator('#fseg')).toBeHidden();
  expect(pedidas).toEqual([]);
  expect(errores).toEqual([]);
});

test('con la captura configurada y dos lecturas o más: su evolución, con texto alternativo', async ({ page }) => {
  await simularFuncion(page);
  const errores = await abrirEnB(page);
  const c = await unCreador(page);
  const filas = [['2026-09-14', 10000], ['2026-10-12', 10150], ['2026-11-16', 10300]].reverse()
    .map(([fecha, seguidores]) => ({ fecha, seguidores, cuentas: { persona_id: c.pids[0], red: c.red, usuario_norm: c.u } }));
  await page.route(LECTURAS, route => (route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status: 200, headers: { ...CORS, 'Content-Type': 'application/json' }, body: JSON.stringify(filas) })));
  await abrirFicha(page, c.id);
  const seg = page.locator('#fseg');
  await expect(seg).toBeVisible();
  await expect(seg.locator('.fseg-linea')).toHaveCount(0);   // una sola cuenta: de cuándo es lo dice .ffresca
  await expect(seg.getByRole('img')).toHaveAttribute('aria-label', /subió 3 % en 2 meses/);
  await expect(seg.locator('.fseg-txt')).toHaveText('subió 3 % en 2 meses');
  expect(errores).toEqual([]);
});

test('una cuenta con una lectura de Apify: la línea de frescura dice "(Apify)", aunque la captura no esté configurada', async ({ page }) => {
  const errores = await abrirEnB(page);
  const c = await unCreador(page);
  await enRadar(page, id => {
    const p = PID.get(id);
    Object.assign(p.cuentas[0], { seg_fuente: 'apify', seg_fecha: hoyISO() });
  }, c.id);
  await abrirFicha(page, c.id);
  await expect(page.locator('#ficha .ffresca')).toContainText('(Apify)');
  expect(errores).toEqual([]);
});
