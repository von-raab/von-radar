// S99 · Captura automática: "Actualizar cifras" en Publicaciones de una campaña (solo en B). Sin APIFY_TOKEN (como en la
// CI: la función `captura` del Supabase local responde `configurado: false`) el Radar se ve exactamente como antes; con
// la función simulada por page.route respondiendo `configurado: true` y encendida, aparece el botón. Nada llama a Apify:
// la función simulada nunca sale del navegador. Nombres sintéticos con un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, cambiarDiseno } from './radar.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const FUNCION = /\/functions\/v1\/captura(\/|$|\?)/;
const ENCENDIDA = { configurado: true, encendida: true, tipos: { historias: true, posts: true, perfiles_activos: true, perfiles_base: false },
  mes: { gastado: 0, tope: 20 }, enfriar_horas: 6 };

/** La función `captura` de mentira: `estado` responde `estado`; `actualizar`, `actualizar`. Anota cada pedido. */
const simular = async (page, { estado, actualizar = { ok: false, motivo: 'muy_seguido', vuelve: new Date(Date.now() + 3600e3).toISOString() } }) => {
  const pedidos = [];
  await page.route(FUNCION, async route => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const cuerpo = route.request().postDataJSON() || {};
    pedidos.push(cuerpo);
    const r = cuerpo.accion === 'estado' ? estado : cuerpo.accion === 'actualizar' ? actualizar : { ok: false };
    return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify(r) });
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
  await page.fill('#cCli', 'Cliente S99');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  return (await page.textContent('#cvCod')).trim();
};

test('sin APIFY_TOKEN (la función del Supabase local) Publicaciones se ve como antes: no hay "Actualizar cifras"', async ({ page }) => {
  const errores = await abrirEnB(page);
  await crearCampana(page, `Captura sin token ${SUF}`);
  await expect(page.locator('#cvPubs h2')).toHaveText('Publicaciones');
  await expect(page.locator('#cvCsvNota')).toContainText('Las cifras se escriben a mano');
  await page.waitForTimeout(500);   // que llegue la respuesta de `estado`
  await expect(page.locator('#cvPzActualizar')).toHaveCount(0);
  await expect(page.locator('#cvPzAuto')).toBeEmpty();
  expect(errores).toEqual([]);
});

test('con la función simulada respondiendo configurado: false, tampoco aparece (y no se pide nada más)', async ({ page }) => {
  const pedidos = await simular(page, { estado: { configurado: false } });
  const errores = await abrirEnB(page);
  await crearCampana(page, `Captura no configurada ${SUF}`);
  await expect.poll(() => pedidos.filter(p => p.accion === 'estado').length).toBeGreaterThan(0);
  await expect(page.locator('#cvPzActualizar')).toHaveCount(0);
  await expect(page.locator('#cvCsvNota')).toContainText('Las cifras se escriben a mano');
  expect(pedidos.every(p => p.accion === 'estado')).toBe(true);
  expect(errores).toEqual([]);
});

test('configurada y encendida: aparece "Actualizar cifras"; "muy seguido" dice desde qué hora; en A no aparece', async ({ page }) => {
  const pedidos = await simular(page, { estado: ENCENDIDA });
  const errores = await abrirEnB(page);
  const cod = await crearCampana(page, `Captura encendida ${SUF}`);
  const boton = page.locator('#cvPzActualizar');
  await expect(boton).toHaveText('Actualizar cifras');
  await expect(page.locator('#cvCsvNota')).not.toContainText('Las cifras se escriben a mano');
  await boton.click();
  await expect(page.locator('#cvPzCapturaTxt')).toHaveText(/^Ya se pidieron hace menos de 6 h; vuelve (mañana )?a las \d\d:\d\d$/);
  await expect(boton).toBeEnabled();
  expect(pedidos.filter(p => p.accion === 'actualizar')).toEqual([{ accion: 'actualizar', campana_id: cod }]);

  await cambiarDiseno(page, 'a');
  await page.waitForSelector('#vCamps:not(.oculto)');
  await expect(page.locator('#cvPzActualizar')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('en el celular (390 px) el botón y su texto caben en la pantalla', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await simular(page, { estado: ENCENDIDA, actualizar: { ok: false, motivo: 'sin_piezas' } });
  const errores = await abrirEnB(page);
  await crearCampana(page, `Captura celular ${SUF}`);
  await page.locator('#cvPzActualizar').click();
  await expect(page.locator('#cvPzCapturaTxt')).toHaveText('No hay publicaciones de Instagram o TikTok con link para actualizar');
  // el botón y su texto caben en la pantalla (la tabla de piezas tiene su propio scroll, desde S56)
  for (const sel of ['#cvPzActualizar', '#cvPzCapturaTxt']) {
    const caja = await page.locator(sel).boundingBox();
    expect(caja.x + caja.width, sel).toBeLessThanOrEqual(390);
  }
  expect(errores).toEqual([]);
});
