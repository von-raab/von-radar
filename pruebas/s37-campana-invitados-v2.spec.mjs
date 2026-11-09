// S37 · Crear campaña v2, a quién invitamos (solo en B): pegar una lista de cuentas (los que existen entran,
// los ambiguos se preguntan, los que no están quedan para el alta manual), "+" no repite a nadie (el botón
// queda en "Agregado"), los filtros nuevos y el buscador, y por invitado las redes a seguir, las piezas por
// formato y el canje, que se guardan en campana_creadores.extra. En A nada cambia. Todo lo que se escribe es
// sintético (el fixture del importador) y lleva un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;

// Los E2E de la v2 corren en B: la preferencia va antes de abrir (src/diseno.js la lee antes del login).
const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page, opciones);
};
const aCrearCampana = async page => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
};
// Los invitados por su usuario (las dos plantillas de un par se funden en una persona: su id depende de cuál manda)
const invitados = page => page.$$eval('#selBody .invb tbody tr [data-accion="ficha"]', bs => bs.map(b => b.textContent));

/* ---------- pegar una lista ---------- */

test('en B, pegar 5 cuentas (3 existen, 1 ambigua, 1 no) deja 3 invitados, pregunta 1 y lista 1 para el alta manual',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);
  await expect(page.locator('#pegarB')).toBeVisible();

  // medida_0001 y medida_0002 existen (dos redes), par_003 también (dos plantillas fundidas en una persona);
  // par_01 es el comienzo de par_010…par_014 (cinco personas distintas: ambigua); zzz_nadie_9 no está
  await page.fill('#pegaIn', `@Medida_0001, https://www.tiktok.com/@medida_0002\nhttps://www.instagram.com/par_003/ par_01; zzz_nadie_9`);
  await page.click('#pegaBtn');
  await expect(page.locator('#pegaRes .pegasum')).toContainText('De 5 cuentas');
  await expect(page.locator('#pegaRes .pegasum')).toContainText('3 entraron');
  expect(await invitados(page)).toEqual(['medida_0001', 'medida_0002', 'par_003']);
  await expect(page.locator('#selC')).toHaveText('3 creadores');
  await expect(page.locator('#pegaIn')).toHaveValue('');

  // la ambigua pregunta con sus candidatas; elegir una la agrega
  const amb = page.locator('#pegaRes .pegaq.amb');
  await expect(amb).toHaveCount(1);
  await expect(amb).toContainText('@par_01');
  await expect(amb.locator('[data-cand]')).toHaveCount(5);
  await amb.locator('[data-cand]', { hasText: 'par_012' }).click();
  await expect(page.locator('#pegaRes .pegaq.amb')).toHaveCount(0);
  await expect(page.locator('#pegaRes .pegaok')).toContainText('par_012');
  expect(await invitados(page)).toEqual(['medida_0001', 'medida_0002', 'par_003', 'par_012']);

  // la que no está queda con "Agregar a mano", que abre el alta de siempre con el usuario puesto (no se guarda)
  const no = page.locator('#pegaRes .pegaq.no');
  await expect(no).toHaveCount(1);
  await expect(no).toContainText('@zzz_nadie_9');
  await no.locator('[data-alta]').click();
  await expect(page.locator('#cmpw')).toHaveClass(/on/);
  await expect(page.locator('#ma_u')).toHaveValue('zzz_nadie_9');
  await page.click('#maCancelar');
  await expect(page.locator('#cmpw')).not.toHaveClass(/on/);

  // pegar de nuevo a alguien que ya está no lo repite
  await page.fill('#pegaIn', 'medida_0001');
  await page.click('#pegaBtn');
  await expect(page.locator('#pegaRes .pegasum')).toContainText('1 ya estaba');
  await expect(page.locator('#selC')).toHaveText('4 creadores');
  expect(errores).toEqual([]);
});

/* ---------- "+" no repite, y lo de cada invitado se guarda ---------- */

