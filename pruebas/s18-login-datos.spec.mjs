// S18 — Login con email y contraseña y capa datos/ (docs/slices/S18-login-y-capa-datos.md).
// Corre contra el Supabase local de la CI, con los usuarios sintéticos del seed. Los tests miran
// conteos, estados y nombres de tablas: nunca imprimen filas.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { abrirRadar, bloquearRedExterna, enRadar, ponerSesion } from './radar.mjs';
import { crearFixture } from '../importador/fixtures/sintetico.js';
import { CLAVE_SEMILLA, CLAVE_SESION, USUARIOS, leerBase, sesionDe, supabaseLocal } from './sesiones.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');

// Abre la página sin sesión y anota las peticiones a la Data API (los datos) y los errores.
const abrirSinSesion = async (page) => {
  const errores = [];
  const datos = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  page.on('console', (msg) => { if (msg.type() === 'error') errores.push(msg.text()); });
  page.on('response', (r) => { if (r.url().includes('/rest/v1/')) datos.push(r); });
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  await page.goto('/');
  return { errores, datos };
};
const entrarPorPantalla = async (page, email, clave = CLAVE_SEMILLA) => {
  await page.fill('#accEmail', email);
  await page.fill('#accClave', clave);
  await page.click('#accEntrarBtn');
};
// Las filas de una respuesta de la Data API: un arreglo, un objeto (maybeSingle) o nada.
const filasDe = async (r) => {
  const cuerpo = await r.json().catch(() => null);
  return Array.isArray(cuerpo) ? cuerpo.length : cuerpo ? 1 : 0;
};

/* ---------- sin sesión ---------- */

test('sin sesión se ve solo la pantalla de entrar y no se pide ningún dato', async ({ page }) => {
  const { errores, datos } = await abrirSinSesion(page);
  await expect(page.locator('#accEntrar')).toBeVisible();
  await expect(page.locator('header')).toBeHidden();
  await expect(page.locator('#vHome')).toBeHidden();
  // un momento más, por si algo se pidiera tarde
  await page.waitForTimeout(500);
  expect(datos.length).toBe(0);
  // el Radar ni siquiera se armó: sin datos no hay main.js ni puente de pruebas
  expect(await page.evaluate(() => typeof window.__radar)).toBe('undefined');
  expect(errores).toEqual([]);
});

test('con la contraseña equivocada no entra, avisa y no pide datos', async ({ page }) => {
  const { errores, datos } = await abrirSinSesion(page);
  await entrarPorPantalla(page, USUARIOS.equipo, 'Equivocada-0000');
  await expect(page.locator('#accEntrarMsg')).toHaveText('El correo o la contraseña no coinciden.');
  await expect(page.locator('#accEntrar')).toBeVisible();
  expect(datos.length).toBe(0);
  // Auth responde 400 a la contraseña equivocada y el navegador lo anota en la consola: es esperado
  expect(errores.filter((e) => !/status of 400/.test(e))).toEqual([]);
});

/* ---------- miembros ---------- */

test('un miembro de equipo entra por la pantalla, ve la app completa y sale', async ({ page }) => {
  const enLaBase = await leerBase('personas?select=id&origen=eq.import', { contar: true });
  const { errores } = await abrirSinSesion(page);
  await entrarPorPantalla(page, USUARIOS.equipo);
  await page.waitForSelector('#hKpis .hk');
  await expect(page.locator('header')).toBeVisible();
  await expect(page.locator('#acceso')).toBeHidden();
  expect(await enRadar(page, () => P.filter(p => !p.manual).length)).toBe(enLaBase);
  // la sesión es persistente: sobrevive a recargar
  await page.reload();
  await page.waitForSelector('#hKpis .hk');

  // Salir (menú Más) cierra la sesión y no deja datos en memoria: vuelve a la pantalla de entrar
  await page.click('#navMas');
  await expect(page.locator('#salirVal')).toHaveText(USUARIOS.equipo);
  await page.click('#bSalir');
  await expect(page.locator('#accEntrar')).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), CLAVE_SESION)).toBeNull();
  expect(await page.evaluate(() => typeof window.__radar)).toBe('undefined');
  expect(errores).toEqual([]);
});

test('al entrar, la barra muestra quién tiene la sesión (usuario, inicial y rol) y abre el menú con Salir', async ({ browser }) => {
  // En el seed los miembros tienen nombre: la insignia muestra el nombre y, si no hubiera, el usuario del correo.
  for (const [rol, usuario, nombre] of [['equipo', USUARIOS.equipo, 'Equipo Ficticio'], ['admin', USUARIOS.admin, 'Admin Ficticio']]) {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const { errores } = await abrirSinSesion(page);
    await entrarPorPantalla(page, usuario);
    await page.waitForSelector('#hKpis .hk');
    await expect(page.locator('#quien')).toBeVisible();
    await expect(page.locator('#quienNom')).toHaveText(nombre);
    await expect(page.locator('#quienIni')).toHaveText(nombre[0]);
    await expect(page.locator('#quienRol')).toHaveText(rol);
    expect(await page.getAttribute('#quien', 'title')).toContain(usuario);
    await page.click('#quien');
    await expect(page.locator('#menuMas')).toHaveClass(/on/);
    await expect(page.locator('#salirVal')).toHaveText(usuario);
    expect(errores).toEqual([]);
    await ctx.close();
  }
});

