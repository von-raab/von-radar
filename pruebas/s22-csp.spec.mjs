// S22 · La CSP de producción, contra vite preview. Ver docs/slices/S22-vercel-seguridad.md.
//
// Sirve el build de producción (dist/, el que publica Vercel) con `vite preview`, que le pone las cabeceras de
// producción de vercel.json (vite.config.js → preview.headers): la CSP en modo enforce, con el Supabase del
// proyecto real cambiado por el local. Sin el puente de pruebas: el build de producción no lo trae, y su eval es
// justo lo que la CSP prohíbe. Por eso acá todo se hace con clics, como lo haría una persona.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { loadEnv, preview } from 'vite';
import { bloquearRedExterna, ponerSesion, simularTurnstile } from './radar.mjs';
import { CLAVE_SEMILLA, USUARIOS, escribirBase, leerBase, sesionDe, supabaseLocal } from './sesiones.mjs';
import { rutaFoto } from '../src/calculo/fotos.js';
import { PRODUCCION, cabecerasDePreview, cabecerasPara, leerVercel } from '../scripts/cabeceras-vercel.js';

const RAIZ = path.resolve(import.meta.dirname, '..');
const VERCEL = leerVercel();
// S71: la clave del sitio de Turnstile con que se armó dist/ (vacía en la CI). Con ella la CSP suma Cloudflare y la
// pantalla de entrar dibuja el widget (acá, el falso de simularTurnstile): estos tests pasan en los dos modos.
const SITIO_TURNSTILE = process.env.VITE_TURNSTILE_SITE_KEY || loadEnv('production', RAIZ, 'VITE_').VITE_TURNSTILE_SITE_KEY || '';

// Cada worker levanta su propio vite preview en un puerto libre.
let servidor;
let base;
test.beforeAll(async () => {
  servidor = await preview({ root: RAIZ, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  base = servidor.resolvedUrls.local[0].replace(/\/$/, '');
});
test.afterAll(() => servidor?.close());

// Los errores de consola y de página, y las violaciones de la CSP tal como las ve la página (el evento
// securitypolicyviolation, que llega aunque nadie mire la consola).
const vigilar = async (page) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.addInitScript(() => {
    window.__violaciones = [];
    document.addEventListener('securitypolicyviolation',
      (e) => window.__violaciones.push(`${e.effectiveDirective} ${e.blockedURI}`), true);
  });
  return { errores, violaciones: () => page.evaluate(() => window.__violaciones) };
};

// Las 8 vistas del menú, como en humo.spec.mjs y s12-build.spec.mjs.
const VISTAS = [
  { boton: '#navHome', visible: '#vHome:not(.oculto)' },
  { boton: '#navBusca', visible: '#vBusca:not(.oculto)' },
  { boton: '#navCamps', visible: '#vCamps:not(.oculto)' },
  { boton: '#navScout', visible: '#vScout:not(.oculto)' },
  { boton: '#navAud', visible: '#vAud:not(.oculto)' },
  { boton: '#navEst', visible: '#vEst:not(.oculto)' },
  { boton: '#navRep', visible: '#vRep:not(.oculto)' },
  { boton: '#navMas', visible: '#menuMas.on' },
];

test('22.1 · vite preview sirve el build de producción con las cabeceras de producción y la CSP en el Supabase local', async ({ request }) => {
  const { url } = supabaseLocal();
  const esperadas = cabecerasDePreview(VERCEL, url, SITIO_TURNSTILE);
  // las mismas cabeceras que Vercel le manda a producción, salvo el origen de Supabase
  expect(Object.keys(esperadas).sort()).toEqual(Object.keys(cabecerasPara(VERCEL, PRODUCCION)).sort());
  expect(esperadas['Content-Security-Policy']).toContain(`connect-src 'self' ${url} ${url.replace(/^http/, 'ws')}`);
  expect(esperadas['Content-Security-Policy']).toContain(`img-src 'self' data: blob: ${url}`);

  const html = await (await request.get(base + '/')).text();
  const script = html.match(/<script[^>]*\ssrc="(\/assets\/[^"]+\.js)"/)[1];
  for (const ruta of ['/', '/robots.txt', script]) {
    const r = await request.get(base + ruta);
    expect(r.status(), ruta).toBe(200);
    for (const [k, v] of Object.entries(esperadas)) expect(r.headers()[k.toLowerCase()], `${k} en ${ruta}`).toBe(v);
    expect(r.headers()['content-security-policy-report-only'], ruta).toBeUndefined();
  }
  // es el de producción: sin el puente de pruebas
  expect(html + await (await request.get(base + script)).text()).not.toContain('__radar');
});

