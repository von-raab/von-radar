// S53 · Base de las páginas públicas y los enlaces (docs/slices/S53-base-publica.md, PRD v3 §2 fila 0 y §3).
//
//   * Desde el Radar (B), "Copiar enlace" crea un enlace de una propuesta y muestra el link una vez.
//   * /p/lista/<token> abre sin sesión: publico.html, sin la app del Radar ni la sesión del equipo, con la página
//     base válida. Revocado o inventado: "no válido". De otro tipo: "no válido".
//   * A 390 px no se desborda; con la CSP de producción no hay violaciones.
//   * anon no lee la tabla; equipo no revoca el enlace de otro.
// Datos sintéticos: una propuesta con nombre único por corrida, que se borra al final (los enlaces caen en cascada).
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { preview } from 'vite';
import { abrirRadar, enRadar, bloquearRedExterna } from './radar.mjs';
import { escribirBase, leerBase, sesionDe, supabaseLocal, idDe } from './sesiones.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const unico = () => `Prueba S53 ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const crearPropuesta = async (rol = 'equipo') => {
  const { status, filas } = await escribirBase('propuestas', { rol, cuerpo: { nombre: unico() } });
  expect(status).toBe(201);
  return filas[0].id;
};
const borrarPropuesta = id => escribirBase(`propuestas?id=eq.${id}`, { metodo: 'DELETE' });

// crear_enlace_publico por la Data API, con la sesión de un rol: devuelve {id, token, expira_en}.
const crearEnlaceApi = async (cuerpo, rol = 'equipo') => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/rest/v1/rpc/crear_enlace_publico`, {
    method: 'POST',
    headers: { apikey: clave, Authorization: `Bearer ${sesionDe(rol).access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  expect(r.status).toBe(200);
  return r.json();
};

// Abre una ruta pública en una página sin sesión y devuelve los errores de consola y las peticiones hechas.
const abrirPublica = async (page, ruta, base = '') => {
  const errores = [];
  const pedidos = [];
  await bloquearRedExterna(page, errores);
  page.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('pageerror', e => errores.push(String(e)));
  page.on('request', r => pedidos.push(r));
  await page.goto(base + ruta);
  await expect(page.locator('#pub')).not.toHaveAttribute('data-estado', 'cargando');
  return { errores, pedidos };
};

// Monta "Copiar enlace" en un contenedor de prueba dentro del Radar.
const montarComponente = (page, recurso) => enRadar(page, (r) => {
  const d = document.createElement('div');
  d.id = 'pruebaEnlace';
  d.style.cssText = 'position:fixed;top:12px;left:12px;width:420px;z-index:9999';
  document.body.append(d);
  return montarEnlacePublico(d, r);
}, recurso);

