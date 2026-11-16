// Bugs de las páginas públicas (revisión de código del 2026-11-16, PR "Bugs: páginas públicas y enlaces").
//
//   * #1  La lista guarda lo que ve el cliente: "Sí" y enseguida "No" con la red lenta deja "No" en la base; con
//         "Duda", escribir un comentario y tocar "Sí" deja "Sí" (el guardado del comentario al salir del campo no lo
//         pisa).
//   * #4  Una persona fundida (una fila por red) es un creador con las mismas cifras que en el Radar: seguidores
//         sumados, tramo de la suma, ER ponderado y las dos redes.
//   * #11 Si el equipo saca a un creador con la lista abierta, su tarjeta lo dice y el cliente igual confirma.
//   * #19 Si el archivo de la página no llega, queda "No pudimos abrir el enlace" con "Reintentar", que la abre.
// (#2, el link de "Compartir reporte" tras repintar, va en s57-reporte-final.spec.mjs.)
// Datos sintéticos: propuestas con la selección del seed (o personas creadas acá, con un sufijo de esta corrida) que
// se borran al final; los enlaces y las respuestas caen en cascada.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna } from './radar.mjs';
import { escribirBase, leerBase, sesionDe, supabaseLocal } from './sesiones.mjs';

// el texto de la tarjeta de un creador que el equipo sacó (FUERA_DE_LA_SELECCION de src/publico/lista.js)
const FUERA_DE_LA_SELECCION = 'Este creador ya no está en la selección: no hace falta responder.';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const SELECCION = ['ig:sintetica_01', 'ig:sintetica_02', 'tt:sintetica_03'];
const q = encodeURIComponent;

const crearPropuesta = async (seleccion = SELECCION) => {
  const { status, filas } = await escribirBase('propuestas', { cuerpo: {
    nombre: `Prueba bugs públicos ${SUF()}`, estado: 'enviada', seleccion, brief: { cli: 'Cliente Ficticio' } } });
  expect(status).toBe(201);
  return filas[0].id;
};
const borrarPropuesta = id => escribirBase(`propuestas?id=eq.${id}`, { metodo: 'DELETE' });

