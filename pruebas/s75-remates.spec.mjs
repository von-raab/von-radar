// S75 · Remates de la verificación del 2026-11-10 (docs/slices/S75-remates-de-la-verificacion.md).
//
//   * Home: los KPI "Campañas activas" y "Campañas finalizadas" no cuentan las archivadas en B (A no cambia).
//   * Carga: sin red en el aparato, "Revisa tu conexión"; con red y Supabase sin contestar, "El Radar no está
//     respondiendo…" (ese caso lo prueba s18-login-datos).
//   * Ayuda en el celular: "Atajos y ayuda" y "Tutorial guiado" en el menú Más de B (#bAyuda se oculta bajo 700 px).
//   * Campaña importada: la vista dice en una línea por qué no se edita.
//   * Propuesta descartada: su /p/lista/<token> dice "Esta selección ya no está disponible", sin la selección, y si
//     la descartan con la página abierta, el próximo toque no se guarda y lo dice.
//   * Manual dentro del Radar: /manual.html (docs/manual-del-radar.md convertido en el build), sin scripts, noindex
//     y sin violar la CSP de producción (contra su propio vite preview de dist/, como s22-csp); el "?" lo enlaza.
// Todo sintético: lo que se crea lleva un nombre único por corrida.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { preview } from 'vite';
import { abrirRadar, enRadar, bloquearRedExterna, ponerSesion } from './radar.mjs';
import { escribirBase, leerBase, sesionDe, supabaseLocal } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));

// Suma a la memoria (no a la base) una campaña activa y una finalizada, archivadas, y repinta el Home. Todo en una
// sola evaluación, sin esperas: un cambio en vivo de otro test no se cuela entre el antes y el después.
const kpisAntesYDespues = page => enRadar(page, () => {
  const leer = () => ['Campañas activas', 'Campañas finalizadas'].map(l => Number([...document.querySelectorAll('#hKpis .hk')]
    .find(el => el.textContent.includes(l)).querySelector('b').textContent.replace(/\D/g, '')));
  pintarHome();
  const antes = leer();
  M.campanas.push(
    { nombre: 'S75 archivada activa', tipo: 'campana', desde: '2026-01-01', hasta: '2099-01-01',
      archivada_en: '2026-11-01T00:00:00Z' },
    { nombre: 'S75 archivada terminada', tipo: 'campana', desde: '2020-01-01', hasta: '2020-02-01',
      archivada_en: '2026-11-01T00:00:00Z' });
  pintarHome();
  const despues = leer();
  M.campanas.splice(-2);
  pintarHome();
  return { antes, despues };
});

test('75.3 · en B, los KPI de campañas del Home no cuentan las archivadas', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const { antes, despues } = await kpisAntesYDespues(page);
  expect(despues).toEqual(antes);
  expect(errores).toEqual([]);
});

test('75.3 · en A, los KPI siguen contando todas (A no cambia)', async ({ page }) => {
  const errores = await abrirRadar(page);
  const { antes, despues } = await kpisAntesYDespues(page);
  expect(despues).toEqual(antes.map(n => n + 1));
  expect(errores).toEqual([]);
});

test('75.4 · si el aparato no tiene red, la carga dice "Revisa tu conexión"', async ({ page }) => {
  const errores = [];
  await ponerSesion(page);
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  // el aparato se queda sin red justo cuando se piden los contactos
  await page.route('**/rest/v1/contactos*', async (route) => {
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
    return route.abort('internetdisconnected');
  });
  await page.goto('/');
  await expect(page.locator('#accReintentar')).toBeVisible({ timeout: 14000 });
  await expect(page.locator('#accCargaSub')).toContainText('Revisa tu conexión');
  await expect(page.locator('#accCargaSub')).not.toContainText('no está respondiendo');
  expect(errores).toEqual([]);
});

