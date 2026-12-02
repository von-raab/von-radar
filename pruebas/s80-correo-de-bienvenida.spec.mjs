// S80 · Correo de bienvenida para crear la contraseña (solo en B, solo admin).
//   * El admin crea un usuario sin escribirle la clave: Supabase Auth le manda la invitación (plantilla de marca) con
//     un enlace a /crear-clave del Radar. El test lo lee del buzón de pruebas del Supabase local (pruebas/correo.mjs).
//   * Abrir /crear-clave no gasta el enlace; se verifica recién al apretar "Crear contraseña". La persona crea su
//     contraseña (6 o más) y entra por la pantalla de acceso.
//   * El mismo enlace por segunda vez: "Este enlace ya no sirve. Pídele a un admin que te lo reenvíe".
//   * "Enviar enlace" en la fila manda la recuperación (sirve de "olvidé mi clave"): contraseña nueva, la vieja deja
//     de servir.
//   * S76: a quien tiene código de verificación, el enlace no le salta el código.
//   * Un miembro equipo no puede pedirlo (403), y la página funciona con la CSP de producción.
// Cuentas sintéticas (e2e.s80.<azar>@vonraab.com), que se eliminan al final. Ningún correo sale de la máquina.
import path from 'node:path';
import { preview } from 'vite';
import { test, expect } from '@playwright/test';
import { abrirRadar, bloquearRedExterna } from './radar.mjs';
import { supabaseLocal, sesionDe, entrarPorApi, CLAVE_SESION } from './sesiones.mjs';
import { activarPorApi, codigoNuevo, CLAVE_PRUEBA } from './codigo.mjs';
import { correoPara } from './correo.mjs';

const funcion = async (rol, cuerpo) => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/functions/v1/admin-usuarios`, {
    method: 'POST',
    headers: { apikey: clave, Authorization: `Bearer ${sesionDe(rol).access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  return { status: r.status, cuerpo: await r.json().catch(() => null) };
};
const puedeEntrar = (email, clave) => entrarPorApi(email, clave).then(() => true, () => false);
const azar = () => Math.random().toString(36).slice(2, 8);

const USUARIO = `e2e.s80.${azar()}`;
const EMAIL = `${USUARIO}@vonraab.com`;
const CON_CODIGO = `e2e.s80.codigo.${azar()}`;
const creados = [USUARIO, CON_CODIGO];

test.afterAll(async () => {
  for (const usuario of creados) await funcion('admin', { accion: 'eliminar', usuario }).catch(() => null);
});

/** Abre /crear-clave en un navegador limpio (sin la sesión de nadie), anotando errores y lo que le pide a Auth. */
const abrirEnlace = async (browser, enlace) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  const errores = [], verificaciones = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  page.on('request', (r) => { if (/\/auth\/v1\/verify/.test(r.url())) verificaciones.push(r.method()); });
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  await page.goto(`/crear-clave?token_hash=${encodeURIComponent(enlace.token_hash)}&type=${enlace.type}`);
  await expect(page.locator('#ccForm')).toBeVisible();
  return { contexto, page, errores, verificaciones };
};
const crearClave = async (page, clave) => {
  await page.fill('#ccClave', clave);
  await page.fill('#ccRepetir', clave);
  await page.click('#ccCrear');
};