test('22.2 · la CSP se cumple: script en línea, onclick, eval, imagen y pedido a otro dominio quedan bloqueados', async ({ page }) => {
  const { violaciones } = await vigilar(page);
  // Un script del mismo origen (lo que 'self' sí deja cargar) que intenta un eval: lo que hace el puente de pruebas.
  // Un eval escrito dentro de page.evaluate no sirve para esto: es código de DevTools y la CSP no lo mira.
  await page.route(base + '/prueba-eval.js', (r) => r.fulfill({ contentType: 'text/javascript',
    body: "try { window.__eval = eval('\"corrió\"'); } catch (e) { window.__eval = e.name; }" }));
  await page.goto(base + '/');
  await expect(page.locator('#accEntrar')).toBeVisible();

  const r = await page.evaluate(async () => {
    const s = document.createElement('script');
    s.textContent = 'window.__enLinea = true';
    document.head.append(s);
    const b = document.createElement('button');
    b.setAttribute('onclick', 'window.__onclick = true');
    document.body.append(b);
    b.click();
    const conEval = document.createElement('script');
    conEval.src = '/prueba-eval.js';
    await new Promise((ok) => { conEval.onload = ok; conEval.onerror = ok; document.head.append(conEval); });
    const img = new Image();
    const cargo = new Promise((ok) => { img.onload = () => ok(true); img.onerror = () => ok(false); });
    img.src = 'https://otro-dominio.example/x.png';
    const fetchLlego = await fetch('https://otro-dominio.example/x').then(() => true, () => false);
    return { enLinea: !!window.__enLinea, onclick: !!window.__onclick, eval: window.__eval, imagen: await cargo, fetchLlego };
  });
  expect(r).toEqual({ enLinea: false, onclick: false, eval: 'EvalError', imagen: false, fetchLlego: false });

  await expect.poll(async () => (await violaciones()).map((v) => v.split(' ')[0]).sort())
    .toEqual(['connect-src', 'img-src', 'script-src', 'script-src-attr', 'script-src-elem']);
});

test('22.3 · la pantalla de entrar y el login por la pantalla, sin violaciones', async ({ page }) => {
  const { errores, violaciones } = await vigilar(page);
  if (SITIO_TURNSTILE) await simularTurnstile(page);
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  await page.goto(base + '/');
  await expect(page.locator('#accEntrar')).toBeVisible();
  if (SITIO_TURNSTILE) await expect(page.locator('#accCaptcha iframe')).toBeVisible();
  await page.fill('#accEmail', USUARIOS.equipo);
  await page.fill('#accClave', CLAVE_SEMILLA);
  await page.click('#accEntrarBtn');
  await page.waitForSelector('#hKpis .hk');
  expect(await violaciones()).toEqual([]);
  expect(errores).toEqual([]);
});

// Una foto sintética (un WebP de 1×1) para un creador del seed que ningún otro test toca.
const WEBP = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
const storage = (ruta, metodo, cuerpo, tipo) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/storage/v1/${ruta}`, {
    method: metodo,
    headers: { apikey: clave, Authorization: `Bearer ${sesionDe('equipo').access_token}`,
      ...(tipo ? { 'Content-Type': tipo, 'x-upsert': 'true' } : {}) },
    body: cuerpo,
  });
};

test('22.4 · con sesión, las 8 vistas y una foto firmada de Storage, sin violaciones', async ({ page }) => {
  const usuario = 'sintetica_48';
  const [{ id }] = await leerBase(`personas?select=id&usuario=eq.${usuario}`);
  const ruta = rutaFoto(id);
  const fila = `personas?id=eq.${encodeURIComponent(id)}`;
  expect((await storage(`object/fotos/${ruta}`, 'POST', WEBP, 'image/webp')).ok).toBe(true);
  expect((await escribirBase(fila, { metodo: 'PATCH', cuerpo: { foto: ruta } })).status).toBe(200);
  try {
    const { errores, violaciones } = await vigilar(page);
    await ponerSesion(page, 'admin');   // S79: Audiencia, Estadística y Reportes son solo de admin en B
    await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
    await page.goto(base + '/');
    await page.waitForSelector('#hKpis .hk');
    for (const { boton, visible } of VISTAS) {
      await page.click(boton);
      await page.waitForSelector(visible);
    }
    // la foto: la URL firmada se pide a Supabase (connect-src) y la imagen viene de ahí (img-src)
    await page.click('#navBusca');
    await page.fill('#q', usuario);
    await page.press('#q', 'Enter');
    const img = page.locator(`#grid .carta[data-id="${id}"] .ranura img`);
    await expect(img).toHaveAttribute('src', /\/storage\/v1\/object\/sign\/fotos\/personas\//);
    await expect.poll(() => img.evaluate((el) => el.complete && el.naturalWidth)).toBe(1);
    expect(await violaciones()).toEqual([]);
    expect(errores).toEqual([]);
  } finally {
    await escribirBase(fila, { metodo: 'PATCH', cuerpo: { foto: null } });
    await storage(`object/fotos/${ruta}`, 'DELETE');
  }
});