test.describe('75.5 · en el celular (390 px, táctil)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('B: "Atajos y ayuda" y el tutorial están en el menú Más', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page);
    await expect(page.locator('#bAyuda')).toBeHidden();
    await page.tap('#navMas');
    await expect(page.locator('#bAyudaM')).toBeVisible();
    await expect(page.locator('#bTutM')).toBeVisible();
    await page.tap('#bAyudaM');
    await expect(page.locator('#ayuda')).toBeVisible();
    await expect(page.locator('#menuMas')).not.toHaveClass(/\bon\b/);
    await expect(page.locator('#ayuda [data-manual]')).toBeVisible();
    await page.tap('#ayudaTutorial');
    await expect(page.locator('#ayuda')).toBeHidden();
    await expect(page.locator('#tutw.on #tutCard .eyebrow')).toHaveText(/^Paso 1 de \d$/);
    expect(errores).toEqual([]);
  });
});

test('75.5 · A: el menú Más no trae "Atajos y ayuda"', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navMas');
  await expect(page.locator('#bTutM')).toBeVisible();
  await expect(page.locator('#bAyudaM')).toBeHidden();
  expect(errores).toEqual([]);
});

test('75.6 · el "?" de B enlaza /manual.html, que trae el manual entero', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#bAyuda');
  const enlace = page.locator('#ayuda a[data-manual]');
  await expect(enlace).toHaveAttribute('href', '/manual.html');
  await expect(enlace).toHaveAttribute('target', '_blank');
  const [manual] = await Promise.all([page.context().waitForEvent('page'), enlace.click()]);
  await manual.waitForLoadState();
  expect(new URL(manual.url()).pathname).toBe('/manual.html');
  await expect(manual.locator('h1')).toHaveText('Manual del Radar');
  await expect(manual.locator('main h2')).toHaveCount(12);
  await expect(manual.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(manual.locator('script')).toHaveCount(0);
  await expect(manual.locator('a.man-volver')).toHaveAttribute('href', '/');
  expect(errores).toEqual([]);
});