test('53.1 · desde B se crea el enlace de una propuesta; sin sesión, /p/lista/<token> abre la página base válida', async ({ page, browser }) => {
  const pid = await crearPropuesta();
  try {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await enB(page);
    const errores = await abrirRadar(page);
    await montarComponente(page, { tipo: 'lista', propuestaId: pid });
    const comp = page.locator('#pruebaEnlace');
    await expect(comp.locator('.ep-tit')).toHaveText('Enlace para compartir');
    await comp.locator('[data-accion="enlace-crear"]').click();
    const url = await comp.locator('[data-enlace-url]').inputValue();
    expect(url).toMatch(/\/p\/lista\/[A-Za-z0-9_-]{43}$/);
    await expect(comp.locator('[data-enlace-nuevo]')).toContainText('Vence en 14 días');
    await expect(comp.locator('[data-enlace-nuevo]')).toContainText('no se vuelve a mostrar');
    await comp.locator('[data-accion="enlace-copiar"]').click();
    await expect(comp.locator('[data-accion="enlace-copiar"]')).toHaveText('✓ Copiado');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
    await expect(comp.locator('.ep-item')).toHaveCount(1);
    await expect(comp.locator('.ep-item .ep-estado')).toHaveText('Vence en 14 días');
    expect(errores).toEqual([]);

    // en la base: a nombre de quien lo creó, sin token legible
    const [fila] = await leerBase(`enlaces_publicos?select=tipo,propuesta_id,created_by,revocado_en&propuesta_id=eq.${pid}`);
    expect(fila).toEqual({ tipo: 'lista', propuesta_id: pid, created_by: idDe('equipo'), revocado_en: null });

    // sin sesión, en otro contexto
    const ctx = await browser.newContext();
    const anon = await ctx.newPage();
    const ruta = new URL(url).pathname;
    const { errores: e2, pedidos } = await abrirPublica(anon, ruta);
    await expect(anon.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    await expect(anon.locator('h1')).toHaveText('Selección de creadores');
    await expect(anon.locator('#pub')).toContainText('Vence en 14 días');
    await expect(anon.locator('.pub-marca')).toHaveText('Von Raab');
    expect(await anon.title()).toBe('Selección de creadores · Von Raab');
    // es publico.html: sin el Radar (ni su acceso, ni el puente, ni main.js)
    expect(await anon.locator('#acceso').count()).toBe(0);
    expect(await anon.evaluate(() => typeof window.__radar)).toBe('undefined');
    expect(pedidos.map(r => new URL(r.url()).pathname).filter(p => /\/assets\/main-/.test(p))).toEqual([]);
    // solo las RPC públicas (S54: la lista pide lista_publica); ninguna tabla
    await expect(anon.locator('#pubContenido .pl-cab')).toBeVisible();
    const rest = pedidos.map(r => new URL(r.url()).pathname).filter(p => p.startsWith('/rest/'));
    expect(rest).toEqual(['/rest/v1/rpc/enlace_publico_estado', '/rest/v1/rpc/lista_publica']);
    expect(await anon.evaluate(() => Object.keys(localStorage))).toEqual([]);
    expect(e2).toEqual([]);
    await ctx.close();
  } finally {
    await borrarPropuesta(pid);
  }
});

test('53.2 · revocado desde el Radar: la página dice "no válido"; inventado, mal formado o de otro tipo, también', async ({ page, browser }) => {
  const pid = await crearPropuesta();
  try {
    const { token } = await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid });
    await enB(page);
    await abrirRadar(page);
    await montarComponente(page, { tipo: 'lista', propuestaId: pid });
    const comp = page.locator('#pruebaEnlace');
    // dos toques: "Revocar" → "Sí, desactivar el enlace", con la consecuencia al lado (S66) → revocado
    await comp.locator('[data-accion="enlace-revocar"]').click();
    await expect(comp.locator('[data-accion="enlace-revocar"]')).toHaveText('Sí, desactivar el enlace');
    await expect(comp.locator('.ep-consecuencia')).toHaveText('El cliente ya no podrá abrirlo; no se puede deshacer.');
    await comp.locator('[data-accion="enlace-revocar"]').click();
    await expect(comp.locator('.ep-item.inactivo .ep-estado')).toHaveText('Desactivado');
    await expect(comp.locator('[data-accion="enlace-revocar"]')).toHaveCount(0);
    const [fila] = await leerBase(`enlaces_publicos?select=revocado_en&propuesta_id=eq.${pid}`);
    expect(fila.revocado_en).not.toBeNull();

    const ctx = await browser.newContext();
    const anon = await ctx.newPage();
    const { errores } = await abrirPublica(anon, `/p/lista/${token}`);
    await expect(anon.locator('#pub')).toHaveAttribute('data-estado', 'revocado');
    await expect(anon.locator('h1')).toContainText('no válido');
    await expect(anon.locator('#pubContenido')).toHaveCount(0);
    expect(errores).toEqual([]);

    for (const ruta of [`/p/lista/${'A'.repeat(43)}`, '/p/lista/corto', `/p/reporte/${token}`, `/p/otra/${token}`]) {
      await anon.goto(ruta);
      await expect(anon.locator('#pub'), ruta).toHaveAttribute('data-estado', 'no_valido');
      await expect(anon.locator('h1'), ruta).toHaveText('Enlace no válido');
    }
    await ctx.close();
  } finally {
    await borrarPropuesta(pid);
  }
});

test('53.3 · a 390 px y a 1440 px la página pública no se desborda (válida y no válida)', async ({ browser }) => {
  const pid = await crearPropuesta();
  try {
    const { token } = await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid });
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
      const anon = await ctx.newPage();
      for (const [ruta, estado] of [[`/p/lista/${token}`, 'valido'], ['/p/lista/corto', 'no_valido']]) {
        await abrirPublica(anon, ruta);
        await expect(anon.locator('#pub')).toHaveAttribute('data-estado', estado);
        const { ancho, doc } = await anon.evaluate(() => ({ ancho: innerWidth, doc: document.documentElement.scrollWidth }));
        expect(doc, `${width} px ${estado}`).toBeLessThanOrEqual(ancho);
        // el título entra en la pantalla y se lee
        const caja = await anon.locator('h1').boundingBox();
        expect(caja.x).toBeGreaterThanOrEqual(16 - 0.5);
        expect(caja.x + caja.width).toBeLessThanOrEqual(width - 16 + 0.5);
      }
      await ctx.close();
    }
  } finally {
    await borrarPropuesta(pid);
  }
});

