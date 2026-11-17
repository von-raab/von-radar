// S65 — Claves y sesiones (docs/slices/S65-claves-y-sesiones.md).
//   1. Sin "¿Olvidaste tu contraseña?" por correo: la pantalla de acceso dice que se la pidas a un admin.
//   2. "Cambiar mi contraseña" en el menú Más, en A y en B: pide la actual (se verifica volviendo a entrar) y una
//      nueva de 6 o más, con "Mostrar". La sesión en uso se conserva.
//   3. Cuando un admin le cambia la clave a alguien (Ajustes → Usuarios, Edge Function admin-usuarios), se cierran
//      todas las sesiones de esa cuenta: otra página con la sesión vieja pierde el acceso al recargar.
//
// Corre contra el Supabase local de la CI, con la función servida por el edge runtime. Las cuentas son sintéticas
// (e2e.s65.<azar>@vonraab.com), las crea el test por la función y las elimina al final aunque falle: así no se toca
// la clave ni las sesiones de los usuarios del seed, que comparten todos los tests.
import { test, expect } from '@playwright/test';
import { abrirRadar, bloquearRedExterna } from './radar.mjs';
import { CLAVE_SESION, supabaseLocal, sesionDe, entrarPorApi } from './sesiones.mjs';

/** Llama a la función como lo haría el frontend, con la sesión de un rol del seed. */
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

const AZAR = Math.random().toString(36).slice(2, 8);
const creados = [];
/** Crea una cuenta sintética `equipo` por la función y devuelve su usuario y su correo. */
const cuentaNueva = async (sufijo, clave) => {
  const usuario = `e2e.s65.${sufijo}.${AZAR}`;
  const r = await funcion('admin', { accion: 'crear', usuario, clave, rol: 'equipo' });
  expect(r.status, 'crear la cuenta de prueba').toBe(201);
  creados.push(usuario);
  return { usuario, email: `${usuario}@vonraab.com` };
};
test.afterAll(async () => {
  for (const usuario of creados) await funcion('admin', { accion: 'eliminar', usuario }).catch(() => null);
});

/**
 * Abre el Radar con la sesión de una cuenta cualquiera (no la del globalSetup). La sesión se pone una sola vez por
 * pestaña (sessionStorage): un reload no la vuelve a poner si la app la borró.
 */
const abrirConSesion = async (page, sesion, diseno) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('console', (msg) => { if (msg.type() === 'error') errores.push(msg.text()); });
  page.on('pageerror', (err) => errores.push(String(err)));
  await page.addInitScript(([k, s, d]) => {
    if (!sessionStorage.getItem('s65-puesta')) { localStorage.setItem(k, s); sessionStorage.setItem('s65-puesta', '1'); }
    localStorage.setItem('radar_intro_modo', 'nunca');
    // desde S60 la versión se elige con radar_diseno_clasico ('1' = A); radar_diseno ya no cuenta
    localStorage.setItem('radar_diseno_clasico', d === 'a' ? '1' : '0');
  }, [CLAVE_SESION, JSON.stringify(sesion), diseno]);
  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');
  return errores;
};

/* ---------- 1. sin recuperación por correo ---------- */

test('la pantalla de acceso no ofrece recuperar por correo: dice que un admin te reenvía el enlace (S80)', async ({ page }) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  const recuperar = [];
  page.on('request', (r) => { if (/\/auth\/v1\/recover/.test(r.url())) recuperar.push(r.url()); });
  await page.goto('/');
  await expect(page.locator('#accEntrar')).toBeVisible();
  await expect(page.locator('#accEntrar')).toContainText('¿Olvidaste tu contraseña? Pídele a un admin que te reenvíe el enlace (Ajustes → Usuarios).');
  await expect(page.getByRole('button', { name: /Olvidaste/ })).toHaveCount(0);
  await expect(page.locator('#accOlvido, #accNueva')).toHaveCount(0);
  expect(recuperar).toEqual([]);
  expect(errores).toEqual([]);
});

test('un enlace con una sesión en la URL (el viejo de recuperación) no abre ninguna pantalla ni entra', async ({ page }) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', (err) => errores.push(String(err)));
  const s = sesionDe('equipo');
  await page.goto(`/#access_token=${s.access_token}&expires_at=${s.expires_at}&expires_in=3600`
    + `&refresh_token=${s.refresh_token}&token_type=bearer&type=recovery`);
  await expect(page.locator('#accEntrar')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator('header')).toBeHidden();
  expect(await page.evaluate((k) => localStorage.getItem(k), CLAVE_SESION)).toBeNull();
  expect(errores).toEqual([]);
});

/* ---------- 2. "Cambiar mi contraseña", en A y en B ---------- */

