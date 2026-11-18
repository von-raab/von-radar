// Mejoras (er-imposible-a-revisar; hallazgos datos-y-calculos-2 y hueco-entregables-al-cliente-3): un engagement de
// 100 % o más (en producción, 72 personas, hasta 3.075 %) no se borra, pero:
//
//   * el cliente no lo ve: lista_publica manda er null y la tarjeta de /p/lista dice «—»;
//   * dentro del Radar (en B) la ficha y la plantilla dicen "a revisar", con el porqué en el title y, en la ficha, a la
//     vista; la persona no cuenta como engagement confiable (erOk: tampoco entra en rankings ni promedios).
//
// Lo puro está en src/calculo/engagement.test.js, listas.test.js, lote.test.js (el Excel), personas.test.js y
// src/ui/formato.test.js; la RPC, en supabase/tests/database/21_lista_publica_er_imposible.test.sql.
// Datos sintéticos: una persona creada acá, con un sufijo de esta corrida, y una del seed; se borran al final (los
// enlaces caen en cascada con la propuesta).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna } from './radar.mjs';
import { escribirBase, sesionDe, supabaseLocal } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const q = encodeURIComponent;
const DEL_SEED = 'ig:sintetica_01';   // un engagement normal, para comparar

const rpc = async (nombre, cuerpo, conSesion = false) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/rest/v1/rpc/${nombre}`, { method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json',
      ...(conSesion ? { Authorization: `Bearer ${sesionDe('equipo').access_token}` } : {}) },
    body: JSON.stringify(cuerpo) });
};

// Una persona con el engagement guardado sin dividir por 100 (30,75 = 3.075 %), con su cuenta.
const crearRaro = async () => {
  const suf = SUF();
  const id = `manual-er-${suf}`, usuario = `ErRaro${suf}`, norm = usuario.toLowerCase();
  expect((await escribirBase('personas', { cuerpo: [
    { id, usuario, usuario_norm: norm, seg: 12000, er: 30.75, tramo: 'Micro', origen: 'manual' },
  ] })).status).toBe(201);
  expect((await escribirBase('cuentas', { cuerpo: [
    { persona_id: id, red: 'INSTA', usuario: norm, usuario_norm: norm, seg: 12000, er: 30.75 },
  ] })).status).toBe(201);
  return { id, usuario };
};
const borrarPersona = id => escribirBase(`personas?id=eq.${q(id)}`, { metodo: 'DELETE' });

test('la lista del cliente no muestra un engagement de 100 % o más: la base manda null y la tarjeta dice «—»', async ({ browser }) => {
  const { id } = await crearRaro();
  let pid = null;
  try {
    const { status, filas } = await escribirBase('propuestas', { cuerpo: {
      nombre: `Prueba ER imposible ${SUF()}`, estado: 'enviada', seleccion: [id, DEL_SEED], brief: { cli: 'Cliente Ficticio' } } });
    expect(status).toBe(201);
    pid = filas[0].id;
    const r = await rpc('crear_enlace_publico', { p_tipo: 'lista', p_propuesta_id: pid }, true);
    expect(r.status).toBe(200);
    const { token } = await r.json();

    // lo que manda la base, sin sesión (como la página): la clave er sigue, con null
    const lista = await (await rpc('lista_publica', { p_token: token })).json();
    const raro = lista.creadores.find(c => c.id === id);
    expect(raro).toHaveProperty('er', null);
    expect(raro.seguidores).toBe(12000);
    expect(JSON.stringify(lista)).not.toContain('30.75');
    expect(typeof lista.creadores.find(c => c.id === DEL_SEED).er).toBe('number');

    // la tarjeta del cliente, en el celular
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const cli = await ctx.newPage();
    const errores = [];
    await bloquearRedExterna(cli, errores);
    cli.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
    cli.on('pageerror', e => errores.push(String(e)));
    await cli.goto(`/p/lista/${token}`);
    await expect(cli.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    const eng = cid => cli.locator(`.pl-tarjeta[data-creador="${cid}"] .pl-datos div`, { hasText: 'Engagement' }).locator('dd');
    await expect(eng(id)).toHaveText('—');
    await expect(eng(DEL_SEED)).toHaveText(/^\d+,\d %$/);
    await expect(cli.locator('#pub')).not.toContainText('3.075');
    await expect(cli.locator('#pub')).not.toContainText('revisar');
    expect(errores).toEqual([]);
    await ctx.close();
  } finally {
    if (pid) await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' });
    await borrarPersona(id);
  }
});

test('en B, la ficha y su plantilla dicen "a revisar" con el porqué, y no cuenta como engagement confiable', async ({ page }) => {
  const { id } = await crearRaro();
  try {
    await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
    const errores = await abrirRadar(page);
    await expect(page.locator('html')).toHaveAttribute('data-diseno', 'b');

    // no se borró: el Radar tiene el dato, pero no lo usa como confiable (rankings, promedios, ajustes)
    expect(await enRadar(page, x => { const p = PID.get(x); return { er: p.er, erOk: p.erOk }; }, id))
      .toEqual({ er: 30.75, erOk: false });

    await enRadar(page, x => abrir(x), id);
    await page.waitForSelector('#ficha.on');

    // el porqué, a la vista (en el celular el title no se ve)
    const aviso = page.locator('#ficha .er-aviso');
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText('Engagement a revisar.');
    await expect(aviso).toContainText('Guardado: 3.075,0%');
    await expect(aviso).toContainText('100 % o más no es posible');

    // Eng/100 y Eng/1000 de la ficha, la plantilla (la misma de Creadores) y la cuenta: "a revisar" con su title
    const cifras = page.locator('#ficha .stgrid .st b .er-revisar');
    await expect(cifras).toHaveCount(2);
    await expect(cifras.first()).toHaveText('a revisar');
    await expect(cifras.first()).toHaveAttribute('title', /Guardado: 3\.075,0%\. Un engagement de 100 % o más no es posible/);
    const plantilla = page.locator('#ficha .fcarta .cstats li', { has: page.locator('.er-revisar') });
    await expect(plantilla).toHaveCount(2);
    await expect(plantilla.first()).toHaveAttribute('title', /el cliente ve «—»/);
    await expect(page.locator('#ficha .htab td .er-revisar')).toHaveCount(1);
    await expect(page.locator('#ficha')).not.toContainText('3.075,0%*');
    expect(errores).toEqual([]);
  } finally {
    await borrarPersona(id);
  }
});