test('53.4 · la sesión del equipo no se usa en la página pública, y anon no lee la tabla', async ({ page }) => {
  const pid = await crearPropuesta();
  try {
    const { token } = await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid });
    // el navegador tiene la sesión del equipo guardada (alguien del equipo abre el link)
    const sesion = sesionDe('equipo');
    await page.addInitScript(([s]) => localStorage.setItem('radar-sesion', s), [JSON.stringify(sesion)]);
    const { pedidos } = await abrirPublica(page, `/p/lista/${token}`);
    await expect(page.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    const rpc = pedidos.find(r => new URL(r.url()).pathname === '/rest/v1/rpc/enlace_publico_estado');
    expect(rpc).toBeTruthy();
    expect(JSON.stringify(await rpc.allHeaders())).not.toContain(sesion.access_token);

    // anon por la Data API: la tabla no, la RPC sí
    const { url, clave } = supabaseLocal();
    const tabla = await fetch(`${url}/rest/v1/enlaces_publicos?select=id`, { headers: { apikey: clave } });
    expect(tabla.ok).toBe(false);
    const crear = await fetch(`${url}/rest/v1/rpc/crear_enlace_publico`, {
      method: 'POST', headers: { apikey: clave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_tipo: 'lista', p_propuesta_id: pid }),
    });
    expect(crear.ok).toBe(false);
    const estado = await fetch(`${url}/rest/v1/rpc/enlace_publico_estado`, {
      method: 'POST', headers: { apikey: clave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_tipo: 'lista' }),
    });
    expect(estado.status).toBe(200);
    expect(Object.keys(await estado.json()).sort()).toEqual(['motivo', 'tipo', 'valido', 'vence']);
  } finally {
    await borrarPropuesta(pid);
  }
});

test('53.5 · equipo no revoca el enlace que creó un admin; en A el componente no aparece', async ({ page }) => {
  const pid = await crearPropuesta();
  try {
    const { id } = await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid }, 'admin');
    await enB(page);
    await abrirRadar(page);
    await montarComponente(page, { tipo: 'lista', propuestaId: pid });
    const comp = page.locator('#pruebaEnlace');
    // desde mejoras (2026-11-18) el botón ni se ofrece: en su lugar, quién lo creó y quién puede desactivarlo
    const item = comp.locator(`.ep-item[data-enlace-id="${id}"]`);
    await expect(item.locator('[data-enlace-otro]')).toHaveText(/^Lo creó .+: solo .+ o un admin puede desactivarlo\.$/);
    await expect(comp.locator('[data-accion="enlace-revocar"]')).toHaveCount(0);
    // y la base tampoco lo deja: lo que mandaba "Revocar" (datos/enlaces.js), con la sesión del equipo, no cambia nada
    const r = await escribirBase(`enlaces_publicos?id=eq.${id}`, { metodo: 'PATCH', cuerpo: { revocado_en: new Date().toISOString() } });
    expect(r.filas ?? []).toEqual([]);
    const [fila] = await leerBase(`enlaces_publicos?select=revocado_en&propuesta_id=eq.${pid}`);
    expect(fila.revocado_en).toBeNull();

    // en A no se pinta nada (otra pestaña, sin el addInitScript que pone B)
    const enA = await page.context().newPage();
    await enA.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '1'));
    await abrirRadar(enA);
    await montarComponente(enA, { tipo: 'lista', propuestaId: pid });
    await expect(enA.locator('#pruebaEnlace')).toBeEmpty();
  } finally {
    await borrarPropuesta(pid);
  }
});

test('53.6 · con la CSP de producción (vite preview de dist/), /p/… sirve publico.html y no hay violaciones', async ({ page }) => {
  const pid = await crearPropuesta();
  const servidor = await preview({ root: RAIZ, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  try {
    const base = servidor.resolvedUrls.local[0].replace(/\/$/, '');
    const { token } = await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid });
    await page.addInitScript(() => {
      window.__violaciones = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__violaciones.push(`${e.effectiveDirective} ${e.blockedURI}`), true);
    });
    const r = await page.request.get(`${base}/p/lista/${token}`);
    expect(r.headers()['content-security-policy']).toContain("script-src 'self'");
    expect(await r.text()).toContain('id="pub"');
    const { errores } = await abrirPublica(page, `/p/lista/${token}`, base);
    await expect(page.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    expect(await page.evaluate(() => window.__violaciones)).toEqual([]);
    expect(errores).toEqual([]);
  } finally {
    await servidor.close();
    await borrarPropuesta(pid);
  }
});