test.describe('75.6 · /manual.html con la CSP de producción', () => {
  let servidor;
  let base;
  test.beforeAll(async () => {
    servidor = await preview({ root: path.resolve(import.meta.dirname, '..'), logLevel: 'silent',
      preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    base = servidor.resolvedUrls.local[0].replace(/\/$/, '');
  });
  test.afterAll(() => servidor?.close());

  test('carga sin violaciones ni errores, con noindex (no-cache lo prueba cabeceras-vercel.test.js)', async ({ page }) => {
    const errores = [];
    await bloquearRedExterna(page, errores);
    page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
    page.on('pageerror', (e) => errores.push(String(e)));
    await page.addInitScript(() => {
      window.__violaciones = [];
      document.addEventListener('securitypolicyviolation',
        (e) => window.__violaciones.push(`${e.effectiveDirective} ${e.blockedURI}`), true);
    });
    const resp = await page.goto(`${base}/manual.html`);
    expect(resp.status()).toBe(200);
    expect(resp.headers()['content-security-policy']).toBeTruthy();
    expect(resp.headers()['x-robots-tag']).toMatch(/noindex/);
    await expect(page.locator('main h2')).toHaveCount(12);
    // el CSS del manual cargó (la columna de lectura no ocupa toda la pantalla)
    expect(await page.locator('main').evaluate(m => getComputedStyle(m).maxWidth)).toBe('760px');
    expect(await page.evaluate(() => window.__violaciones)).toEqual([]);
    expect(errores).toEqual([]);
  });
});

test('75.8 · B: una campaña importada explica por qué no se edita; una del Radar no', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const importada = await enRadar(page, () => todasCampanas().find(c => c.origen !== 'radar' && c.tipo !== 'pool_scouting')?.id);
  expect(importada, 'el fixture sintético trae campañas importadas').toBeTruthy();
  await enRadar(page, id => abrirCampanaVista(id), importada);
  await expect(page.locator('#cvEditar')).toHaveCount(0);
  await expect(page.locator('#cvImportada')).toHaveText('Viene del export de Lefty: se actualiza al importar.');

  // una armada en el Radar (en memoria, sin tocar la base) sí se edita y no trae la línea
  await enRadar(page, () => {
    cpsLeer().push({ id: 'S75-RADAR', nombre: 'S75 del Radar', tipo: 'campana', desde: '2026-12-01', hasta: '2026-12-20' });
    return abrirCampanaVista('S75-RADAR');
  });
  await expect(page.locator('#cvEditar')).toBeVisible();
  await expect(page.locator('#cvImportada')).toHaveCount(0);
  await enRadar(page, () => { cpsLeer().splice(cpsLeer().findIndex(c => c.id === 'S75-RADAR'), 1); });
  expect(errores).toEqual([]);
});

// ---------- 75.10 · la lista de una propuesta descartada ----------
const SELECCION = ['ig:sintetica_01', 'ig:sintetica_02'];
const crearPropuesta = async () => {
  const { status, filas } = await escribirBase('propuestas', { cuerpo: {
    nombre: `Prueba S75 ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, estado: 'enviada',
    seleccion: SELECCION, brief: { cli: 'Cliente Ficticio S75' } } });
  expect(status).toBe(201);
  return filas[0].id;
};
const descartar = async id => {
  const r = await escribirBase(`propuestas?id=eq.${id}&select=id`, { metodo: 'PATCH', cuerpo: { estado: 'descartada' } });
  expect(r.status).toBe(200);
};
const crearEnlace = async propuestaId => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/rest/v1/rpc/crear_enlace_publico`, { method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json', Authorization: `Bearer ${sesionDe('equipo').access_token}` },
    body: JSON.stringify({ p_tipo: 'lista', p_propuesta_id: propuestaId }) });
  expect(r.status).toBe(200);
  return (await r.json()).token;
};
const abrirLista = async (page, token) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', e => errores.push(String(e)));
  await page.goto(`/p/lista/${token}`);
  await expect(page.locator('#pub')).not.toHaveAttribute('data-estado', 'cargando');
  return errores;
};

test.describe('75.10 · la lista de una propuesta descartada (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('abierta después de descartar: "Esta selección ya no está disponible", sin la selección', async ({ page }) => {
    const pid = await crearPropuesta();
    try {
      const token = await crearEnlace(pid);
      await descartar(pid);
      const errores = await abrirLista(page, token);
      await expect(page.locator('#pub')).toHaveAttribute('data-estado', 'no_disponible');
      await expect(page.locator('#pub h1')).toHaveText('Esta selección ya no está disponible');
      await expect(page.locator('.pl-tarjeta')).toHaveCount(0);
      await expect(page.locator('#pub')).not.toContainText('Cliente Ficticio S75');
      await expect(page.locator('#pub')).not.toContainText('sintetica_01');
      expect(errores).toEqual([]);
    } finally { await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' }); }
  });

  test('descartada con la página abierta: el próximo toque no se guarda y la página lo dice', async ({ page }) => {
    const pid = await crearPropuesta();
    try {
      const token = await crearEnlace(pid);
      const errores = await abrirLista(page, token);
      await expect(page.locator('.pl-tarjeta')).toHaveCount(2);
      await descartar(pid);
      await page.locator('.pl-tarjeta[data-creador="ig:sintetica_01"] [data-decision="si"]').click();
      await expect(page.locator('#plBloqueo')).toContainText('Esta selección ya no está disponible');
      await expect(page.locator('.pl-tarjeta[data-creador="ig:sintetica_02"] [data-decision="no"]')).toBeDisabled();
      await expect(page.locator('[data-pl="confirmar"]')).toHaveCount(0);
      expect(await leerBase(`respuestas_cliente?select=id&propuesta_id=eq.${pid}`)).toEqual([]);
      expect(errores).toEqual([]);
    } finally { await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' }); }
  });
});