for (const diseno of ['a', 'b']) {
  test(`en ${diseno.toUpperCase()}, "Cambiar mi contraseña" pide la actual, una nueva de 6 o más y conserva la sesión`, async ({ page }) => {
    const { email } = await cuentaNueva(`mia${diseno}`, 'actual1');
    const errores = await abrirConSesion(page, await entrarPorApi(email, 'actual1'), diseno);

    await page.click('#navMas');
    await page.click('#bClave');
    const dialogo = page.locator('#dClave');
    await expect(dialogo).toBeVisible();
    await expect(page.locator('#mcActual')).toBeFocused();
    await expect(dialogo).toContainText('6 caracteres o más');

    // la nueva muy corta: no se llama a Auth
    await page.fill('#mcActual', 'actual1');
    await page.fill('#mcNueva', 'abc12');
    await page.click('#mcGuardar');
    await expect(page.locator('#mcMsg')).toHaveText('Le falta: 6 caracteres como mínimo.');
    await expect(page.locator('#mcNueva')).toHaveAttribute('aria-invalid', 'true');

    // "Mostrar" deja ver lo escrito
    await page.locator('#dClave [aria-controls="mcNueva"]').click();
    await expect(page.locator('#mcNueva')).toHaveAttribute('type', 'text');
    await expect(page.locator('#dClave [aria-controls="mcNueva"]')).toHaveAttribute('aria-pressed', 'true');

    // la actual equivocada: no cambia nada
    await page.fill('#mcActual', 'equivocada1');
    await page.fill('#mcNueva', 'nueva1');
    await page.click('#mcGuardar');
    await expect(page.locator('#mcMsg')).toHaveText('La contraseña actual no es esa.');
    await expect(page.locator('#mcActual')).toHaveAttribute('aria-invalid', 'true');
    expect(await puedeEntrar(email, 'actual1')).toBe(true);

    // bien: la cambia, lo dice y limpia los campos
    await page.fill('#mcActual', 'actual1');
    await page.fill('#mcNueva', 'nueva1');
    await page.click('#mcGuardar');
    await expect(page.locator('#mcMsg')).toHaveText('Listo: tu contraseña cambió. La próxima vez entra con la nueva.');
    await expect(page.locator('#mcActual')).toHaveValue('');
    await expect(page.locator('#mcNueva')).toHaveValue('');
    expect(await puedeEntrar(email, 'actual1')).toBe(false);
    expect(await puedeEntrar(email, 'nueva1')).toBe(true);

    // Cerrar, y la sesión en uso sigue: al recargar no pide entrar
    await page.click('#mcCerrar');
    await expect(dialogo).toBeHidden();
    await page.reload();
    await page.waitForSelector('#hKpis .hk');
    await expect(page.locator('#acceso')).toBeHidden();

    // Auth anota en la consola el 400 de la clave actual equivocada: es el esperado
    expect(errores.filter((e) => !/status of 400/.test(e))).toEqual([]);
  });
}

/* ---------- 3. el admin cambia la clave: se cierran las sesiones ---------- */

test('cuando el admin le cambia la clave a alguien, su sesión abierta en otra página pierde el acceso al recargar',
  async ({ page, browser }) => {
  const { usuario, email } = await cuentaNueva('admin', 'vieja1');
  const vieja = await entrarPorApi(email, 'vieja1');

  // la persona tiene el Radar abierto en otro navegador
  const otro = await browser.newContext();
  const p2 = await otro.newPage();
  const errores2 = await abrirConSesion(p2, vieja, 'a');

  // el admin le cambia la clave en Ajustes → Usuarios (B)
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  const errores = await abrirRadar(page, { rol: 'admin' });
  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  const fila = page.locator(`#cfgUsuarios tr[data-usuario="${usuario}"]`);
  await expect(fila).toBeVisible();
  // la propia clave no se cambia acá (cerraría la sesión en uso): para eso está "Cambiar mi contraseña"
  await expect(page.locator('#cfgUsuarios tr[data-usuario="ficticio.admin"]').getByRole('button', { name: 'Cambiar contraseña' })).toBeDisabled();
  await fila.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await page.fill('#usrNueva', 'nueva1');
  await page.locator('tr.usr-editor').getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.locator('#avisos')).toContainText(`Contraseña de ${usuario} cambiada`);

  // la sesión vieja ya no sirve: ni para renovar el token...
  const { url, clave } = supabaseLocal();
  const renovar = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST', headers: { apikey: clave, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: vieja.refresh_token }),
  });
  expect(renovar.ok).toBe(false);
  // ...ni para seguir en el Radar: al recargar pide entrar y no deja la sesión en el navegador
  await p2.reload();
  await expect(p2.locator('#accEntrar')).toBeVisible();
  await expect(p2.locator('header')).toBeHidden();
  expect(await p2.evaluate((k) => localStorage.getItem(k), CLAVE_SESION)).toBeNull();
  // con la clave nueva entra
  expect(await puedeEntrar(email, 'nueva1')).toBe(true);

  // Auth responde 403 (session_not_found) a la sesión cerrada y el navegador lo anota: es el esperado
  expect(errores2.filter((e) => !/status of 403/.test(e))).toEqual([]);
  expect(errores).toEqual([]);
  await otro.close();
});
