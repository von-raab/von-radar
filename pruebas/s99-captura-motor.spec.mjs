// S99 · Captura automática: "Actualizar cifras" en Publicaciones de una campaña (solo en B). Sin APIFY_TOKEN (como en la
// CI: la función `captura` del Supabase local responde `configurado: false`) el Radar se ve exactamente como antes; con
// la función simulada por page.route respondiendo `configurado: true` y encendida, aparece el botón. Nada llama a Apify:
// la función simulada nunca sale del navegador. Nombres sintéticos con un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, crearCampanaEnB, SUF } from './radar.mjs';
import { ENCENDIDA, simularCaptura } from './captura-falsa.mjs';


/** La función `captura` de mentira; `actualizar` responde por defecto "muy seguido". Anota cada pedido. */
const simular = (page, { estado, actualizar = { ok: false, motivo: 'muy_seguido', vuelve: new Date(Date.now() + 3600e3).toISOString() } }) =>
  simularCaptura(page, { estado, actualizar });

/** Crea en B una campaña con un creador y deja abierta su vista. */
const crearCampana = async (page, nombre) => (await crearCampanaEnB(page, { nombre, cliente: 'Cliente S99' })).cod;

test('sin APIFY_TOKEN (la función del Supabase local) Publicaciones se ve como antes: no hay "Actualizar cifras"', async ({ page }) => {
  const errores = await abrirRadar(page);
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
  const errores = await abrirRadar(page);
  await crearCampana(page, `Captura no configurada ${SUF}`);
  await expect.poll(() => pedidos.filter(p => p.accion === 'estado').length).toBeGreaterThan(0);
  await expect(page.locator('#cvPzActualizar')).toHaveCount(0);
  await expect(page.locator('#cvCsvNota')).toContainText('Las cifras se escriben a mano');
  expect(pedidos.every(p => p.accion === 'estado')).toBe(true);
  expect(errores).toEqual([]);
});

test('configurada y encendida: aparece "Actualizar cifras"; "muy seguido" dice desde qué hora', async ({ page }) => {
  const pedidos = await simular(page, { estado: ENCENDIDA });
  const errores = await abrirRadar(page);
  const cod = await crearCampana(page, `Captura encendida ${SUF}`);
  const boton = page.locator('#cvPzActualizar');
  await expect(boton).toHaveText('Actualizar cifras');
  await expect(page.locator('#cvCsvNota')).not.toContainText('Las cifras se escriben a mano');
  await boton.click();
  await expect(page.locator('#cvPzCapturaTxt')).toHaveText(/^Ya se pidieron hace menos de 6 h; vuelve (mañana )?a las \d\d:\d\d$/);
  await expect(boton).toBeEnabled();
  expect(pedidos.filter(p => p.accion === 'actualizar')).toEqual([{ accion: 'actualizar', campana_id: cod }]);
  expect(errores).toEqual([]);
});

test('en el celular (390 px) el botón y su texto caben en la pantalla', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await simular(page, { estado: ENCENDIDA, actualizar: { ok: false, motivo: 'sin_piezas' } });
  const errores = await abrirRadar(page);
  await crearCampana(page, `Captura celular ${SUF}`);
  await page.locator('#cvPzActualizar').click();
  await expect(page.locator('#cvPzCapturaTxt')).toHaveText('No hay publicaciones de Instagram o TikTok con link para actualizar');
  // el botón y su texto caben en la pantalla (la tabla de piezas tiene su propio scroll, desde S56); con la suite en
  // paralelo un cambio en vivo puede repintar justo al medir (boundingBox da null): se mide cuando hay caja
  for (const sel of ['#cvPzActualizar', '#cvPzCapturaTxt']) {
    await expect.poll(async () => { const c = await page.locator(sel).boundingBox(); return c && c.x + c.width; }, { message: sel })
      .toBeLessThanOrEqual(390);
  }
  expect(errores).toEqual([]);
});
