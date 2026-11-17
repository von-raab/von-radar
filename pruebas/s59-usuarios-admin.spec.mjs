// S59 · Gestión de usuarios del admin (solo en B): en Ajustes → Usuarios, un admin crea un usuario con usuario y una
// clave básica de 6 caracteres, lo ve en la lista, le cambia la clave (con "Mostrar"), ese usuario entra por la
// pantalla de acceso con la clave nueva, le cambia el rol y lo elimina (con confirmación). Un miembro `equipo` no ve
// la sección, y la Edge Function admin-usuarios le responde 403 aunque la llame directo. En A tampoco aparece.
//
// Corre contra el Supabase local de la CI, con la función servida por el edge runtime (ver .github/workflows/ci.yml).
// El usuario es sintético (e2e.s59.<azar>@vonraab.com) y se borra al final aunque el test falle.
import { test, expect } from '@playwright/test';
import { abrirRadar, bloquearRedExterna, enRadar } from './radar.mjs';
import { supabaseLocal, sesionDe, entrarPorApi, leerBase, escribirBase, idDe, asignar } from './sesiones.mjs';
import { api } from './codigo.mjs';

const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page, opciones);
};
const irAAjustes = async (page) => {
  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  await expect(page.locator('#vCfg')).toBeVisible();
};

/** Llama a la función como lo haría el frontend, con la sesión de un rol. */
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

const USUARIO = `e2e.s59.${Math.random().toString(36).slice(2, 8)}`;
const EMAIL = `${USUARIO}@vonraab.com`;

test.afterAll(async () => {
  // Limpieza: si el test se cortó antes de eliminarlo, se elimina por la función.
  await funcion('admin', { accion: 'eliminar', usuario: USUARIO }).catch(() => null);
});