test('la Auditoría (lee actividad, solo admin) se oculta a equipo y se ve para admin', async ({ browser }) => {
  for (const [rol, visible] of [['equipo', false], ['admin', true]]) {
    const page = await browser.newPage();
    const errores = await abrirRadar(page, { rol });
    await page.click('#navMas');
    await expect(page.locator('#menuMas [data-ir="audit"]')).toBeVisible({ visible });
    expect(await page.evaluate(() => document.body.dataset.rol)).toBe(rol);
    expect(errores).toEqual([]);
    await page.close();
  }
});

/* ---------- sin membresía ---------- */

test('un usuario autenticado sin membresía ve "No tienes acceso" y no recibe ninguna fila', async ({ page }) => {
  const { errores, datos } = await abrirSinSesion(page);
  await entrarPorPantalla(page, USUARIOS.sinacceso);
  await expect(page.locator('#accSinAcceso')).toBeVisible();
  await expect(page.locator('#accSinAccesoQuien')).toHaveText(USUARIOS.sinacceso);
  await expect(page.locator('header')).toBeHidden();
  await page.waitForTimeout(300);
  // solo preguntó por su membresía, y la base no le dio ninguna fila
  const tablas = datos.map((r) => new URL(r.url()).pathname.replace('/rest/v1/', ''));
  expect([...new Set(tablas)]).toEqual(['miembros']);
  for (const r of datos) expect(await filasDe(r)).toBe(0);
  expect(await page.evaluate(() => typeof window.__radar)).toBe('undefined');
  // y aunque pidiera los datos directo a la Data API con su sesión, la RLS no le da nada
  for (const tabla of ['personas', 'cuentas', 'contactos', 'despachos', 'campanas', 'config_equipo']) {
    expect((await leerBase(`${tabla}?select=*&limit=5`, { rol: 'sinacceso' })).length, tabla).toBe(0);
  }
  // "Salir" lo devuelve a la pantalla de entrar
  await page.click('#accSalirSinAcceso');
  await expect(page.locator('#accEntrar')).toBeVisible();
  expect(errores).toEqual([]);
});

/* ---------- la carga ---------- */

test('si la red falla a mitad de la carga: mensaje, "Reintentar" y nada a medias', async ({ page }) => {
  const errores = [];
  await ponerSesion(page);
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  // las personas llegan, los contactos no
  await page.route('**/rest/v1/contactos*', (route) => route.abort('internetdisconnected'));
  await page.goto('/');

  // supabase-js reintenta solo un GET que falla por la red (1 + 2 + 4 s) antes de rendirse
  await expect(page.locator('#accReintentar')).toBeVisible({ timeout: 14000 });
  await expect(page.locator('#accCargaMsg')).toHaveText('No se pudieron cargar los datos');
  await expect(page.locator('#accCargaSub')).toContainText('No pudimos conectar con la base');
  await expect(page.locator('header')).toBeHidden();
  expect(await page.evaluate(() => typeof window.__radar)).toBe('undefined');

  // vuelve la red: "Reintentar" carga todo y abre el Radar
  await page.unroute('**/rest/v1/contactos*');
  await page.click('#accReintentar');
  await page.waitForSelector('#hKpis .hk');
  expect(await enRadar(page, () => P.filter(p => !p.manual).length)).toBe(await leerBase('personas?select=id&origen=eq.import', { contar: true }));
  // sin errores no manejados (el navegador sí anota en la consola la petición cortada: es la falla simulada)
  expect(errores).toEqual([]);
});

test('si la base no responde en 15 s, la carga se corta con su mensaje y "Reintentar"', async ({ page }) => {
  const errores = [];
  await page.clock.install();
  await ponerSesion(page);
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  // las personas nunca responden
  await page.route('**/rest/v1/personas*', () => {});
  await page.goto('/');
  await expect(page.locator('#accCargaSub')).toContainText('filas');
  await page.clock.runFor(16000);
  await expect(page.locator('#accCargaSub')).toHaveText('La base tardó más de 15 segundos en responder.');
  await expect(page.locator('#accReintentar')).toBeVisible();
  await expect(page.locator('header')).toBeHidden();
  expect(errores).toEqual([]);
});

/* ---------- la contraseña ---------- */

