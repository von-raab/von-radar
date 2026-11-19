// S20 — Actividad por usuario y configuración del equipo. Ver docs/slices/S20-actividad-auditoria.md.
//
// La base es compartida por todos los tests de la corrida (ver "Cómo probar" en CLAUDE.md):
// - la actividad se cuenta con un usuario que solo usa el test 20.1 (`actividad`, del seed), y contra lo que ya
//   tenía antes de empezar;
// - acá nada escribe config_equipo (fila única): el saneo y lo que se guarda se prueban con la configuración cambiada
//   o contestada en el camino (page.route). El test que sí la guarda está en s20-config-compartida.spec.mjs.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase, idDe } from './sesiones.mjs';

const unico = base => `${base} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const nf = n => n.toLocaleString('es-CL');
const cifra = (page, texto) => page.locator('#audCifras .cf', { hasText: texto }).locator('b');
const enDias = n => { const d = new Date(Date.now() + n * 864e5); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

test('20.1 · tres fichas, dos búsquedas y una campaña de una persona: el admin las ve en Auditoría', async ({ browser }) => {
  const quien = idDe('actividad');
  const contar = tipo => leerBase(`actividad?select=id&user_id=eq.${quien}&tipo=eq.${tipo}`, { rol: 'admin', contar: true });
  const antes = { ficha: await contar('ficha'), busqueda: await contar('busqueda'), campana: await contar('campana') };

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errores = await abrirRadar(page, { rol: 'actividad' });
  await enRadar(page, () => irA('busca'));
  await page.locator('#q').pressSequentially('ana', { delay: 30 });
  await page.locator('#q').blur();
  await page.locator('#q').fill('');
  await page.locator('#q').pressSequentially('bruno', { delay: 30 });
  await page.locator('#q').blur();
  await enRadar(page, () => irA('camp'));
  await page.fill('#cNom', unico('Campaña de actividad'));
  await page.fill('#cCli', 'Cliente de prueba');
  await page.fill('#cHasta', enDias(30));   // S36: el brief pide la fecha de término
  await enRadar(page, () => { SEL.set(P[0].id, 1); SEL.set(P[1].id, 1); });
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');   // S38: se abre la vista de la campaña
  await enRadar(page, () => P.slice(0, 3).forEach(p => abrir(p.id)));
  expect(await enRadar(page, () => actividadDeSesion())).toMatchObject({ ficha: 3, busqueda: 2, campana: 1 });
  await enRadar(page, () => guardadosPendientes());
  expect(await enRadar(page, () => vaciarActividad())).toBe(true);
  expect(errores).toEqual([]);
  await ctx.close();

  const admin = await browser.newContext();
  const pa = await admin.newPage();
  const erroresAdmin = await abrirRadar(pa, { rol: 'admin' });
  await enRadar(pa, () => irA('audit'));
  await pa.selectOption('#audPeriodo', 'todo');
  await pa.selectOption('#audQuien', quien);
  await expect(pa.locator('#audCifras')).toHaveAttribute('data-quien', quien);
  await expect(cifra(pa, 'plantillas abiertas')).toHaveText(nf(antes.ficha + 3));
  await expect(cifra(pa, 'búsquedas')).toHaveText(nf(antes.busqueda + 2));
  await expect(cifra(pa, 'campañas creadas')).toHaveText(nf(antes.campana + 1));
  // Lo escrito en la búsqueda nunca se guarda: solo el tipo del evento.
  const busquedas = await leerBase(`actividad?select=detalle&user_id=eq.${quien}&tipo=eq.busqueda`, { rol: 'admin' });
  expect(busquedas.every(f => JSON.stringify(f.detalle) === '{}')).toBe(true);
  expect(erroresAdmin).toEqual([]);
  await admin.close();
});

test('20.1 · un miembro equipo no ve Auditoría ni puede leer la actividad', async ({ page }) => {
  const errores = await abrirRadar(page);
  await expect(page.locator('[data-ir="audit"]')).toBeHidden();
  expect(await leerBase('actividad?select=id&limit=1')).toEqual([]);
  expect(errores).toEqual([]);
});

test('20.2 · la cola no pierde eventos al ocultar la pestaña: los manda sin esperar los 30 s', async ({ page }) => {
  const errores = await abrirRadar(page);
  const marca = unico('prueba').replace(/\s/g, '-');
  await enRadar(page, m => { registrar('ficha', { persona_id: m }); registrar('ficha', { persona_id: m }); }, marca);
  const enBase = () => leerBase(`actividad?select=id&detalle->>persona_id=eq.${encodeURIComponent(marca)}`, { rol: 'admin', contar: true });
  expect(await enBase()).toBe(0);
  await enRadar(page, () => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(enBase, { timeout: 10000 }).toBe(2);
  expect(errores).toEqual([]);
});

test('20.2 · el tiempo con la pestaña visible se registra; de fondo no corre', async ({ page }) => {
  await page.clock.install();
  const errores = await abrirRadar(page);
  const fingir = v => enRadar(page, e => { Object.defineProperty(document, 'visibilityState', { value: e, configurable: true }); }, v);
  const tiempo = () => enRadar(page, () => actividadTiempo());
  const antes = await tiempo();
  await fingir('hidden');
  await page.clock.runFor(31000);
  expect(await tiempo()).toBe(antes);
  await fingir('visible');
  await page.clock.runFor(31000);
  expect(await tiempo()).toBe(antes + 30);
  expect(errores).toEqual([]);
});

test('20.3 · un miembro equipo no puede guardar la configuración: ni en la pantalla ni en la base', async ({ page }) => {
  const errores = await abrirRadar(page);
  // S79: Ajustes es de admin: al equipo irA lo deja en el Home, sin los botones de guardar
  await enRadar(page, () => irA('cfg'));
  await expect(page.locator('#vHome')).toBeVisible();
  await expect(page.locator('#vCfg')).toBeHidden();
  await expect(page.locator('#cfgSave, #cfgReset, #formSave, #formReset')).toHaveCount(0);
  await expect(page.locator('#hNotiAdd')).toBeHidden();

  const [antes] = await leerBase('config_equipo?select=cfg,version', { rol: 'admin' });
  const r = await escribirBase('config_equipo?id=eq.true', { metodo: 'PATCH', cuerpo: { cfg: { costo_producto: 1 } } });
  expect(r.filas ?? []).toEqual([]);
  expect(await leerBase('config_equipo?select=cfg,version', { rol: 'admin' })).toEqual([antes]);
  expect(errores).toEqual([]);
});

// «Un admin guarda y otro usuario la ve al recargar» está en s20-config-compartida.spec.mjs: cambia la fila única de
// config_equipo, así que corre sola, después de todos los demás (playwright.config.mjs).

// La configuración llega con un valor fuera de rango (como el del parser viejo que convertía 48,4867 en 484.867).
const conConfigFueraDeRango = page => page.route(/\/rest\/v1\/config_equipo/, async route => {
  if (route.request().method() !== 'GET') return route.fallback();
  const r = await route.fetch();
  const filas = await r.json();
  filas.forEach(f => { f.cfg = { ...(f.cfg || {}), er_tope: 99 }; });
  return route.fulfill({ response: r, json: filas });
});
// Anota los guardados de config_equipo y los contesta sin tocar la base.
const espiarGuardados = page => {
  const guardados = [];
  page.route(/\/rest\/v1\/config_equipo/, route => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    guardados.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ version: 999 }]) });
  });
  return guardados;
};

test('20.4 · un valor fuera de rango se sanea en memoria y un miembro equipo no intenta guardarlo', async ({ page }) => {
  const guardados = espiarGuardados(page);
  await conConfigFueraDeRango(page);
  const errores = await abrirRadar(page);
  expect(await enRadar(page, () => [CFG.er_tope, CFG_DEF.er_tope])).toEqual([0.25, 0.25]);
  await page.waitForTimeout(500);
  expect(guardados).toEqual([]);
  expect(errores).toEqual([]);
});

test('20.4 · un admin sí guarda la corrección', async ({ page }) => {
  const guardados = espiarGuardados(page);
  await conConfigFueraDeRango(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  expect(await enRadar(page, () => CFG.er_tope)).toBe(0.25);
  await expect.poll(() => guardados.length).toBe(1);
  expect(guardados[0].cfg).not.toHaveProperty('er_tope');
  expect(errores).toEqual([]);
});

test('20.3 · guardar manda solo lo que se cambió, no los valores medidos redondeados por la pantalla', async ({ page }) => {
  const guardados = espiarGuardados(page);
  // Un valor medido con más decimales de los que muestra el campo (como los reales: 48,4867…, 23,4567…%).
  await page.route(/\/rest\/v1\/config_equipo/, async route => {
    if (route.request().method() !== 'GET') return route.fallback();
    const r = await route.fetch();
    const filas = await r.json();
    filas.forEach(f => { f.bench = { ...(f.bench || {}), imp_seg_INSTA: 0.234567891, emv_imp: 48.486712345 }; });
    return route.fulfill({ response: r, json: filas });
  });
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, () => irA('cfg'));
  await page.fill('#cfg_costo_producto', '12345');
  await page.click('#cfgSave');
  await expect.poll(() => guardados.length).toBe(1);
  expect(guardados[0]).toEqual({ cfg: { costo_producto: 12345 } });
  expect(errores).toEqual([]);
});
