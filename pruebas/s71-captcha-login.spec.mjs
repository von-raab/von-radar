// S71 · CAPTCHA en el login (Cloudflare Turnstile). Ver docs/slices/S71-captcha-login.md.
//
// Dos modos, como el build:
//  - Sin VITE_TURNSTILE_SITE_KEY (el dist/ de siempre, el que arma la CI): el login es el de antes, el build no
//    nombra a Cloudflare ni en el código ni en la CSP de vite preview, y no se pide nada a Cloudflare.
//  - Con la clave de prueba "always passes" de Cloudflare: este archivo arma su propio build de producción con esa
//    clave y lo sirve con vite preview y la CSP de producción en modo enforce (como s22-csp). El script de Turnstile
//    lo responde simularTurnstile (radar.mjs): los E2E no salen a internet, y el Supabase local de la CI no tiene el
//    CAPTCHA encendido, así que acá se prueba que el widget aparece dentro del formulario, que el token viaja en
//    signInWithPassword (gotrue_meta_security.captcha_token) y que se entra, sin violaciones de la CSP. Que Auth
//    rechace un login sin token se prueba solo en el proyecto real, al activarlo (docs/despliegue.md).
import { test, expect } from '@playwright/test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build, loadEnv, preview } from 'vite';
import { bloquearRedExterna, ponerSesion, simularTurnstile, TOKEN_TURNSTILE } from './radar.mjs';
import { CLAVE_SEMILLA, USUARIOS, supabaseLocal } from './sesiones.mjs';
import { cabecerasDePreview, leerVercel } from '../scripts/cabeceras-vercel.js';

const RAIZ = path.resolve(import.meta.dirname, '..');
const CLAVE_PRUEBA = '1x00000000000000000000AA';   // Cloudflare: "always passes" (visible)
const SIN_CARGAR = 'No se pudo cargar la verificación. Recarga la página.';
const claveDelBuild = () => process.env.VITE_TURNSTILE_SITE_KEY || loadEnv('production', RAIZ, 'VITE_').VITE_TURNSTILE_SITE_KEY || '';

const vigilar = async (page) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.addInitScript(() => {
    window.__violaciones = [];
    document.addEventListener('securitypolicyviolation',
      (e) => window.__violaciones.push(`${e.effectiveDirective} ${e.blockedURI}`), true);
    localStorage.setItem('radar_intro_modo', 'nunca');
  });
  return { errores, violaciones: () => page.evaluate(() => window.__violaciones) };
};

// Los pedidos de login (signInWithPassword) con su cuerpo, y todo lo que se le pidió a Cloudflare.
const anotarPedidos = (page) => {
  const logins = [], cloudflare = [];
  page.on('request', (r) => {
    if (r.url().includes('/auth/v1/token?grant_type=password')) logins.push(r.postDataJSON());
    if (r.url().startsWith('https://challenges.cloudflare.com/')) cloudflare.push(r.url());
  });
  return { logins, cloudflare };
};

const servir = async (outDir, headers) => {
  const s = await preview({ root: RAIZ, logLevel: 'silent', build: { outDir },
    preview: { host: '127.0.0.1', port: 0, strictPort: true, headers } });
  return { servidor: s, base: s.resolvedUrls.local[0].replace(/\/$/, '') };
};

test.describe('sin VITE_TURNSTILE_SITE_KEY (el build de siempre)', () => {
  test.skip(!!claveDelBuild(), 'dist/ se armó con la clave del sitio');
  let srv;
  test.beforeAll(async () => { srv = await servir(path.join(RAIZ, 'dist')); });
  test.afterAll(() => srv?.servidor.close());

  test('71.1 · el build y la CSP no nombran a Cloudflare, y el login es el de siempre', async ({ page, request }) => {
    // ni el script ni el dominio de Turnstile (los comentarios sí lo nombran: el build no minifica)
    const archivos = readdirSync(path.join(RAIZ, 'dist'), { recursive: true }).filter((f) => /\.(js|html|css)$/.test(f));
    for (const f of archivos) {
      expect(readFileSync(path.join(RAIZ, 'dist', f), 'utf8'), f).not.toMatch(/challenges\.cloudflare\.com|turnstile\/v0/);
    }
    const csp = (await request.get(srv.base + '/')).headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).not.toContain('cloudflare');

    const { errores, violaciones } = await vigilar(page);
    const { logins, cloudflare } = anotarPedidos(page);
    await page.goto(srv.base + '/');
    await expect(page.locator('#accEntrar')).toBeVisible();
    await expect(page.locator('#accCaptcha')).toBeHidden();
    await page.fill('#accEmail', USUARIOS.equipo);
    await page.fill('#accClave', CLAVE_SEMILLA);
    await page.click('#accEntrarBtn');
    await page.waitForSelector('#hKpis .hk');
    expect(logins).toHaveLength(1);
    expect(logins[0].gotrue_meta_security?.captcha_token).toBeUndefined();
    expect(cloudflare).toEqual([]);
    expect(await violaciones()).toEqual([]);
    expect(errores).toEqual([]);
  });
});