test('"¿Olvidaste tu contraseña?" pide el correo de restablecimiento a Supabase', async ({ page }) => {
  const { errores } = await abrirSinSesion(page);
  let pedido = null;
  await page.route('**/auth/v1/recover*', async (route) => {
    const req = route.request();
    pedido = { email: req.postDataJSON()?.email, vuelve: new URL(req.url()).searchParams.get('redirect_to') };
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.fill('#accEmail', USUARIOS.equipo);
  await page.click('#accIrOlvido');
  await expect(page.locator('#accOlvidoEmail')).toHaveValue(USUARIOS.equipo);
  await page.click('#accOlvidoBtn');
  await expect(page.locator('#accOlvidoMsg')).toContainText('te llegará un enlace');
  expect(pedido).toEqual({ email: USUARIOS.equipo, vuelve: new URL(page.url()).origin + '/' });
  await page.click('#accVolver');
  await expect(page.locator('#accEntrar')).toBeVisible();
  expect(errores).toEqual([]);
});

test('el enlace de recuperación pide una contraseña nueva con la política y después entra', async ({ page }) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  // No se cambia de verdad la contraseña del seed: la respuesta de Auth se simula.
  let nueva = null;
  await page.route('**/auth/v1/user', async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    nueva = route.request().postDataJSON()?.password;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sesionDe('equipo').user) });
  });
  // El enlace del correo vuelve con la sesión de recuperación en el hash (flujo implícito).
  const s = sesionDe('equipo');
  await page.goto(`/#access_token=${s.access_token}&expires_at=${s.expires_at}&expires_in=3600`
    + `&refresh_token=${s.refresh_token}&token_type=bearer&type=recovery`);
  await expect(page.locator('#accNueva')).toBeVisible();

  await page.fill('#accNuevaClave', 'corta1A');
  await page.fill('#accNuevaRepite', 'corta1A');
  await page.click('#accNuevaBtn');
  await expect(page.locator('#accNuevaMsg')).toContainText('10 caracteres como mínimo');
  await page.fill('#accNuevaClave', 'sinmayusculas123');
  await page.fill('#accNuevaRepite', 'sinmayusculas123');
  await page.click('#accNuevaBtn');
  await expect(page.locator('#accNuevaMsg')).toContainText('una mayúscula');
  expect(nueva).toBeNull();

  await page.fill('#accNuevaClave', 'Nueva-Clave-2026');
  await page.fill('#accNuevaRepite', 'Nueva-Clave-2026');
  await page.click('#accNuevaBtn');
  await page.waitForSelector('#hKpis .hk');
  expect(nueva).toBe('Nueva-Clave-2026');
  expect(new URL(page.url()).hash).toBe('');
  expect(errores).toEqual([]);
});

/* ---------- claves y bundle ---------- */

test('ni el código ni lo que se publica traen claves secretas ni datos del JSON', () => {
  // grep -r "service_role\|SUPABASE_SECRET" src → 0
  const fuentes = readdirSync(path.join(RAIZ, 'src'), { recursive: true }).filter((f) => f.endsWith('.js'));
  const conSecreto = fuentes.filter((f) => /service_role|SUPABASE_SECRET/.test(readFileSync(path.join(RAIZ, 'src', f), 'utf8')));
  expect(conSecreto).toEqual([]);

  // dist/ (lo que publica Vercel) y dist-test/: sin claves secretas y sin ids reales del JSON. Se comparan
  // booleanos para que, si falla, el log no muestre ningún id.
  // Desde S23 no hay datos reales en el repo: se usan los ids del fixture sintético, que la CI carga a la base.
  const datos = crearFixture();
  const ids = datos.personas.slice(0, 20).map((p) => String(p.id)).filter((id) => id.length > 6);
  expect(ids.length).toBeGreaterThan(5);
  // en la CI, la clave secreta del Supabase local (la usa el importador) está en el entorno del build
  const secreta = process.env.SUPABASE_SECRET_KEY || '';
  for (const dir of ['dist', 'dist-test']) {
    const archivos = readdirSync(path.join(RAIZ, dir), { recursive: true }).filter((f) => /\.(html|js|css)$/.test(f));
    expect(archivos.length).toBeGreaterThan(1);
    for (const f of archivos) {
      const texto = readFileSync(path.join(RAIZ, dir, f), 'utf8');
      // supabase-js menciona "service_role" y "sb_secret_" en sus avisos; lo que no puede estar es una clave
      expect(/sb_secret_[A-Za-z0-9_-]{8,}/.test(texto), `${dir}/${f} trae una clave sb_secret_`).toBe(false);
      if (secreta) expect(texto.includes(secreta), `${dir}/${f} trae la clave secreta del Supabase local`).toBe(false);
      expect(ids.some((id) => texto.includes(id)), `${dir}/${f} trae ids del JSON de datos`).toBe(false);
    }
  }
  // y la publishable sí está: es la que usa el navegador
  const { clave } = supabaseLocal();
  expect(readdirSync(path.join(RAIZ, 'dist', 'assets')).some((f) =>
    readFileSync(path.join(RAIZ, 'dist', 'assets', f), 'utf8').includes(clave))).toBe(true);
});