test('en B, "+" dos veces en la misma persona deja 1 (el botón queda en "Agregado"), y redes, piezas por formato y canje van a campana_creadores',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);
  await page.click('#cFmt [data-chip="Reel"]');
  await page.click('#cFmt [data-chip="Story"]');
  await page.fill('#cHasta', '2026-12-15');

  const primero = page.locator('#sug [data-add]').first();
  const id = await primero.getAttribute('data-add');
  await primero.click();
  await expect(page.locator('#selC')).toHaveText('1 creadores');
  // la persona sigue en la lista sugerida, con el botón en "Agregado"; apretarlo de nuevo no hace nada
  const agregado = page.locator(`#sug [data-add="${id}"]`);
  await expect(agregado).toHaveText('Agregado');
  await expect(agregado).toHaveAttribute('aria-disabled', 'true');
  // Playwright no clickea un aria-disabled (espera a que se habilite); una persona sí puede apretarlo
  await agregado.click({ force: true });
  await expect(page.locator('#selC')).toHaveText('1 creadores');
  expect(await invitados(page)).toHaveLength(1);

  // por invitado: las piezas por formato siguen a los formatos del brief (Reel lleva las piezas por
  // defecto), las redes a seguir parten en sus cuentas y el canje se escribe
  const fila = page.locator('#selBody .invb tbody tr').first();
  await expect(fila.locator('[data-pzf][data-f="Reel"]')).toHaveValue('1');
  await expect(fila.locator('[data-pzf][data-f="Story"]')).toHaveValue('0');
  await fila.locator('[data-pzf][data-f="Story"]').fill('2');
  await fila.locator('[data-pzf][data-f="Story"]').dispatchEvent('change');
  // las redes a seguir parten en sus cuentas de las plataformas del brief (Instagram y TikTok): la primera se desmarca
  const marcadas = await fila.locator('[data-rs]:checked').count();
  expect(marcadas).toBeGreaterThan(0);
  await fila.locator('[data-rs]:checked').first().uncheck();
  await fila.locator('[data-canje]').fill('120000');
  await fila.locator('[data-canje]').dispatchEvent('change');
  // el lápiz abre el editor de la plantilla de esa persona
  await fila.locator('[data-edit]').click();
  await expect(page.locator('#cmpw')).toHaveClass(/on/);
  await expect(page.locator('#cmpbox h3')).toContainText('Editar la plantilla');
  await page.click('#cmpX');
  await expect(page.locator('#cmpw')).not.toHaveClass(/on/);

  // al crear, el brief copiable trae el detalle y la base recibe campana_creadores con extra
  await page.fill('#cNom', `Invitados ${SUF}`);
  await page.fill('#cCli', 'Cliente S37');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');   // S38: en B se abre la vista de la campaña
  const cod = await page.locator('#cvCod').textContent();
  await page.evaluate(() => { window.__copiado = ''; navigator.clipboard.writeText = async t => { window.__copiado = t; }; });
  await page.click('#cvBrief');
  const brief = await page.evaluate(() => window.__copiado);
  expect(brief).toContain('1 Reel + 2 Story');
  expect(brief).toContain('canje $120.000');

  // los invitados se guardan después de la campaña (la fila la referencia): se espera a que estén
  await enRadar(page, () => guardadosPendientes());
  const ruta = `campana_creadores?select=persona_id,piezas,activado,publico,extra&campana_id=eq.${q(cod)}`;
  await expect.poll(async () => (await leerBase(ruta)).length, { timeout: 15000 }).toBe(1);
  const [inv] = await leerBase(ruta);
  expect(inv).toMatchObject({ persona_id: id, piezas: 3, activado: false, publico: false });
  expect(inv.extra).toEqual({ redes_seguir: expect.any(Array), piezas_por_formato: { Reel: 1, Story: 2 }, canje: 120000 });
  expect(inv.extra.redes_seguir).toHaveLength(marcadas - 1);
  // la campaña en sí se guardó como siempre (lo que lee A no cambia)
  const [camp] = await leerBase(`campanas?select=id,influencers,extra&id=eq.${q(cod)}`);
  expect(camp).toMatchObject({ influencers: 1 });
  expect(camp.extra).not.toHaveProperty('invitados');
  expect(errores).toEqual([]);
});

/* ---------- los filtros nuevos y el buscador ---------- */

