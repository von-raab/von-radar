// S54 · Listas para el cliente (docs/slices/S54-listas-cliente.md, PRD v3 §2 fila 2 y §3).
//
//   * Desde la propuesta abierta en Scouting (B), "Compartir con el cliente" crea el enlace /p/lista/<token>.
//   * Sin sesión, a 390 px, el cliente ve los creadores de la selección (sin contacto ni tarifas), marca Sí / No /
//     Duda con comentario (se guarda al instante y lo dice) y confirma la selección.
//   * En el Radar aparecen las respuestas (en vivo) y la propuesta queda 'aprobada'.
//   * Un enlace revocado no deja responder (ni abriéndolo, ni si lo revocan con la página abierta); por la API,
//     una persona ajena se rechaza y anon no lee las tablas.
//   * En A no hay panel; a 1440 px la página pública no se desborda.
// Datos sintéticos: una propuesta por test con la selección de la propuesta "de moda" del seed (ig:sintetica_01,
// ig:sintetica_02, tt:sintetica_03), con nombre único, que se borra al final (enlaces y respuestas caen en cascada).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna } from './radar.mjs';
import { escribirBase, leerBase, sesionDe, supabaseLocal } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const unico = () => `Prueba S54 ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const SELECCION = ['ig:sintetica_01', 'ig:sintetica_02', 'tt:sintetica_03'];
const RPC_PUBLICAS = ['/rest/v1/rpc/enlace_publico_estado', '/rest/v1/rpc/lista_publica', '/rest/v1/rpc/responder_lista',
  '/rest/v1/rpc/confirmar_lista'];

const crearPropuesta = async () => {
  const nombre = unico();
  const { status, filas } = await escribirBase('propuestas', { cuerpo: {
    nombre, estado: 'enviada', seleccion: SELECCION,
    brief: { cli: 'Cliente Ficticio A', camp: nombre, porque: { 'ig:sintetica_01': 'Su audiencia calza con la marca.' } },
  } });
  expect(status).toBe(201);
  return filas[0].id;
};
const borrarPropuesta = id => escribirBase(`propuestas?id=eq.${id}`, { metodo: 'DELETE' });

const rpc = async (nombre, cuerpo, rol = null) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json',
      ...(rol ? { Authorization: `Bearer ${sesionDe(rol).access_token}` } : {}) },
    body: JSON.stringify(cuerpo),
  });
};
const crearEnlaceApi = async propuestaId => {
  const r = await rpc('crear_enlace_publico', { p_tipo: 'lista', p_propuesta_id: propuestaId }, 'equipo');
  expect(r.status).toBe(200);
  return r.json();
};

// Abre la propuesta en Scouting (B) como lo hace "Propuestas guardadas".
const abrirPropuesta = (page, id) => enRadar(page, async (pid) => {
  await irA('scout');
  scAbrirPropuesta(scPropuestas().find(x => x.id === pid));
}, id);

// Una página sin sesión: devuelve los errores y las peticiones.
const abrirPublica = async (page, ruta) => {
  const errores = [];
  const pedidos = [];
  await bloquearRedExterna(page, errores);
  page.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('pageerror', e => errores.push(String(e)));
  page.on('request', r => pedidos.push(new URL(r.url()).pathname));
  await page.goto(ruta);
  await expect(page.locator('#pub')).not.toHaveAttribute('data-estado', 'cargando');
  return { errores, pedidos };
};
const tarjeta = (page, id) => page.locator(`.pl-tarjeta[data-creador="${id}"]`);

test('54.1 · se comparte desde la propuesta (B); el cliente responde a 390 px y confirma; el Radar ve las respuestas y la propuesta aprobada', async ({ page, browser }) => {
  const pid = await crearPropuesta();
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await abrirPropuesta(page, pid);
    const panel = page.locator('#scCliente');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.lc-estado')).toHaveText('Enviada');
    await expect(panel.locator('.lc-vacio')).toContainText('Todavía no hay respuestas');

    // Compartir con el cliente → el componente de S53 → crear el enlace
    await panel.locator('[data-lc="compartir"]').click();
    await expect(panel.locator('[data-lc="compartir"]')).toHaveAttribute('aria-expanded', 'true');
    const comp = panel.locator('#scClienteEnlace');
    await comp.locator('[data-accion="enlace-crear"]').click();
    const url = await comp.locator('[data-enlace-url]').inputValue();
    expect(url).toMatch(/\/p\/lista\/[A-Za-z0-9_-]{43}$/);

    // el cliente, sin sesión, en el celular
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const cli = await ctx.newPage();
    const { errores: e2, pedidos } = await abrirPublica(cli, new URL(url).pathname);
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    await expect(cli.locator('h1')).toHaveText('Selección de creadores');
    await expect(cli.locator('.pl-tarjeta')).toHaveCount(3);
    await expect(cli.locator('.pl-usuario')).toHaveText(['@sintetica_01', '@sintetica_02', '@sintetica_03']);
    await expect(tarjeta(cli, 'ig:sintetica_01').locator('.pl-porque')).toContainText('Su audiencia calza con la marca.');
    await expect(tarjeta(cli, 'ig:sintetica_01').locator('.pl-red')).toContainText('Instagram');
    // nada de contacto ni tarifa (el seed tiene contactos sintéticos de las personas pares)
    const texto = await cli.locator('#pub').innerText();
    for (const prohibido of ['FICTICIO-', '@example.com', 'Calle Ficticia', '+00 ', 'Tarifa', 'tarifa']) {
      expect(texto).not.toContain(prohibido);
    }
    const { ancho, doc } = await cli.evaluate(() => ({ ancho: innerWidth, doc: document.documentElement.scrollWidth }));
    expect(doc).toBeLessThanOrEqual(ancho);
    await expect(cli.locator('[data-pl="confirmar"]')).toBeDisabled();
    await expect(cli.locator('.pl-nota')).toContainText('faltan 3');

    // Sí con comentario: se guarda al instante y lo dice
    await tarjeta(cli, 'ig:sintetica_01').locator('[data-decision="si"]').tap();
    await expect(tarjeta(cli, 'ig:sintetica_01').locator('[data-decision="si"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(tarjeta(cli, 'ig:sintetica_01').locator('.pl-estado')).toHaveText('Guardado');
    await tarjeta(cli, 'ig:sintetica_01').locator('textarea').fill('Nos encanta para primavera');
    await expect(tarjeta(cli, 'ig:sintetica_01').locator('.pl-estado')).toHaveText('Guardado');
    // No, también con comentario
    await tarjeta(cli, 'ig:sintetica_02').locator('[data-decision="no"]').tap();
    await tarjeta(cli, 'ig:sintetica_02').locator('textarea').fill('No calza con el tono');
    await tarjeta(cli, 'ig:sintetica_02').locator('textarea').blur();
    await expect(tarjeta(cli, 'ig:sintetica_02').locator('.pl-estado')).toHaveText('Guardado');
    await expect(cli.locator('#plResumen')).toHaveAttribute('data-resumen', '1 sí · 1 no · 0 duda · falta 1');

    // en el Radar, en vivo (Realtime), sin apretar nada
    await expect(panel.locator('[data-lc-persona="ig:sintetica_01"]')).toContainText('Sí', { timeout: 15000 });
    await expect(panel.locator('[data-lc-persona="ig:sintetica_01"]')).toContainText('Nos encanta para primavera', { timeout: 15000 });
    await expect(panel.locator('[data-lc-persona="ig:sintetica_02"] .lc-dec')).toHaveText('No', { timeout: 15000 });
    await expect(panel.locator('[data-lc-persona="tt:sintetica_03"] .lc-dec')).toHaveText('Sin responder');

    // Duda en el último → ya se puede confirmar
    await tarjeta(cli, 'tt:sintetica_03').locator('[data-decision="duda"]').tap();
    await expect(tarjeta(cli, 'tt:sintetica_03').locator('.pl-estado')).toHaveText('Guardado');
    await expect(cli.locator('[data-pl="confirmar"]')).toBeEnabled();
    await cli.locator('[data-pl="confirmar"]').tap();
    await expect(cli.locator('.pl-pregunta')).toContainText('¿Confirmas la selección?');
    await cli.locator('[data-pl="confirmar-si"]').tap();
    await expect(cli.locator('.pl-confirmada')).toContainText('Selección confirmada');
    await expect(cli.locator('.pl-op').first()).toBeDisabled();
    await expect(cli.locator('textarea').first()).toBeDisabled();

    // solo las RPC públicas; ninguna tabla, nada guardado en el navegador
    expect([...new Set(pedidos.filter(p => p.startsWith('/rest/')))].every(p => RPC_PUBLICAS.includes(p))).toBe(true);
    expect(await cli.evaluate(() => Object.keys(localStorage))).toEqual([]);
    expect(e2).toEqual([]);

    // en la base
    const filas = await leerBase(`respuestas_cliente?select=persona_id,decision,comentario&propuesta_id=eq.${pid}&order=persona_id`);
    expect(filas).toEqual([
      { persona_id: 'ig:sintetica_01', decision: 'si', comentario: 'Nos encanta para primavera' },
      { persona_id: 'ig:sintetica_02', decision: 'no', comentario: 'No calza con el tono' },
      { persona_id: 'tt:sintetica_03', decision: 'duda', comentario: null },
    ]);
    const [prop] = await leerBase(`propuestas?select=estado&id=eq.${pid}`);
    expect(prop.estado).toBe('aprobada');

    // y en el Radar: aprobada y confirmada (Actualizar lee todo de nuevo)
    await panel.locator('[data-lc="actualizar"]').click();
    await expect(panel.locator('.lc-estado')).toHaveText('Aprobada por el cliente');
    await expect(panel.locator('.lc-confirmada')).toContainText('El cliente confirmó la selección');
    await expect(panel.locator('.lc-resumen')).toHaveText('1 sí · 1 no · 1 duda');
    expect(await enRadar(page, () => scActual().estado)).toBe('aprobada');
    // la propuesta abierta tomó la versión nueva: guardar después no choca con lo que hizo el cliente
    await enRadar(page, () => { $('scCamp').value += ' bis'; $('scCamp').dispatchEvent(new Event('input')); return scGuardarYa(); });
    await expect(page.locator('#scConflicto')).toBeHidden();
    expect(errores).toEqual([]);
    await ctx.close();
  } finally {
    await borrarPropuesta(pid);
  }
});

test('54.2 · un enlace revocado no deja responder; por la API, persona ajena rechazada y anon no lee las tablas', async ({ browser }) => {
  const pid = await crearPropuesta();
  try {
    const { id, token } = await crearEnlaceApi(pid);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const cli = await ctx.newPage();
    await abrirPublica(cli, `/p/lista/${token}`);
    await expect(cli.locator('.pl-tarjeta')).toHaveCount(3);

    // lo revocan con la página abierta (la misma sesión `equipo` que lo creó): el próximo toque no se guarda y la
    // página lo dice. select=id: escribirBase pide return=representation, y sin select PostgREST devolvería todas las
    // columnas, token_hash incluido, que un miembro no puede leer (403 aunque la RLS deje revocar).
    const rev = await escribirBase(`enlaces_publicos?id=eq.${id}&select=id`, { metodo: 'PATCH', cuerpo: { revocado_en: new Date().toISOString() } });
    expect(rev.status).toBe(200);
    await tarjeta(cli, 'ig:sintetica_01').locator('[data-decision="si"]').click();
    await expect(tarjeta(cli, 'ig:sintetica_01').locator('.pl-estado')).toContainText('No se guardó');
    await expect(cli.locator('#plBloqueo')).toContainText('ya no está activo');
    await expect(tarjeta(cli, 'ig:sintetica_02').locator('[data-decision="no"]')).toBeDisabled();
    await expect(cli.locator('[data-pl="confirmar"]')).toHaveCount(0);
    expect(await leerBase(`respuestas_cliente?select=id&propuesta_id=eq.${pid}`)).toEqual([]);

    // abrirlo de nuevo: "no válido", sin lista
    await cli.reload();
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'revocado');
    await expect(cli.locator('.pl-tarjeta')).toHaveCount(0);
    await ctx.close();

    // por la API, con el token revocado: nada
    expect((await rpc('responder_lista', { p_token: token, p_persona_id: 'ig:sintetica_01', p_decision: 'si' })).ok).toBe(false);
    expect((await rpc('lista_publica', { p_token: token })).ok).toBe(false);
    expect((await rpc('confirmar_lista', { p_token: token })).ok).toBe(false);

    // con un token válido: una persona que no está en la propuesta se rechaza
    const { token: otro } = await crearEnlaceApi(pid);
    expect((await rpc('responder_lista', { p_token: otro, p_persona_id: 'ig:sintetica_04', p_decision: 'si' })).ok).toBe(false);
    const ok = await rpc('responder_lista', { p_token: otro, p_persona_id: 'ig:sintetica_01', p_decision: 'duda', p_comentario: 'x' });
    expect(ok.status).toBe(200);
    expect(Object.keys(await ok.json()).sort()).toEqual(['comentario', 'decision', 'persona_id', 'updated_at']);
    // lo que devuelve la lista no trae contacto ni tarifa
    const lista = await (await rpc('lista_publica', { p_token: otro })).json();
    expect(Object.keys(lista).sort()).toEqual(['confirmada_en', 'creadores', 'disponible', 'fecha', 'nombre']);   // S75: disponible
    // `redes` (todas las redes del creador fundido, la principal primero): la agregó lista_publica_fundidos (#4)
    expect(Object.keys(lista.creadores[0]).sort()).toEqual(
      ['audiencia', 'comentario', 'decision', 'er', 'id', 'porque', 'red', 'redes', 'seguidores', 'tramo', 'usuario']);
    expect(JSON.stringify(lista)).not.toMatch(/FICTICIO-|@example\.com|Calle Ficticia|tarifa|rut|telefono/i);

    // anon no lee las tablas
    const { url, clave } = supabaseLocal();
    for (const tabla of ['respuestas_cliente', 'confirmaciones_cliente']) {
      const r = await fetch(`${url}/rest/v1/${tabla}?select=*`, { headers: { apikey: clave } });
      expect(r.ok, tabla).toBe(false);
    }
  } finally {
    await borrarPropuesta(pid);
  }
});

test('54.3 · en A no aparece el panel; a 1440 px la página pública no se desborda', async ({ page, browser }) => {
  const pid = await crearPropuesta();
  try {
    await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '1'));
    const errores = await abrirRadar(page);
    await abrirPropuesta(page, pid);
    await expect(page.locator('#scActual')).toBeVisible();
    await expect(page.locator('#scCliente')).toBeHidden();
    expect(errores).toEqual([]);

    const { token } = await crearEnlaceApi(pid);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const cli = await ctx.newPage();
    const { errores: e2 } = await abrirPublica(cli, `/p/lista/${token}`);
    await expect(cli.locator('.pl-tarjeta')).toHaveCount(3);
    const { ancho, doc } = await cli.evaluate(() => ({ ancho: innerWidth, doc: document.documentElement.scrollWidth }));
    expect(doc).toBeLessThanOrEqual(ancho);
    const caja = await cli.locator('.pl-tarjeta').first().boundingBox();
    expect(caja.width).toBeLessThanOrEqual(640);
    expect(e2).toEqual([]);
    await ctx.close();
  } finally {
    await borrarPropuesta(pid);
  }
});