test.describe('con la clave de prueba de Turnstile', () => {
  test.describe.configure({ mode: 'serial', timeout: 180000 });
  let carpeta, srv;
  test.beforeAll(async () => {
    carpeta = mkdtempSync(path.join(tmpdir(), 'radar-s71-'));
    const antes = process.env.VITE_TURNSTILE_SITE_KEY;
    process.env.VITE_TURNSTILE_SITE_KEY = CLAVE_PRUEBA;
    try {
      await build({ root: RAIZ, mode: 'production', logLevel: 'silent', build: { outDir: carpeta, emptyOutDir: true } });
    } finally {
      if (antes === undefined) delete process.env.VITE_TURNSTILE_SITE_KEY; else process.env.VITE_TURNSTILE_SITE_KEY = antes;
    }
    srv = await servir(carpeta, cabecerasDePreview(leerVercel(), supabaseLocal().url, CLAVE_PRUEBA));
  });
  test.afterAll(() => { srv?.servidor.close(); if (carpeta) rmSync(carpeta, { recursive: true, force: true }); });

  test('71.2 · el widget aparece en el formulario, el token viaja en signInWithPassword y se entra, sin violaciones', async ({ page, request }) => {
    const csp = (await request.get(srv.base + '/')).headers()['content-security-policy'];
    expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com");
    expect(csp).toContain('frame-src https://challenges.cloudflare.com');

    const { errores, violaciones } = await vigilar(page);
    await simularTurnstile(page);
    const { logins } = anotarPedidos(page);
    await page.goto(srv.base + '/');
    await expect(page.locator('#accEntrar')).toBeVisible();
    const widget = page.locator('#accEntrar #accCaptcha iframe');
    await expect(widget).toBeVisible();
    expect(await page.evaluate(() => window.__turnstile)).toMatchObject({
      script: '?render=explicit', render: [{ sitekey: CLAVE_PRUEBA, language: 'es' }] });

    await page.fill('#accEmail', USUARIOS.equipo);
    await page.fill('#accClave', CLAVE_SEMILLA);
    await page.click('#accEntrarBtn');
    await page.waitForSelector('#hKpis .hk');
    expect(logins).toHaveLength(1);
    expect(logins[0].gotrue_meta_security).toEqual({ captcha_token: TOKEN_TURNSTILE });
    expect(await violaciones()).toEqual([]);
    expect(errores).toEqual([]);
  });

  test('71.3 · si el widget no carga, "Entrar" lo explica y no se intenta el login', async ({ page }) => {
    const errores = [];
    await bloquearRedExterna(page, errores);
    await simularTurnstile(page, { falla: true });
    const { logins } = anotarPedidos(page);
    await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
    await page.goto(srv.base + '/');
    await expect(page.locator('#accEntrarMsg')).toHaveText(SIN_CARGAR);
    await page.fill('#accEmail', USUARIOS.equipo);
    await page.fill('#accClave', CLAVE_SEMILLA);
    await page.click('#accEntrarBtn');
    await expect(page.locator('#accEntrarMsg')).toHaveText(SIN_CARGAR);
    await expect(page.locator('#accEntrar')).toBeVisible();
    expect(logins).toEqual([]);
  });

  test('71.4 · "Cambiar mi contraseña" también pide la verificación y manda su token al revisar la actual', async ({ page }) => {
    const { errores, violaciones } = await vigilar(page);
    await simularTurnstile(page);
    const { logins } = anotarPedidos(page);
    await ponerSesion(page);
    await page.goto(srv.base + '/');
    await page.waitForSelector('#hKpis .hk');
    // con sesión no se pasa por la pantalla de acceso: el script no se pidió todavía
    expect(await page.evaluate(() => typeof window.turnstile)).toBe('undefined');
    await page.click('#navMas');
    await page.click('#bClave');
    await expect(page.locator('#dClave #mcCaptcha iframe')).toBeVisible();
    // una actual equivocada: Auth la rechaza y no cambia nada (la cuenta del seed queda igual)
    await page.fill('#mcActual', 'equivocada1');
    await page.fill('#mcNueva', 'nueva-s71');
    await page.click('#mcGuardar');
    await expect(page.locator('#mcMsg')).toHaveText('La contraseña actual no es esa.');
    expect(logins).toHaveLength(1);
    expect(logins[0].gotrue_meta_security).toEqual({ captcha_token: TOKEN_TURNSTILE });
    // el token es de un solo uso: el widget se reinició para el próximo intento
    await expect.poll(() => page.evaluate(() => window.__turnstile.reinicios)).toBe(1);
    expect(await violaciones()).toEqual([]);
    // el único error de consola es el 400 con que Auth rechaza la actual equivocada (el navegador lo anota solo)
    expect(errores).toEqual(['Failed to load resource: the server responded with a status of 400 (Bad Request)']);
  });
});
