// S76 — Segundo factor para admins (docs/historia/slices/S76-segundo-factor-y-sesiones.md), con "Exigir código a los admins"
// ENCENDIDO. Cambia config_equipo (una sola fila), así que corre en su propio proyecto de playwright.config.mjs
// (`segundo-factor`): al final, después de `config-compartida`, solo y en serie. Lo deja apagado, como lo trae el seed
// local (las sesiones de prueba del globalSetup entran solo con la clave, aal1).
//
//   1. Con la exigencia encendida, un admin que entró solo con la clave (aal1) no administra: la función responde 403
//      "Confirma tu código…" y la base tampoco le deja nada de admin (rol_actual lo cuenta como equipo).
//   2. Un admin sin código, al entrar, ve "Activa tu código de verificación" (QR + clave) y no pasa sin confirmarlo;
//      con el código confirmado (aal2) entra, administra usuarios y ve Seguridad en Ajustes.
//   3. La próxima vez, después de la clave se le pide el código.
//   4. Nadie se queda afuera: otro admin (aal2) le quita el código a quien perdió el teléfono (quitar_factor), lo que
//      cierra sus sesiones; el propio no se quita.
//   5. Un admin con código cambia su propia contraseña (Más → Cambiar mi contraseña) y sigue en aal2: la clave actual
//      se verifica en un cliente aparte, no en la sesión de la pestaña.
//   6. El interruptor "Exigir código a los admins" lo apaga un admin con código; un admin aal1 no puede apagarlo.
//      Apagado, un admin sin código administra con aal1, pero uno que ya activó el suyo no (S104, SB-04).
//
// Cuentas sintéticas (e2e.s76.*). El código lo calcula el test con la clave que muestra la pantalla (scripts/totp.js).
import { test, expect } from '@playwright/test';
import { enRadar } from './radar.mjs';
import { supabaseLocal } from './sesiones.mjs';
import { codigoNuevo, funcion, api, refrescar, activarPorApi, aalDe, crearCuentas, entrarPorPantalla,
  sesionDeLaPagina, CLAVE_PRUEBA } from './codigo.mjs';

test.describe.configure({ mode: 'serial' });

const SIN_CODIGO = 'Confirma tu código de verificación para administrar usuarios.';
const cuentas = crearCuentas('fa');
let admin = null;          // la cuenta admin sintética
let secreto = '', usado = '';
let tokenAal2 = '';        // su access token con el código confirmado

// La exigencia en la base, con la clave secreta del stack local (la CI la pone en SUPABASE_SECRET_KEY) como último
// recurso: si un test falla a mitad, la fila no queda encendida para la próxima corrida local.
const ponerExigencia = async (valor) => {
  const { url } = supabaseLocal();
  const secreta = process.env.SUPABASE_SECRET_KEY || '';
  if (!secreta) return false;
  const r = await fetch(`${url}/rest/v1/config_equipo?id=eq.true`, {
    method: 'PATCH',
    headers: { apikey: secreta, ...(secreta.split('.').length === 3 ? { Authorization: `Bearer ${secreta}` } : {}),
      'Content-Type': 'application/json' },
    body: JSON.stringify({ exigir_codigo_admins: valor }),
  });
  return r.ok;
};
const exigencia = async (token) => (await api('config_equipo?select=exigir_codigo_admins', token)).filas?.[0]?.exigir_codigo_admins;
const tokenSeed = () => JSON.parse(process.env.__RADAR_SESIONES).admin.access_token;

test.beforeAll(async () => {
  // con la exigencia apagada (seed), el admin del seed crea las cuentas de prueba
  admin = await cuentas.nueva('admin', { rol: 'admin' });
  // y la enciende por la Data API: apagada, un admin aal1 sí puede
  const r = await api('config_equipo?id=eq.true', tokenSeed(), { metodo: 'PATCH', cuerpo: { exigir_codigo_admins: true } });
  expect(r.status).toBe(200);
  expect(r.filas?.[0]?.exigir_codigo_admins).toBe(true);
});