test('en B el buscador encuentra por usuario o nombre, las ciudades son varias y los filtros de audiencia y canje cuentan contra la base en memoria',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);
  await expect(page.locator('#fBusca')).toBeVisible();
  await expect(page.locator('#fGenero')).toBeVisible();
  await expect(page.locator('#fMuj')).toBeHidden();           // "Audiencia mujeres mínima" ya no está en B
  const calzan = async () => Number((await page.locator('#sugC').textContent()).replace(/\./g, '').match(/\d+/)[0]);

  // el buscador: por usuario y por nombre (las medidas se llaman "Creadora Medida NNNN")
  await page.fill('#fBusca', 'medida_0003');
  await expect(page.locator('#sug .sugrow')).toHaveCount(1);
  await expect(page.locator('#sug .sugrow .nm b')).toHaveText('medida_0003');
  await page.fill('#fBusca', 'creadora medida');
  await expect.poll(calzan).toBe(await enRadar(page, () => P.filter(p => ['INSTA', 'TIK_TOK'].some(r => p.redes.includes(r))
    && /creadora medida/i.test(p.nom || '')).length));
  await page.fill('#fBusca', '');

  // género y edad de la audiencia, y canje: lo mismo que da la regla sobre P
  await page.selectOption('#fGenero', 'muj');
  await page.fill('#fEdadMin', '18');
  await page.fill('#fEdadMax', '34');
  await page.dispatchEvent('#fEdadMax', 'change');
  await expect.poll(calzan).toBe(await enRadar(page, () => P.filter(p => ['INSTA', 'TIK_TOK'].some(r => p.redes.includes(r))
    && p.muj != null && p.muj >= 0.5 && ['18-24', '25-34'].includes(p.edad_top)).length));
  await page.selectOption('#fGenero', '');
  await page.fill('#fEdadMin', ''); await page.fill('#fEdadMax', '');
  await page.fill('#fCanjeMin', '60000');
  await page.fill('#fCanjeMax', '80000');
  await page.dispatchEvent('#fCanjeMax', 'change');
  await expect.poll(calzan).toBe(await enRadar(page, () => P.filter(p => ['INSTA', 'TIK_TOK'].some(r => p.redes.includes(r))
    && p.contacto?.tarifa >= 60000 && p.contacto?.tarifa <= 80000).length));
  await expect(page.locator('#sugC')).toContainText('canje promedio');
  await page.fill('#fCanjeMin', ''); await page.fill('#fCanjeMax', '');
  await page.dispatchEvent('#fCanjeMax', 'change');

  // las ciudades son chips (en el fixture todas las audiencias medidas tienen "Ciudad Uno" como principal, así
  // que hay una sola para elegir; que varias chips sumen lo prueba calculo/invitados.test.js): solo valen las de
  // la lista, y la ✕ quita la chip
  const todos = await calzan();
  await page.click('#fCiudadIn');
  await page.keyboard.type('Ciudad Uno');
  await page.keyboard.press('Enter');
  await expect(page.locator('#fCiudadChips .kw')).toHaveCount(1);
  await expect(page.locator('#fCiudadIn')).toHaveValue('');
  expect(await calzan()).toBe(await enRadar(page, () => P.filter(p => ['INSTA', 'TIK_TOK'].some(r => p.redes.includes(r))
    && p.ciudades?.[0]?.[0] === 'Ciudad Uno').length));
  await page.click('#fCiudadIn');
  await page.keyboard.type('Ciudad Zzz');
  await expect(page.locator('#fCiudadIn-lista .cbx-nada')).toContainText('Ninguna ciudad');
  await page.keyboard.press('Enter');
  await expect(page.locator('#fCiudadChips .kw')).toHaveCount(1);     // el texto libre no crea una ciudad
  await page.click('#fCiudadChips [data-ciudad="Ciudad Uno"]');
  await expect(page.locator('#fCiudadChips .kw')).toHaveCount(0);
  expect(await calzan()).toBe(todos);
  expect(errores).toEqual([]);
});

/* ---------- A no cambia ---------- */

test('en A el paso 2 es el de siempre: sin pegar, sin filtros nuevos, "+" saca a la persona de la lista', async ({ page }) => {
  const errores = await abrirRadar(page);
  await aCrearCampana(page);
  await expect(page.locator('#pegarB')).toBeHidden();
  await expect(page.locator('#fBusca')).toBeHidden();
  await expect(page.locator('#fGenero')).toBeHidden();
  await expect(page.locator('#fMuj')).toBeVisible();
  const primero = page.locator('#sug [data-add]').first();
  const id = await primero.getAttribute('data-add');
  await primero.click();
  await expect(page.locator(`#sug [data-add="${id}"]`)).toHaveCount(0);
  await expect(page.locator('#selBody .htab')).not.toHaveClass(/invb/);
  await expect(page.locator('#selBody [data-pz]')).toHaveCount(1);
  expect(errores).toEqual([]);
});
