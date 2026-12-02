// Las páginas públicas sin supabase-js (mejoras, 2026-11-18): /p/<tipo>/<token> habla con la base solo por rpcPublica
// (datos/cliente-publico.js), un POST a PostgREST hecho con fetch y con un tope de 15 s.
//
//   * /p/lista abre y no baja ningún supabase-*.js; las RPC llevan la publishable key (apikey y Bearer).
//   * Si la base contesta un 502 en HTML: "No pudimos abrir el enlace" con "Reintentar".
//   * Si la base no contesta: a los ~15 s, lo mismo (antes quedaba colgada en "Abriendo el enlace…").
// ("demasiadas_respuestas" → "Reintentar" ya va en s77-paginas-publicas-acotadas.spec.mjs.)
// Datos sintéticos: una propuesta con la selección del seed que se borra al final (los enlaces caen en cascada).
import { test, expect } from '@playwright/test';
import { bloquearRedExterna } from './radar.mjs';
import { escribirBase, sesionDe, supabaseLocal } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const SELECCION = ['ig:sintetica_01', 'ig:sintetica_02', 'tt:sintetica_03'];
const ESTADO = '**/rest/v1/rpc/enlace_publico_estado';

const crearPropuesta = async () => {
  const { status, filas } = await escribirBase('propuestas', { cuerpo: {
    nombre: `Prueba sin supabase-js ${SUF()}`, estado: 'enviada', seleccion: SELECCION, brief: { cli: 'Cliente Ficticio' } } });
  expect(status).toBe(201);
  return filas[0].id;
};
const borrarPropuesta = id => escribirBase(`propuestas?id=eq.${id}`, { metodo: 'DELETE' });
const crearEnlace = async propuestaId => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/rest/v1/rpc/crear_enlace_publico`, { method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json', Authorization: `Bearer ${sesionDe('equipo').access_token}` },
    body: JSON.stringify({ p_tipo: 'lista', p_propuesta_id: propuestaId }) });
  expect(r.status).toBe(200);
  return (await r.json()).token;
};

// El cliente, sin sesión, en el celular. `antes` engancha las rutas antes de abrir. No espera a que termine de abrir.
const abrirCliente = async (browser, token, { antes } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const cli = await ctx.newPage();
  const errores = [];
  const pedidos = [];
  await bloquearRedExterna(cli, errores);
  cli.on('pageerror', e => errores.push(String(e)));
  cli.on('request', r => pedidos.push(r));
  if (antes) await antes(cli);
  await cli.goto(`/p/lista/${token}`);
  return { ctx, cli, errores, pedidos };
};

test('/p/lista abre sin bajar supabase-js y las RPC van con la publishable key', async ({ browser }) => {
  const pid = await crearPropuesta();
  try {
    const token = await crearEnlace(pid);
    const { ctx, cli, errores, pedidos } = await abrirCliente(browser, token);
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    await expect(cli.locator('.pl-tarjeta')).toHaveCount(3);
    const scripts = pedidos.map(r => r.url()).filter(u => /\.js(\?|$)/.test(u));
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.filter(u => /\/supabase-[^/]*\.js/.test(u))).toEqual([]);
    const rpcs = pedidos.filter(r => r.url().includes('/rest/v1/rpc/'));
    expect(rpcs.map(r => new URL(r.url()).pathname)).toEqual(expect.arrayContaining(
      ['/rest/v1/rpc/enlace_publico_estado', '/rest/v1/rpc/lista_publica']));
    const { clave } = supabaseLocal();
    for (const r of rpcs) {
      expect(r.method()).toBe('POST');
      const h = r.headers();
      expect(h.apikey).toBe(clave);
      expect(h.authorization).toBe(`Bearer ${clave}`);
    }
    expect(errores).toEqual([]);
    await ctx.close();
  } finally { await borrarPropuesta(pid); }
});

test('si la base contesta un 502 en HTML, "No pudimos abrir el enlace" con "Reintentar"', async ({ browser }) => {
  const pid = await crearPropuesta();
  try {
    const token = await crearEnlace(pid);
    const { ctx, cli, errores } = await abrirCliente(browser, token, { antes: cli => cli.route(ESTADO,
      r => r.fulfill({ status: 502, contentType: 'text/html', body: '<html><body>502 Bad Gateway</body></html>' })) });
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'error');
    await expect(cli.locator('.pub-tit')).toHaveText('No pudimos abrir el enlace');
    await expect(cli.locator('#pubReintentar')).toBeVisible();
    // el HTML del 502 no se muestra
    await expect(cli.locator('#pub')).not.toContainText('Bad Gateway');
    expect(errores).toEqual([]);

    // vuelve la base: "Reintentar" abre la lista
    await cli.unroute(ESTADO);
    await cli.locator('#pubReintentar').tap();
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    await expect(cli.locator('.pl-tarjeta')).toHaveCount(3);
    await ctx.close();
  } finally { await borrarPropuesta(pid); }
});

test('si la base no contesta, a los ~15 s deja de decir "Abriendo el enlace…" y ofrece "Reintentar"', async ({ browser }) => {
  test.setTimeout(60_000);
  const pid = await crearPropuesta();
  try {
    const token = await crearEnlace(pid);
    // el pedido queda colgado: la ruta nunca contesta
    const { ctx, cli } = await abrirCliente(browser, token, { antes: cli => cli.route(ESTADO, () => new Promise(() => {})) });
    const inicio = Date.now();
    await expect(cli.locator('.pub-tit')).toHaveText('Abriendo el enlace…');
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'error', { timeout: 25_000 });
    const espera = Date.now() - inicio;
    expect(espera).toBeGreaterThan(12_000);
    expect(espera).toBeLessThan(22_000);
    await expect(cli.locator('.pub-tit')).toHaveText('No pudimos abrir el enlace');
    await expect(cli.locator('#pubReintentar')).toBeVisible();
    await ctx.close();
  } finally { await borrarPropuesta(pid); }
});