test.afterAll(async () => {
  // apagarla: primero como lo haría un admin con código; si no hubo, con la clave secreta del stack local
  if (tokenAal2) await api('config_equipo?id=eq.true', tokenAal2, { metodo: 'PATCH', cuerpo: { exigir_codigo_admins: false } });
  if ((await exigencia(tokenSeed())) !== false) await ponerExigencia(false);
  await cuentas.eliminar('admin');
});

test('con la exigencia encendida, un admin con solo la clave (aal1) no administra: ni la función ni la base', async () => {
  expect(aalDe(tokenSeed())).toBe('aal1');
  expect(await funcion('admin', { accion: 'listar' })).toMatchObject({ status: 403, cuerpo: { error: SIN_CODIGO } });
  const crear = await funcion('admin', { accion: 'crear', usuario: 'e2e.s76.no.debe', clave: CLAVE_PRUEBA, rol: 'equipo' });
  expect(crear.status).toBe(403);
  // la base lo cuenta como equipo: no lee la actividad de nadie, no ve a los demás miembros, no cambia la configuración
  expect((await api('actividad?select=id&limit=1', tokenSeed())).filas).toEqual([]);
  expect((await api('miembros?select=email', tokenSeed())).filas).toHaveLength(1);
  const apagar = await api('config_equipo?id=eq.true', tokenSeed(), { metodo: 'PATCH', cuerpo: { exigir_codigo_admins: false } });
  expect(apagar.filas).toEqual([]);
  expect(await exigencia(tokenSeed())).toBe(true);
});