test('en B, el admin crea un usuario con clave de 6, le cambia la clave, ese usuario entra, cambia su rol y lo elimina',
  async ({ page, browser }) => {
  const errores = await abrirEnB(page, { rol: 'admin' });
  await irAAjustes(page);
  const seccion = page.locator('#cfgUsuarios');
  await expect(seccion).toBeVisible();
  await expect(seccion.locator('#usrTit')).toHaveText('Usuarios');
  // la lista trae a quien está usando el Radar, marcado y sin poder eliminarse ni quitarse el rol
  const yo = seccion.locator('tr[data-usuario="ficticio.admin"]');
  await expect(yo).toContainText('tú');
  await expect(yo.getByRole('button', { name: 'Eliminar' })).toBeDisabled();
  await expect(yo.getByRole('button', { name: 'Pasar a equipo' })).toBeDisabled();
  // S65: ni cambiarse la clave acá (cerraría su sesión): para eso está "Cambiar mi contraseña"
  await expect(yo.getByRole('button', { name: 'Cambiar contraseña' })).toBeDisabled();

  // S80: lo normal es crear por correo; acá se prueba la alternativa "Sin correo: definir una contraseña ahora"
  await expect(page.locator('#usrClave')).toBeHidden();
  await expect(page.locator('#usrCrear')).toHaveText('Crear y enviar correo');
  await page.getByLabel('Sin correo: definir una contraseña ahora').check();
  await expect(page.locator('#usrClave')).toBeVisible();
  await expect(page.locator('#usrCrear')).toHaveText('Crear usuario');
  // la validación de la pantalla: 5 caracteres no alcanzan, y no se llama a la función
  await page.fill('#usrUsuario', USUARIO);
  await page.fill('#usrClave', 'abc12');
  await page.click('#usrCrear');
  await expect(page.locator('#usrMsg')).toHaveText('La contraseña tiene que tener al menos 6 caracteres.');
  await expect(page.locator('#usrClave')).toHaveAttribute('aria-invalid', 'true');

  // "Mostrar" deja ver la clave mientras se escribe
  await page.fill('#usrClave', 'abc123');
  await page.locator('#usrForm [data-usr-ver]').click();
  await expect(page.locator('#usrClave')).toHaveAttribute('type', 'text');
  await expect(page.locator('#usrForm [data-usr-ver]')).toHaveAttribute('aria-pressed', 'true');
  await page.fill('#usrNombre', 'Prueba Sintética S59');
  await page.selectOption('#usrRol', 'equipo');
  await page.click('#usrCrear');
  await expect(page.locator('#usrMsg')).toContainText(`${USUARIO} ya puede entrar`);
  await expect(page.locator('#avisos')).toContainText(`Usuario ${USUARIO} creado`);
  const fila = seccion.locator(`tr[data-usuario="${USUARIO}"]`);
  await expect(fila).toContainText('Prueba Sintética S59');
  await expect(fila).toContainText('Equipo');
  await expect(fila).toContainText('Nunca entró');
  await expect(page.locator('#usrUsuario')).toHaveValue('');
  expect(await puedeEntrar(EMAIL, 'abc123')).toBe(true);
  // S80: después de crear, el formulario vuelve a lo normal (por correo)
  await expect(page.locator('#usrClave')).toBeHidden();
  await page.getByLabel('Sin correo: definir una contraseña ahora').check();

  // crear el mismo otra vez: la función dice que ya existe
  await page.fill('#usrUsuario', USUARIO);
  await page.fill('#usrClave', 'otra12');
  await page.click('#usrCrear');
  await expect(page.locator('#usrMsg')).toHaveText('Ese usuario ya existe.');
  await page.fill('#usrUsuario', '');
  await page.getByLabel('Sin correo: definir una contraseña ahora').uncheck();
  await expect(page.locator('#usrClave')).toBeHidden();

  // cambiar la clave, en la misma fila
  await fila.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.locator('#usrNueva')).toBeFocused();
  await page.fill('#usrNueva', 'nueva6');
  await page.locator('tr.usr-editor [data-usr-ver]').click();
  await expect(page.locator('#usrNueva')).toHaveAttribute('type', 'text');
  await page.locator('tr.usr-editor').getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.locator('#avisos')).toContainText(`Contraseña de ${USUARIO} cambiada`);
  await expect(page.locator('tr.usr-editor')).toHaveCount(0);
  expect(await puedeEntrar(EMAIL, 'abc123')).toBe(false);

  // ese usuario entra por la pantalla de acceso con su usuario (sin @) y la clave nueva
  const otro = await browser.newContext();
  const p2 = await otro.newPage();
  const errores2 = [];
  await bloquearRedExterna(p2, errores2);
  p2.on('pageerror', (err) => errores2.push(String(err)));
  await p2.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  await p2.goto('/');
  await p2.fill('#accEmail', USUARIO);
  await p2.fill('#accClave', 'nueva6');
  await p2.click('#accEntrarBtn');
  await p2.waitForSelector('#hKpis .hk');
  expect(errores2).toEqual([]);
  await otro.close();

  // el rol: a admin y de vuelta a equipo
  await fila.getByRole('button', { name: 'Hacer admin' }).click();
  await expect(fila.locator('.usr-rol')).toHaveText('Admin');
  await expect(page.locator('#avisos')).toContainText(`${USUARIO} ahora es admin`);
  await fila.getByRole('button', { name: 'Pasar a equipo' }).click();
  await expect(fila.locator('.usr-rol')).toHaveText('Equipo');
  // ya entró: el último acceso dejó de ser "Nunca entró"
  await expect(fila.locator('.usr-acceso')).toContainText('Hoy');

  // eliminar: primero pide confirmación en la fila; Cancelar no hace nada
  await fila.getByRole('button', { name: 'Eliminar' }).click();
  await expect(fila).toContainText(`¿Eliminar a ${USUARIO}?`);
  await fila.getByRole('button', { name: 'Cancelar' }).click();
  await expect(fila.getByRole('button', { name: 'Eliminar' })).toBeVisible();
  await fila.getByRole('button', { name: 'Eliminar' }).click();
  await fila.getByRole('button', { name: 'Sí, eliminar' }).click();
  await expect(page.locator('#avisos')).toContainText(`Usuario ${USUARIO} eliminado`);
  await expect(seccion.locator(`tr[data-usuario="${USUARIO}"]`)).toHaveCount(0);
  expect(await puedeEntrar(EMAIL, 'nueva6')).toBe(false);

  // el 409 de "Ese usuario ya existe" lo anota el navegador en la consola: es el esperado
  expect(errores.filter(e => !/status of 409/.test(e))).toEqual([]);
});