test('el admin crea un usuario por correo; la persona crea su contraseña con el enlace y entra; el enlace no sirve dos veces; "Enviar enlace" manda otro',
  async ({ page, browser }) => {
  test.setTimeout(120_000);
  const vistos = new Set();
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const errores = await abrirRadar(page, { rol: 'admin' });
  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  const seccion = page.locator('#cfgUsuarios');
  await expect(seccion).toBeVisible();

  // crear: usuario, nombre y rol. Sin clave: el campo ni se ve.
  await expect(page.locator('#usrClave')).toBeHidden();
  await page.fill('#usrUsuario', USUARIO);
  await page.fill('#usrNombre', 'Prueba Sintética S80');
  await page.selectOption('#usrRol', 'equipo');
  await expect(page.locator('#usrCrear')).toHaveText('Crear y enviar correo');
  const respuesta = page.waitForResponse(r => /\/functions\/v1\/admin-usuarios/.test(r.url()) && r.request().method() === 'POST'
    && /"accion":"crear"/.test(r.request().postData() || ''));
  await page.click('#usrCrear');
  // la respuesta de la función no trae ningún enlace ni token
  const cuerpo = await (await respuesta).text();
  expect(cuerpo).not.toMatch(/token_hash|crear-clave/);
  await expect(page.locator('#usrMsg')).toContainText(`a ${EMAIL} le llega un correo para crear su contraseña`);
  const fila = seccion.locator(`tr[data-usuario="${USUARIO}"]`);
  await expect(fila).toContainText('Prueba Sintética S80');
  await expect(fila).toContainText('Nunca entró');

  // el correo de invitación: la plantilla de marca, con el enlace al Radar (no a Supabase)
  const invitacion = await correoPara(EMAIL, { vistos });
  expect(invitacion.asunto).toBe('Crea tu contraseña del Radar Von Raab');
  expect(invitacion.html).toContain('Crear mi contraseña');
  expect(invitacion.html).toContain('Von Raab');
  expect(invitacion.html).not.toContain('{{');
  expect(invitacion.html).not.toMatch(/\/auth\/v1\/verify/);
  expect(invitacion.enlace?.type).toBe('invite');
  expect(new URL(invitacion.enlace.url).pathname).toBe('/crear-clave');

  // abrir la página no gasta el enlace: nada va a Auth hasta apretar el botón
  const uno = await abrirEnlace(browser, invitacion.enlace);
  // la página trae un h1 por paso (crear, código, final) y muestra uno: el del primer paso
  await expect(uno.page.locator('#ccTit')).toHaveText('Crea tu contraseña');
  await expect(uno.page.locator('#ccTit')).toBeVisible();
  await expect(uno.page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  expect(uno.verificaciones).toEqual([]);
  // la validación de la página: 6 o más, y las dos iguales. Tampoco gasta el enlace.
  await uno.page.fill('#ccClave', 'abc12');
  await uno.page.fill('#ccRepetir', 'abc12');
  await uno.page.click('#ccCrear');
  await expect(uno.page.locator('#ccMsg')).toHaveText('La contraseña tiene que tener al menos 6 caracteres.');
  await uno.page.fill('#ccClave', 'abc123');
  await uno.page.fill('#ccRepetir', 'abc124');
  await uno.page.click('#ccCrear');
  await expect(uno.page.locator('#ccMsg')).toHaveText('Las dos contraseñas no coinciden.');
  await expect(uno.page.locator('#ccRepetir')).toHaveAttribute('aria-invalid', 'true');
  expect(uno.verificaciones).toEqual([]);
  // "Mostrar" deja ver lo escrito
  await uno.page.click('#ccVer');
  await expect(uno.page.locator('#ccClave')).toHaveAttribute('type', 'text');
  // una clave básica de 6 basta (la política vigente)
  await crearClave(uno.page, 'abc123');
  await expect(uno.page.locator('#ccFinTit')).toHaveText('Contraseña creada');
  expect(uno.verificaciones).toEqual(['POST']);
  // el token ya no está en la barra, y la página no dejó ninguna sesión guardada
  expect(new URL(uno.page.url()).search).toBe('');
  expect(await uno.page.evaluate((k) => localStorage.getItem(k), CLAVE_SESION)).toBeNull();
  // "Entrar al Radar" lleva a la pantalla de acceso, y entra con su usuario y la contraseña que creó
  await uno.page.click('#ccIr');
  await expect(uno.page.locator('#accEntrar')).toBeVisible();
  await uno.page.fill('#accEmail', USUARIO);
  await uno.page.fill('#accClave', 'abc123');
  await uno.page.click('#accEntrarBtn');
  await uno.page.waitForSelector('#hKpis .hk');
  expect(uno.errores).toEqual([]);
  await uno.contexto.close();

  // el mismo enlace otra vez: ya se usó
  const dos = await abrirEnlace(browser, invitacion.enlace);
  await crearClave(dos.page, 'otra-clave-1');
  await expect(dos.page.locator('#ccFinTit')).toHaveText('Este enlace ya no sirve');
  await expect(dos.page.locator('#ccFinTxt')).toContainText('Pídele a un admin que te lo reenvíe');
  await expect(dos.page.locator('#ccForm')).toBeHidden();
  expect(await puedeEntrar(EMAIL, 'otra-clave-1')).toBe(false);
  expect(await puedeEntrar(EMAIL, 'abc123')).toBe(true);
  await dos.contexto.close();

  // "Enviar enlace para crear contraseña" en su fila (el "olvidé mi clave"): le llega la recuperación
  await fila.getByRole('button', { name: `Enviar enlace para crear contraseña a ${USUARIO}` }).click();
  await expect(page.locator('#avisos')).toContainText(`Enlace enviado a ${EMAIL}`);
  const recuperacion = await correoPara(EMAIL, { vistos });
  expect(recuperacion.asunto).toBe('Tu enlace para crear una contraseña nueva del Radar Von Raab');
  expect(recuperacion.enlace?.type).toBe('recovery');
  expect(recuperacion.html).not.toContain('{{');
  // mientras no la cambie, la contraseña que tenía sigue sirviendo
  expect(await puedeEntrar(EMAIL, 'abc123')).toBe(true);
  const tres = await abrirEnlace(browser, recuperacion.enlace);
  await crearClave(tres.page, 'nueva-s80');
  await expect(tres.page.locator('#ccFinTit')).toHaveText('Contraseña creada');
  expect(tres.errores).toEqual([]);
  await tres.contexto.close();
  expect(await puedeEntrar(EMAIL, 'nueva-s80')).toBe(true);
  expect(await puedeEntrar(EMAIL, 'abc123')).toBe(false);

  // queda en Auditoría (actividad) sin el enlace: el alta y los dos correos
  await expect(fila.locator('.usr-acceso')).toContainText('Hoy');
  // los 403 de los enlaces usados los anota el navegador de esas otras pestañas, no esta
  expect(errores).toEqual([]);
});

test('S76 · a quien tiene código de verificación, el enlace no le salta el código', async ({ browser }) => {
  test.setTimeout(150_000);
  const email = `${CON_CODIGO}@vonraab.com`;
  // la cuenta con clave a mano (la alternativa sin correo) y su código activado
  expect((await funcion('admin', { accion: 'crear', usuario: CON_CODIGO, clave: CLAVE_PRUEBA, rol: 'equipo' })).status).toBe(201);
  const { secreto, usado } = await activarPorApi(await entrarPorApi(email, CLAVE_PRUEBA));
  // olvidó la clave: un admin le manda el enlace
  const r = await funcion('admin', { accion: 'enviar_enlace', usuario: CON_CODIGO });
  expect(r).toEqual({ status: 200, cuerpo: { ok: true, correo: 'enviado' } });
  const correo = await correoPara(email);
  expect(correo.enlace?.type).toBe('recovery');

  const { contexto, page, errores } = await abrirEnlace(browser, correo.enlace);
  await crearClave(page, 'nueva-con-codigo');
  // el enlace solo no alcanza: pide el código, y la contraseña todavía no cambió
  await expect(page.locator('#ccCodigo')).toBeVisible();
  await expect(page.locator('#ccCodigoTit')).toHaveText('Confirma tu código');
  expect(await puedeEntrar(email, 'nueva-con-codigo')).toBe(false);
  // un código malo no cambia nada
  await page.fill('#ccCodigoIn', '000000');
  await page.click('#ccConfirmar');
  await expect(page.locator('#ccCodigoMsg')).toContainText('Ese código no sirve');
  expect(await puedeEntrar(email, 'nueva-con-codigo')).toBe(false);
  // con el código bueno, sí
  await page.fill('#ccCodigoIn', await codigoNuevo(secreto, usado));
  await page.click('#ccConfirmar');
  await expect(page.locator('#ccFinTit')).toHaveText('Contraseña creada');
  expect(await puedeEntrar(email, 'nueva-con-codigo')).toBe(true);
  expect(await puedeEntrar(email, CLAVE_PRUEBA)).toBe(false);
  // el código malo deja un error de red en la consola (el 4xx de Auth): no es un error de la página
  expect(errores).toEqual([]);
  await contexto.close();
});

test('un miembro equipo no puede pedir el enlace de nadie: 403, y no sale ningún correo', async () => {
  const r = await funcion('equipo', { accion: 'enviar_enlace', usuario: 'ficticio.admin' });
  expect(r.status).toBe(403);
  expect(r.cuerpo?.error).toBe('Solo un admin puede administrar usuarios.');
});

test('/crear-clave sin token, o con un tipo que no es de estos, no le pregunta nada a Auth', async ({ page }) => {
  const errores = [], aAuth = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  page.on('request', (r) => { if (/\/auth\/v1\//.test(r.url())) aAuth.push(r.url()); });
  for (const ruta of ['/crear-clave', `/crear-clave?token_hash=${'a'.repeat(56)}&type=magiclink`]) {
    await page.goto(ruta);
    await expect(page.locator('#ccFinTit')).toHaveText('Este enlace está incompleto');
    await expect(page.locator('#ccForm')).toBeHidden();
    await expect(page.locator('#ccIr')).toHaveAttribute('href', '/');
  }
  // es su propia página: sin el Radar (ni su acceso, ni el puente de pruebas)
  await expect(page.locator('#acceso')).toHaveCount(0);
  expect(await page.evaluate(() => typeof window.__radar)).toBe('undefined');
  expect(aAuth).toEqual([]);
  expect(errores).toEqual([]);
});

test.describe('/crear-clave con la CSP de producción (vite preview de dist/)', () => {
  let servidor;
  let base;
  test.beforeAll(async () => {
    servidor = await preview({ root: path.resolve(import.meta.dirname, '..'), logLevel: 'silent',
      preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    base = servidor.resolvedUrls.local[0].replace(/\/$/, '');
  });
  test.afterAll(() => servidor?.close());

  test('carga sin violaciones, con noindex, sin Referer y sin caché; un enlace inventado dice que ya no sirve', async ({ page }) => {
    const errores = [];
    await bloquearRedExterna(page, errores);
    page.on('pageerror', (e) => errores.push(String(e)));
    await page.addInitScript(() => {
      window.__violaciones = [];
      document.addEventListener('securitypolicyviolation',
        (e) => window.__violaciones.push(`${e.effectiveDirective} ${e.blockedURI}`), true);
    });
    const resp = await page.goto(`${base}/crear-clave?token_hash=${'b'.repeat(56)}&type=recovery`);
    expect(resp.status()).toBe(200);
    expect(resp.headers()['content-security-policy']).toBeTruthy();
    expect(resp.headers()['x-robots-tag']).toMatch(/noindex/);
    expect(resp.headers()['referrer-policy']).toBe('no-referrer');
    await expect(page.locator('#ccForm')).toBeVisible();
    // el CSS cargó (el botón amarillo de la marca)
    expect(await page.locator('#ccCrear').evaluate(b => getComputedStyle(b).backgroundColor)).toBe('rgb(243, 218, 40)');
    await crearClave(page, 'abc123');
    await expect(page.locator('#ccFinTit')).toHaveText('Este enlace ya no sirve');
    expect(await page.evaluate(() => window.__violaciones)).toEqual([]);
    expect(errores).toEqual([]);
  });
});