test('un admin sin código ve "Activa tu código" al entrar y no pasa sin confirmarlo; con el código, entra y administra', async ({ page }) => {
  test.setTimeout(120_000);
  const errores = await entrarPorPantalla(page, admin.usuario);
  await expect(page.locator('#accActivar')).toBeVisible();
  await expect(page.locator('#accActivar h1')).toHaveText('Activa tu código de verificación');
  await expect(page.locator('#accActivarQr')).toBeVisible();
  await expect(page.locator('#accActivarQr')).toHaveAttribute('src', /^data:image\/svg\+xml/);
  await expect(page.locator('#hKpis .hk')).toHaveCount(0);
  secreto = (await page.locator('#accActivarClave').textContent()).trim();
  expect(secreto).toMatch(/^[A-Z2-7]{16,}$/);

  // mientras no lo confirma, su sesión es aal1 y la función no lo deja administrar
  const s1 = await sesionDeLaPagina(page);
  expect(aalDe(s1.access_token)).toBe('aal1');
  expect((await funcion(s1.access_token, { accion: 'listar' })).status).toBe(403);

  // un código equivocado no lo deja pasar
  const malo = String((Number(await codigoNuevo(secreto)) + 1) % 1_000_000).padStart(6, '0');
  await page.fill('#accActivarIn', malo);
  await page.click('#accActivarBtn');
  await expect(page.locator('#accActivarMsg')).toHaveText('Ese código no sirve. Escribe el que muestra tu app ahora (cambia cada 30 segundos).');
  await expect(page.locator('#accActivar')).toBeVisible();

  usado = await codigoNuevo(secreto);
  await page.fill('#accActivarIn', usado);
  await page.click('#accActivarBtn');
  await page.waitForSelector('#hKpis .hk');
  const s2 = await sesionDeLaPagina(page);
  expect(aalDe(s2.access_token)).toBe('aal2');
  tokenAal2 = s2.access_token;

  // con aal2 la función responde, y la lista dice que tiene código
  const lista = await funcion(tokenAal2, { accion: 'listar' });
  expect(lista.status).toBe(200);
  expect(lista.cuerpo.usuarios.find(u => u.usuario === admin.usuario)).toMatchObject({ con_codigo: true, yo: true });

  // Ajustes (B): Seguridad con la exigencia encendida y Usuarios con "Con código"
  await enRadar(page, () => irA('cfg'));
  await expect(page.locator('#cfgSeguridad')).toBeVisible();
  await expect(page.locator('#cfgExigirCodigo')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#cfgInactividad')).toHaveValue('12');
  await expect(page.locator(`#usrTabla tr[data-usuario="${admin.usuario}"] .usr-codigo`)).toHaveText('Con código');
  expect(errores).toEqual([]);
});

test('la próxima vez, después de la clave se pide el código', async ({ page }) => {
  test.setTimeout(90_000);
  const errores = await entrarPorPantalla(page, admin.usuario);
  await expect(page.locator('#accCodigo')).toBeVisible();
  await expect(page.locator('#accActivar')).toBeHidden();
  await page.fill('#accCodigoIn', '');
  await page.click('#accCodigoBtn');
  await expect(page.locator('#accCodigoMsg')).toHaveText('Escribe el código de 6 números de tu app.');
  usado = await codigoNuevo(secreto, usado);
  await page.fill('#accCodigoIn', usado);
  await page.click('#accCodigoBtn');
  await page.waitForSelector('#hKpis .hk');
  const s = await sesionDeLaPagina(page);
  expect(aalDe(s.access_token)).toBe('aal2');
  tokenAal2 = s.access_token;
  expect(errores).toEqual([]);
});

test('nadie se queda afuera: otro admin con código le quita el suyo a quien perdió el teléfono', async () => {
  test.setTimeout(90_000);
  // otro admin, con su código activado por la API
  const otro = await cuentas.nueva('otro', { rol: 'admin', admin: tokenAal2 });
  const { sesion } = await activarPorApi(await otro.entrar());
  expect(aalDe(sesion.access_token)).toBe('aal2');

  // el propio no se quita
  expect(await funcion(tokenAal2, { accion: 'quitar_factor', usuario: admin.usuario }))
    .toMatchObject({ status: 400, cuerpo: { error: expect.stringMatching(/otro admin/) } });
  // el del otro sí: se borra y sus sesiones se cierran
  expect(await funcion(tokenAal2, { accion: 'quitar_factor', usuario: otro.usuario }))
    .toMatchObject({ status: 200, cuerpo: { ok: true, quitados: 1 } });
  expect((await refrescar(sesion.refresh_token)).status).toBeGreaterThanOrEqual(400);
  const lista = await funcion(tokenAal2, { accion: 'listar' });
  expect(lista.cuerpo.usuarios.find(u => u.usuario === otro.usuario).con_codigo).toBe(false);

  // al volver a entrar, como admin y con la exigencia encendida, tiene que activarlo de nuevo (su sesión es aal1)
  const nueva = await otro.entrar();
  expect(aalDe(nueva.access_token)).toBe('aal1');
  expect((await funcion(nueva.access_token, { accion: 'listar' })).status).toBe(403);

  // y quedó en Auditoría a nombre de quien lo hizo
  const filas = (await api(`actividad?select=tipo,detalle&tipo=eq.admin_quitar_factor&order=id.desc&limit=5`, tokenAal2)).filas;
  expect(filas.some(f => f.detalle?.usuario === otro.usuario)).toBe(true);
});

test('un admin con código cambia su propia contraseña y sigue en aal2 (sin perder lo de admin)', async ({ page }) => {
  test.setTimeout(90_000);
  const errores = await entrarPorPantalla(page, admin.usuario);
  await expect(page.locator('#accCodigo')).toBeVisible();
  usado = await codigoNuevo(secreto, usado);
  await page.fill('#accCodigoIn', usado);
  await page.click('#accCodigoBtn');
  await page.waitForSelector('#hKpis .hk');
  const antes = await sesionDeLaPagina(page);
  expect(aalDe(antes.access_token)).toBe('aal2');

  await page.click('#navMas');
  await page.click('#bClave');
  await expect(page.locator('#dClave')).toBeVisible();
  // la actual equivocada: nada cambia y la sesión de la pestaña sigue siendo la misma (aal2)
  await page.fill('#mcActual', 'equivocada-1');
  await page.fill('#mcNueva', 'clave-s76-nueva');
  await page.click('#mcGuardar');
  await expect(page.locator('#mcMsg')).toHaveText('La contraseña actual no es esa.');
  expect((await sesionDeLaPagina(page)).access_token).toBe(antes.access_token);
  // bien: cambia, y la sesión en uso sigue en aal2 (sin signInWithPassword en la pestaña: Auth la habría bajado a aal1)
  await page.fill('#mcActual', CLAVE_PRUEBA);
  await page.fill('#mcNueva', 'clave-s76-nueva');
  await page.click('#mcGuardar');
  await expect(page.locator('#mcMsg')).toHaveText('Listo: tu contraseña cambió. La próxima vez entra con la nueva.');
  const despues = await sesionDeLaPagina(page);
  expect(aalDe(despues.access_token)).toBe('aal2');
  expect((await funcion(despues.access_token, { accion: 'listar' })).status).toBe(200);
  // y la vuelve a dejar como estaba, para los tests que siguen
  await page.fill('#mcActual', 'clave-s76-nueva');
  await page.fill('#mcNueva', CLAVE_PRUEBA);
  await page.click('#mcGuardar');
  await expect(page.locator('#mcMsg')).toHaveText('Listo: tu contraseña cambió. La próxima vez entra con la nueva.');
  await page.click('#mcCerrar');
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  tokenAal2 = (await sesionDeLaPagina(page)).access_token;
  expect(aalDe(tokenAal2)).toBe('aal2');
  // Auth anota en la consola el 400 de la clave actual equivocada: es el esperado
  expect(errores.filter((e) => !/status of 400/.test(e))).toEqual([]);
});

test('Ajustes → Seguridad: un admin con código apaga la exigencia y cambia las horas de inactividad', async ({ page }) => {
  test.setTimeout(90_000);
  await entrarPorPantalla(page, admin.usuario);
  await expect(page.locator('#accCodigo')).toBeVisible();
  usado = await codigoNuevo(secreto, usado);
  await page.fill('#accCodigoIn', usado);
  await page.click('#accCodigoBtn');
  await page.waitForSelector('#hKpis .hk');
  tokenAal2 = (await sesionDeLaPagina(page)).access_token;
  await enRadar(page, () => irA('cfg'));

  // horas fuera de rango: se dice, no se guarda (el campo tiene maxlength=2: '100' quedaría en '10', que es válido)
  await page.fill('#cfgInactividad', '99');
  await page.click('#segGuardar');
  await expect(page.locator('#segMsg')).toHaveText('Tiene que ser entre 1 y 72 horas.');
  await page.fill('#cfgInactividad', '8');
  await page.click('#segGuardar');
  await expect(page.locator('#segMsg')).toHaveText('Listo: una sesión sin uso se cierra a las 8 horas.');
  await expect.poll(async () => (await api('config_equipo?select=inactividad_horas', tokenAal2)).filas?.[0]?.inactividad_horas).toBe(8);

  await page.click('#cfgExigirCodigo');
  await expect(page.locator('#cfgExigirCodigo')).toHaveAttribute('aria-checked', 'false');
  await expect.poll(() => exigencia(tokenAal2)).toBe(false);
  // apagada, el admin del seed (aal1) vuelve a administrar
  expect((await funcion('admin', { accion: 'listar' })).status).toBe(200);
  // S104 (SB-04): pero quien ya activó su código no administra solo con la contraseña, como en la base
  const soloClave = await admin.entrar();
  expect(aalDe(soloClave.access_token)).toBe('aal1');
  expect(await funcion(soloClave.access_token, { accion: 'listar' })).toMatchObject({ status: 403, cuerpo: { error: SIN_CODIGO } });

  // las horas vuelven a 12 (las del seed)
  await page.fill('#cfgInactividad', '12');
  await page.click('#segGuardar');
  await expect.poll(async () => (await api('config_equipo?select=inactividad_horas', tokenAal2)).filas?.[0]?.inactividad_horas).toBe(12);

  // S82: los días de la sesión mantenida se guardan en config_equipo, y vuelven a 30 (los del seed)
  const dias = async () => (await api('config_equipo?select=sesion_dias', tokenAal2)).filas?.[0]?.sesion_dias;
  expect(await dias()).toBe(30);
  await page.fill('#cfgSesionDias', '45');
  await page.click('#segDiasGuardar');
  await expect(page.locator('#segDiasMsg')).toHaveText('Listo: una sesión mantenida pide la contraseña de nuevo a los 45 días.');
  await expect.poll(dias).toBe(45);
  await page.fill('#cfgSesionDias', '30');
  await page.click('#segDiasGuardar');
  await expect.poll(dias).toBe(30);
});