// Eliminar a quien firmó cosas: las firmas de la base (created_by, hecho_por) reponían el valor anterior en el
// `on delete set null` de su cuenta y Auth no la podía borrar ("No se pudo eliminar la cuenta"). Migración
// firmas_de_cuentas_borradas; pgTAP 17_eliminar_usuario.test.sql.
test('eliminar a quien creó una campaña y marcó una tarea: la campaña sigue, sin autor, y quien quedó a cargo la sigue', async () => {
  const usuario = `e2e.baja.${Math.random().toString(36).slice(2, 8)}`;
  const email = `${usuario}@vonraab.com`;
  const clave = 'clave-baja-prueba';
  const id = `e2e-baja-${Date.now()}`;
  expect((await funcion('admin', { accion: 'crear', usuario, clave, rol: 'equipo' })).status).toBe(201);
  try {
    const s = await entrarPorApi(email, clave);
    const camp = await api('campanas', s.access_token, { metodo: 'POST', cuerpo: { id, nombre: `E2E baja ${id}`, origen: 'radar' } });
    expect(camp.status).toBe(201);
    expect(camp.filas[0].created_by).toBe(s.user.id);
    const paso = await api('campana_pasos', s.access_token,
      { metodo: 'POST', cuerpo: { campana_id: id, paso: 'Tarea de prueba', hecho_at: new Date().toISOString() } });
    expect(paso.status).toBe(201);
    expect(paso.filas[0].hecho_por).toBe(s.user.id);
    // lo que pide el runbook antes de eliminar (S81): dejar a otra persona a cargo
    await asignar({ campana_id: id }, 'equipo2');

    const r = await funcion('admin', { accion: 'eliminar', usuario });
    expect(r.status, JSON.stringify(r.cuerpo)).toBe(200);
    expect(await puedeEntrar(email, clave)).toBe(false);
    const [c] = await leerBase(`campanas?select=nombre,created_by,updated_by&id=eq.${id}`, { rol: 'equipo2' });
    expect(c).toEqual({ nombre: `E2E baja ${id}`, created_by: null, updated_by: null });
    const [t] = await leerBase(`campana_pasos?select=hecho_at,hecho_por&campana_id=eq.${id}`, { rol: 'equipo2' });
    expect(t.hecho_at).not.toBeNull();
    expect(t.hecho_por).toBeNull();
    // quien quedó a cargo la sigue editando, a su nombre; nadie queda como autor
    const ed = await escribirBase(`campanas?id=eq.${id}`, { rol: 'equipo2', metodo: 'PATCH', cuerpo: { nombre: `E2E baja ${id} (sigue)` } });
    expect(ed.status).toBe(200);
    expect(ed.filas[0]).toMatchObject({ created_by: null, updated_by: idDe('equipo2') });
  } finally {
    await funcion('admin', { accion: 'eliminar', usuario }).catch(() => null);
    await escribirBase(`campanas?id=eq.${id}`, { rol: 'admin', metodo: 'DELETE' }).catch(() => null);
  }
});

test('un miembro equipo no llega a Ajustes ni a Usuarios en B, y la función le responde 403', async ({ page }) => {
  const errores = await abrirEnB(page, { rol: 'equipo' });
  // S79: Ajustes es solo de admin; ni el atajo de la barra ni irA lo llevan
  await expect(page.locator('#bSecciones [data-ir-b="cfg"]')).toBeHidden();
  await enRadar(page, () => irA('cfg'));
  await expect(page.locator('#vHome')).toBeVisible();
  await expect(page.locator('#vCfg')).toBeHidden();
  await expect(page.locator('#cfgUsuarios')).toBeHidden();
  await expect(page.locator('#usrForm')).toHaveCount(0);
  const r = await funcion('equipo', { accion: 'crear', usuario: 'e2e.s59.nopuede', clave: 'abcdef', rol: 'admin' });
  expect(r.status).toBe(403);
  expect(r.cuerpo?.error).toBe('Solo un admin puede administrar usuarios.');
  expect(await puedeEntrar('e2e.s59.nopuede@vonraab.com', 'abcdef')).toBe(false);
  expect(errores).toEqual([]);
});

test('en A, ni siquiera un admin ve la sección Usuarios', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });
  await page.click('#navMas');
  await page.locator('#menuMas [data-ir="cfg"]').click();
  await expect(page.locator('#vCfg')).toBeVisible();
  await expect(page.locator('#cfgSalida .cfgrid').first()).toBeVisible();
  await expect(page.locator('#cfgUsuarios')).toBeHidden();
  expect(errores).toEqual([]);
});

test('la función rechaza un pedido sin sesión (401)', async () => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/functions/v1/admin-usuarios`, {
    method: 'POST', headers: { apikey: clave, 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'listar' }),
  });
  expect(r.status).toBe(401);
});
