// S94 · Cruce con el export al importar (solo en B). La base (cruzar_publicaciones) asigna a la campaña la publicación
// sin campaña que usa su hashtag (keyword) o menciona una de sus "Cuentas de la marca", y su pieza comprometida queda
// Publicada; revisa #ad, hashtag y mención de cada pieza. En la vista de la campaña: de qué fecha son las cifras, el
// resumen ("1 venció sin post; 1 sin #ad"), los chips Sin #ad / Sin hashtag / Sin mención y "Revisar publicaciones" con
// Deshacer. La ficha dice de qué fecha son los seguidores y el ER; Ajustes trae los días de gracia y cómo se declara la
// publicidad. Lo que hace el importador al final de cada carga lo prueba `node importador/prueba-ci.mjs cruce` (CI).
// Todo sintético, con un sufijo por corrida; la campaña y la publicación se borran al final.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, recargarAlDia } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
// fechas locales (el Radar compara AAAA-MM-DD en la fecha local, hoyISO)
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const KW = `s94kw${SUF}`;

/**
 * Crea en B una campaña con 2 creadores, con "Cuentas de la marca" escrita en el brief; le pone la keyword (por la
 * Data API, como queda al escribirla en el brief) y deja a los dos en "Aceptó". Devuelve el código y los ids.
 */
const crearCampana = async page => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  const botones = page.locator('#sug [data-add]:not([aria-disabled="true"])');
  for (let i = 0; i < 2; i++) await botones.first().click();
  await page.fill('#cNom', `Cruce ${SUF}`);
  await page.fill('#cCli', 'Cliente S94');
  await page.fill('#cDesde', iso(-10));
  await page.fill('#cHasta', iso(10));
  await page.fill('#cMarca', '@Marca_S94, @otra_s94');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const pids = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  const [camp] = await leerBase(`campanas?select=extra&id=eq.${q(cod)}`);
  expect(camp.extra.cuentas_marca).toEqual(['marca_s94', 'otra_s94']);
  const r = await escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'PATCH', cuerpo: { extra: { ...camp.extra, keywords: [KW] } } });
  expect(r.status).toBe(200);
  const filas = await leerBase(`campana_creadores?select=persona_id,extra&campana_id=eq.${q(cod)}`);
  for (const pid of pids) {
    const extra = { ...(filas.find(f => f.persona_id === pid)?.extra || {}), estado: 'acepto' };
    const x = await escribirBase(`campana_creadores?campana_id=eq.${q(cod)}&persona_id=eq.${q(pid)}`, { metodo: 'PATCH', cuerpo: { extra } });
    expect(x.status).toBe(200);
  }
  return { cod, pids };
};

test('94.1 · "Revisar publicaciones" asigna el post con el hashtag, deja publicada su pieza, cuenta la vencida y marca Sin #ad; Deshacer lo suelta',
  async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await enB(page);
  const errores = await abrirRadar(page);
  const { cod, pids } = await crearCampana(page);
  const link = `https://example.com/s94/${SUF}`;
  let piezaId = null;
  try {
    // una pieza comprometida para cada uno: la del primero se cumple con el post; la del segundo ya venció
    const plan = await escribirBase('piezas_plan', { cuerpo: [
      { campana_id: cod, persona_id: pids[0], red: 'INSTA', formato: 'Reel', fecha: iso(-3) },
      { campana_id: cod, persona_id: pids[1], red: 'INSTA', formato: 'Reel', fecha: iso(-5) },
    ] });
    expect(plan.status).toBe(201);
    // el post del primero, sin campaña, como lo deja el importador (con su texto: el hashtag de la campaña, sin #ad)
    const pz = await escribirBase('piezas', { cuerpo: { persona_id: pids[0], red: 'INSTA', tipo: 'IG_VIDEO', fecha: iso(-2), link,
      extra: { texto: { hashtags: [KW, 'otra'], menciones: [], divulga: false } } } });
    expect(pz.status).toBe(201);
    piezaId = pz.filas[0].id;

    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await expect(page.locator('#cvCruce')).toBeVisible();
    await expect(page.locator('#vCampana .cv-brief')).toContainText('@marca_s94');
    await page.click('#cvRevisar');
    await expect(page.locator('#avisos')).toContainText('1 publicación asignada a la campaña; 1 pieza quedó publicada.');
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', new RegExp(`^Deshacer: revisar publicaciones de «Cruce ${SUF}»`));
    const [asignada] = await leerBase(`piezas?select=campana_id,extra&id=eq.${piezaId}`);
    expect(asignada.campana_id).toBe(cod);
    expect(asignada.extra.chequeo).toMatchObject({ divulga: false, hashtag: true, mencion: false });
    const estados = await leerBase(`piezas_plan?select=persona_id,estado&campana_id=eq.${q(cod)}&order=persona_id`);
    expect(estados.find(f => f.persona_id === pids[0]).estado).toBe('publicada');
    expect(estados.find(f => f.persona_id === pids[1]).estado).toBe('pendiente');

    // la vista: el resumen con enlaces a cada grupo y los chips en texto
    await expect(page.locator('#cvCruceRes')).toContainText('1 venció sin post');
    await expect(page.locator('#cvCruceRes')).toContainText('1 sin #ad');
    await expect(page.locator('#cvCruceRes')).toContainText('1 sin mención');
    await expect(page.locator(`#cvPiezas tr[data-pz="${piezaId}"] .cv-pz-falta`)).toHaveText(['Sin #ad', 'Sin mención']);
    await page.click('#cvCruceRes [data-grupo="sinDivulgacion"]');
    await expect(page.locator(`#cvPiezas tr.cv-pz-resalte[data-pz="${piezaId}"]`)).toHaveCount(1);
    await expect(page.locator('#cvFresca')).toHaveText(/^Cifras (del export al|a mano)/);

    // otra vez: no hay nada nuevo y la base queda igual
    await page.click('#cvRevisar');
    await expect(page.locator('#avisos')).toContainText('Revisadas: no hay publicaciones nuevas de esta campaña.');
    const [igual] = await leerBase(`piezas?select=campana_id,extra&id=eq.${piezaId}`);
    expect(igual).toEqual(asignada);

    // Deshacer (el de la barra: una sola entrada) la suelta y la pieza comprometida vuelve a pendiente
    await page.click('#bDeshacer');
    await expect(page.locator('#avisos')).toContainText(`Deshecho: revisar publicaciones de «Cruce ${SUF}»`);
    await expect.poll(async () => (await leerBase(`piezas?select=campana_id&id=eq.${piezaId}`))[0].campana_id).toBeNull();
    await expect.poll(async () => (await leerBase(`piezas_plan?select=estado&campana_id=eq.${q(cod)}&persona_id=eq.${q(pids[0])}`))[0].estado)
      .toBe('pendiente');
    expect(errores).toEqual([]);
  } finally {
    if (piezaId) await escribirBase(`piezas?id=eq.${piezaId}`, { metodo: 'DELETE' });
    await escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' });
  }
});