// Una RPC por la Data API: con la sesión del equipo (crear el enlace) o sin sesión (anon, como la página pública).
const rpc = async (nombre, cuerpo, conSesion = false) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/rest/v1/rpc/${nombre}`, { method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json',
      ...(conSesion ? { Authorization: `Bearer ${sesionDe('equipo').access_token}` } : {}) },
    body: JSON.stringify(cuerpo) });
};
const crearEnlace = async propuestaId => {
  const r = await rpc('crear_enlace_publico', { p_tipo: 'lista', p_propuesta_id: propuestaId }, true);
  expect(r.status).toBe(200);
  return (await r.json()).token;
};

// El cliente, sin sesión, en el celular. Devuelve la página y sus errores.
const abrirCliente = async (browser, token, { antes } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const cli = await ctx.newPage();
  const errores = [];
  await bloquearRedExterna(cli, errores);
  cli.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  cli.on('pageerror', e => errores.push(String(e)));
  if (antes) await antes(cli);
  await cli.goto(`/p/lista/${token}`);
  await expect(cli.locator('#pub')).not.toHaveAttribute('data-estado', 'cargando');
  return { ctx, cli, errores };
};
const tarjeta = (page, id) => page.locator(`.pl-tarjeta[data-creador="${id}"]`);
const respuestas = async pid => Object.fromEntries((await leerBase(
  `respuestas_cliente?select=persona_id,decision,comentario&propuesta_id=eq.${pid}`)).map(r => [r.persona_id, r]));

test('#1 · con la red lenta, la base queda con lo que ve el cliente', async ({ browser }) => {
  const pid = await crearPropuesta();
  try {
    const token = await crearEnlace(pid);
    // el cliente ya había marcado "Duda" en el segundo
    expect((await rpc('responder_lista', { p_token: token, p_persona_id: 'ig:sintetica_02', p_decision: 'duda' })).status).toBe(200);
    // cada respuesta tarda 400 ms en llegar a la base
    const { ctx, cli, errores } = await abrirCliente(browser, token, { antes: cli => cli.route('**/rest/v1/rpc/responder_lista',
      async r => { await new Promise(res => setTimeout(res, 400)); await r.continue(); }) });
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'valido');

    // "Sí" y enseguida "No"
    const t1 = tarjeta(cli, 'ig:sintetica_01');
    await t1.locator('[data-decision="si"]').tap();
    await t1.locator('[data-decision="no"]').tap();
    await expect(t1.locator('[data-decision="no"]')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await respuestas(pid))['ig:sintetica_01']?.decision, { timeout: 10000 }).toBe('no');
    await expect(t1.locator('.pl-estado')).toHaveText('Guardado');

    // "Duda" → comentario → "Sí": tocar "Sí" saca el foco del comentario, que se guarda antes del clic
    const t2 = tarjeta(cli, 'ig:sintetica_02');
    await t2.locator('textarea').fill('Me gusta su tono');
    await t2.locator('[data-decision="si"]').tap();
    await expect.poll(async () => (await respuestas(pid))['ig:sintetica_02'], { timeout: 10000 })
      .toMatchObject({ decision: 'si', comentario: 'Me gusta su tono' });
    await expect(t2.locator('.pl-estado')).toHaveText('Guardado');
    await expect(t2.locator('[data-decision="si"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(cli.locator('#plResumen')).toHaveAttribute('data-resumen', '1 sí · 1 no · 0 duda · falta 1');
    expect(errores).toEqual([]);
    await ctx.close();
  } finally { await borrarPropuesta(pid); }
});

test('#4 · una persona fundida es un creador con las mismas cifras que en el Radar', async ({ page, browser }) => {
  const suf = SUF();
  const tt = `manual-pub-${suf}-tt`, ig = `manual-pub-${suf}-ig`;
  const usuario = `PubFus${suf}`, norm = usuario.toLowerCase();
  let pid = null;
  try {
    // dos plantillas del mismo usuario: TikTok (la base, con más seguidores) e Instagram
    expect((await escribirBase('personas', { cuerpo: [
      { id: tt, usuario, usuario_norm: norm, seg: 900000, er: 0.08, tramo: 'Macro', origen: 'manual' },
      { id: ig, usuario: '@' + norm, usuario_norm: norm, seg: 150000, er: 0.04, tramo: 'Macro', origen: 'manual' },
    ] })).status).toBe(201);
    expect((await escribirBase('cuentas', { cuerpo: [
      { persona_id: tt, red: 'TIK_TOK', usuario: norm, usuario_norm: norm, seg: 900000 },
      { persona_id: ig, red: 'INSTA', usuario: norm, usuario_norm: norm, seg: 150000 },
    ] })).status).toBe(201);
    pid = await crearPropuesta([tt]);
    const token = await crearEnlace(pid);

    // en el Radar: una persona, 1.050.000 seguidores, Celebrity, TikTok e Instagram
    const errores = await abrirRadar(page);
    expect(await enRadar(page, id => { const p = PID.get(id); return { seg: p.seg, tramo: p.tramo, redes: [...p.redes].sort() }; }, tt))
      .toEqual({ seg: 1050000, tramo: 'Celebrity', redes: ['INSTA', 'TIK_TOK'] });

    // y lo mismo en la lista del cliente (ER ponderado: 0,08 × 900 mil + 0,04 × 150 mil sobre 1,05 M = 7,4 %)
    const { ctx, cli, errores: e2 } = await abrirCliente(browser, token);
    await expect(cli.locator('.pl-tarjeta')).toHaveCount(1);
    const t = tarjeta(cli, tt);
    await expect(t.locator('.pl-usuario')).toHaveText(`@${usuario}`);
    await expect(t.locator('.pl-red')).toHaveText('TikTok, Instagram · Celebrity');
    await expect(t.locator('.pl-datos dd').nth(0)).toHaveText('1,1 M');
    await expect(t.locator('.pl-datos dd').nth(1)).toHaveText('7,4 %');
    expect(errores).toEqual([]);
    expect(e2).toEqual([]);
    await ctx.close();
  } finally {
    if (pid) await borrarPropuesta(pid);
    await escribirBase(`personas?id=in.(${q(tt)},${q(ig)})`, { metodo: 'DELETE' });
  }
});

test('#11 · el equipo saca a un creador con la lista abierta: su tarjeta lo dice y el cliente igual confirma', async ({ browser }) => {
  const pid = await crearPropuesta();
  try {
    const token = await crearEnlace(pid);
    const { ctx, cli, errores } = await abrirCliente(browser, token);
    await expect(cli.locator('.pl-tarjeta')).toHaveCount(3);

    // con la página abierta, el equipo saca al tercero de la propuesta
    expect((await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'PATCH',
      cuerpo: { seleccion: SELECCION.slice(0, 2) } })).status).toBe(200);

    await tarjeta(cli, 'ig:sintetica_01').locator('[data-decision="si"]').tap();
    await tarjeta(cli, 'ig:sintetica_02').locator('[data-decision="no"]').tap();
    await tarjeta(cli, 'tt:sintetica_03').locator('[data-decision="duda"]').tap();
    await expect(tarjeta(cli, 'tt:sintetica_03').locator('.pl-estado')).toHaveText(FUERA_DE_LA_SELECCION);
    await expect(tarjeta(cli, 'tt:sintetica_03')).toHaveAttribute('data-fuera', '1');
    await expect(tarjeta(cli, 'tt:sintetica_03').locator('[data-decision="si"]')).toBeDisabled();
    await expect(tarjeta(cli, 'ig:sintetica_02').locator('.pl-estado')).toHaveText('Guardado');
    await expect(cli.locator('#plResumen')).toHaveAttribute('data-resumen', '1 sí · 1 no · 0 duda');

    await expect(cli.locator('[data-pl="confirmar"]')).toBeEnabled();
    await cli.locator('[data-pl="confirmar"]').tap();
    await cli.locator('[data-pl="confirmar-si"]').tap();
    await expect(cli.locator('.pl-confirmada')).toContainText('Selección confirmada');
    const [prop] = await leerBase(`propuestas?select=estado&id=eq.${pid}`);
    expect(prop.estado).toBe('aprobada');
    // el rechazo de responder_lista (400) es lo único que anota la consola
    expect(errores.filter(e => !/status of 400/.test(e))).toEqual([]);
    await ctx.close();
  } finally { await borrarPropuesta(pid); }
});

test('#19 · si el archivo de la página no llega, "No pudimos abrir el enlace" y "Reintentar" la abre', async ({ browser }) => {
  const pid = await crearPropuesta();
  try {
    const token = await crearEnlace(pid);
    const CHUNK = /\/assets\/lista-[^/]*\.js(\?.*)?$/;
    const { ctx, cli } = await abrirCliente(browser, token, { antes: cli => cli.route(CHUNK, r => r.abort()) });
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'error');
    await expect(cli.locator('.pub-tit')).toHaveText('No pudimos abrir el enlace');
    await expect(cli.locator('#pubReintentar')).toBeVisible();

    // vuelve la red: "Reintentar" recarga y la lista aparece
    await cli.unroute(CHUNK);
    await cli.locator('#pubReintentar').tap();
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    await expect(cli.locator('.pl-tarjeta')).toHaveCount(3);
    await ctx.close();
  } finally { await borrarPropuesta(pid); }
});