test('94.2 · Cuentas de la marca: más de 5 o un link no se guardan y el brief lo dice en el campo', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', `Marca ${SUF}`);
  await page.fill('#cDesde', iso(0));
  await page.fill('#cHasta', iso(5));
  await page.fill('#cMarca', 'a b c d e f');
  await page.click('#bCrear');
  await expect(page.locator('#briefAviso')).toHaveText('Hasta 5 cuentas de la marca: quita 1.');
  await expect(page.locator('#cMarca')).toHaveAttribute('aria-invalid', 'true');
  await page.fill('#cMarca', 'https://instagram.com/marca');
  await page.click('#bCrear');
  await expect(page.locator('#briefAviso')).toContainText('sin links');
  expect(await leerBase(`campanas?select=id&nombre=eq.${q(`Marca ${SUF}`)}`)).toEqual([]);
  expect(errores).toEqual([]);
});

test('94.3 · La ficha dice de qué fecha son los seguidores y el ER; en A no', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const id = await enRadar(page, () => P.find(p => !p.manual)?.id ?? null);
  expect(id).not.toBeNull();
  await enRadar(page, x => abrir(x), id);
  await expect(page.locator('.ficha .ffresca')).toHaveText(/^Seguidores y ER al \d{1,2} [a-z]+ \((export|Apify)/);
  await expect(page.locator('#rc')).toContainText('Seguidores y ER al');
  expect(errores).toEqual([]);
});

test('94.3b · En A (build de pruebas) la ficha sigue como estaba: sin la fecha de los datos', async ({ page }) => {
  const errores = await abrirRadar(page);
  const id = await enRadar(page, () => P.find(p => !p.manual)?.id ?? null);
  await enRadar(page, x => abrir(x), id);
  await expect(page.locator('#ficha h2, .ficha h2').first()).toBeVisible();
  await expect(page.locator('.ffresca')).toHaveCount(0);
  await expect(page.locator('#rc')).not.toContainText('Seguidores y ER al');
  expect(errores).toEqual([]);
});

test('94.4 · En B, Ajustes trae los días de gracia y cómo se declara la publicidad (sin guardar: config_equipo es compartida)',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, () => irA('cfg'));
  await expect(page.locator('label[for="cfg_dias_gracia_post"]')).toHaveText('Días de gracia para publicar');
  expect(await enRadar(page, () => CFG_DEF.dias_gracia_post)).toBe(1);
  await expect(page.locator('#cfgDivulgacion')).toHaveValue(/^ad, publicidad, publi/);
  // vacío no se guarda: el aviso queda en el campo y la configuración no cambia
  await page.fill('#cfgDivulgacion', ' , ');
  await page.click('#cfgSave');
  await expect(page.locator('#cfgDivulgacion')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.cfgdiv .cfgaviso')).toHaveText('Escribe al menos una palabra, como ad.');
  expect(await enRadar(page, () => CFG.divulgacion.length)).toBe(7);
  expect(errores).toEqual([]);
});
