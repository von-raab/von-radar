// S68 · Campañas editables, archivables y con brief completo (solo en B; docs/slices/S68-campanas-editables.md).
//
//   * U4: "Editar campaña" reabre el brief de B con lo que tiene y guarda con la versión leída: el nombre y las fechas
//     nuevos se ven en la vista y en la lista. "Archivar" (con confirmación en la vista y Deshacer) la saca del Home y
//     del buscador; el filtro "Archivadas" de la lista la trae de vuelta y desde su vista se desarchiva.
//     "Agregar creadores" lleva a Creadores en modo armar campaña con esta campaña elegida.
//   * U5: "Qué sí / Qué no" del brief se ven en /p/form/<token>; "¿Por qué este creador?" de Scouting, en
//     /p/lista/<token>.
//   * U6: "Copiar el brief" está siempre, también después de recargar (se arma desde la campaña y su `extra`).
// Todo sintético: campañas y propuestas con un nombre único por corrida, que se borran al final.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, recargarAlDia, bloquearRedExterna } from './radar.mjs';
import { leerBase, escribirBase, supabaseLocal, sesionDe } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' });

/** Crea en B una campaña con un creador y abre su vista: devuelve su código y el id del creador. */
const crearCampana = async (page, nombre, { antes } = {}) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cDesde', '2026-12-01');
  await page.fill('#cHasta', '2026-12-20');
  await page.click('#cFmt [data-chip="Reel"]');
  if (antes) await antes();
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', `Marca S68 ${SUF}`);
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const [pid] = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  return { cod, pid };
};

// Una página pública sin sesión.
const abrirPublica = async (anon, ruta) => {
  const errores = [];
  await bloquearRedExterna(anon, errores);
  anon.on('pageerror', e => errores.push(String(e)));
  await anon.goto(ruta);
  await expect(anon.locator('#pub')).not.toHaveAttribute('data-estado', 'cargando');
  return errores;
};
const copiarBrief = async page => {
  await page.evaluate(() => { window.__copiado = ''; navigator.clipboard.writeText = async t => { window.__copiado = t; }; });
  await page.click('#cvBrief');
  await expect.poll(() => page.evaluate(() => window.__copiado)).not.toBe('');
  return page.evaluate(() => window.__copiado);
};

test('68.1 · editar el nombre, las fechas y Qué sí / Qué no: se ve en la vista, en la lista, en la base y en /p/form/<token>',
  async ({ page, browser }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const nom = `Editable ${SUF}`;
  const { cod, pid } = await crearCampana(page, nom, { antes: async () => {
    await page.fill('#cDos', 'Mostrar el producto en uso');
  } });
  try {
    // el brief del formulario público ya lee lo que se escribió al crear
    let [fila] = await leerBase(`campanas?select=nombre,version,extra&id=eq.${q(cod)}`);
    expect(fila.extra).toMatchObject({ dos: ['Mostrar el producto en uso'], donts: [] });
    const version = fila.version;

    // "Editar campaña" abre el brief con lo que tiene
    await page.click('#cvEditar');
    await page.waitForSelector('#vCamp:not(.oculto)[data-editando]');
    await expect(page.locator('#vCamp h1')).toHaveText('Editar campaña');
    await expect(page.locator('#cNom')).toHaveValue(nom);
    await expect(page.locator('#cHasta')).toHaveValue('2026-12-20');
    await expect(page.locator('#cFmt [data-chip="Reel"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#cDos')).toHaveValue('Mostrar el producto en uso');
    await expect(page.locator('#bCrear')).toBeHidden();   // lo de crear (a quién invitar, poner en marcha) no está

    // un "Qué no" de más de 120 caracteres no se guarda: lo dice en el brief
    await page.fill('#cDonts', 'x'.repeat(121));
    await page.click('#bGuardarCamp');
    await expect(page.locator('#briefAviso')).toContainText('120');
    await expect(page.locator('#cDonts')).toHaveAttribute('aria-invalid', 'true');

    const nuevo = `Editada ${SUF}`;
    await page.fill('#cNom', nuevo);
    await page.fill('#cHasta', '2026-12-31');
    await page.fill('#cDonts', 'Hablar de la competencia\nUsar filtros que cambien el color');
    await page.click('#bGuardarCamp');
    await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
    await expect(page.locator('#cvTit')).toHaveText(nuevo);
    await expect(page.locator('#vCampana .cv-sub')).toContainText('31 de diciembre');
    await expect(page.locator('#vCampana .cv-brief')).toContainText('Hablar de la competencia');
    await expect(page.locator('#avisos')).toContainText('Campaña guardada');
    await expect(page.locator('#vCampana .cvt tbody tr')).toHaveCount(1);   // sus creadores siguen ahí

    // en la base: con la versión siguiente, y extra juntado (lo que ya tenía sigue)
    await enRadar(page, () => guardadosPendientes());
    [fila] = await leerBase(`campanas?select=nombre,hasta,version,extra&id=eq.${q(cod)}`);
    expect(fila).toMatchObject({ nombre: nuevo, hasta: '2026-12-31', version: version + 1 });
    expect(fila.extra).toMatchObject({ formatos: ['Reel'], dos: ['Mostrar el producto en uso'],
      donts: ['Hablar de la competencia', 'Usar filtros que cambien el color'] });

    // en la lista de Campañas, con el nombre nuevo
    await page.click('#navCamps');
    await expect(page.locator(`#cpsLista [data-camp="${cod}"]`)).toContainText(nuevo);
    await expect(page.locator(`#cpsLista [data-camp="${cod}"]`)).toContainText('2026-12-31');

    // el formulario público muestra Qué sí y Qué no
    await page.locator(`#cpsLista [data-camp="${cod}"]`).click();
    await page.locator(`#vCampana tr[data-pid="${pid}"] [data-accion="cv-form"]`).click();
    await page.locator('#cvFormDlg [data-accion="enlace-crear"]').click();
    const url = await page.locator('#cvFormDlg [data-enlace-url]').inputValue();
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const anon = await ctx.newPage();
    const errAnon = await abrirPublica(anon, new URL(url).pathname);
    await expect(anon.locator('.fc-bloque.si li')).toHaveText(['Mostrar el producto en uso']);
    await expect(anon.locator('.fc-bloque.no li')).toHaveText(['Hablar de la competencia', 'Usar filtros que cambien el color']);
    await expect(anon.locator('#fcCamp')).toHaveText(nuevo);
    expect(errAnon).toEqual([]);
    await ctx.close();
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('68.2 · archivar con confirmación la saca del Home y del buscador; "Archivadas" la trae y se desarchiva',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const nom = `Archivable ${SUF}`;
  const { cod } = await crearCampana(page, nom);
  try {
    await page.click('#navHome');
    await expect(page.locator('#hMias')).toContainText(nom);
    await expect(page.locator('#hSeguir')).toContainText(nom);   // recién guardada: "Seguir donde quedaste"
    await page.locator(`#hMias .hmia[data-id="${cod}"]`).click();
    await page.waitForSelector('#vCampana:not(.oculto) #cvCod');

    // la confirmación en la vista: Cancelar no hace nada
    await page.click('#cvArchivar');
    await expect(page.locator('#cvArchivarConf')).toBeVisible();
    await expect(page.locator('#cvArchivarConf')).toContainText(nom);
    await page.click('#cvArchivarConf [data-accion="cv-archivar-no"]');
    await expect(page.locator('#cvArchivarConf')).toBeHidden();
    await expect(page.locator('#cvArchivar')).toBeFocused();

    await page.click('#cvArchivar');
    await page.click('#cvArchivarConf [data-accion="cv-archivar-si"]');
    await expect(page.locator('#vCampana .cv-est')).toHaveText('Archivada');
    await expect(page.locator('#avisos')).toContainText('Campaña archivada');
    await enRadar(page, () => guardadosPendientes());
    const [fila] = await leerBase(`campanas?select=archivada_en&id=eq.${q(cod)}`);
    expect(fila.archivada_en).toBeTruthy();

    // fuera del Home (Tus campañas y "Seguir donde quedaste": archivar también la firma, U4), de la lista normal y
    // del buscador
    await page.click('#navHome');
    await expect(page.locator('#hMias')).not.toContainText(nom);
    await expect(page.locator('#hSeguir')).not.toContainText(nom);
    await page.click('#navCamps');
    await expect(page.locator(`#cpsLista [data-camp="${cod}"]`)).toHaveCount(0);
    await page.keyboard.press('Control+k');
    await page.fill('#palQ', nom);
    await expect(page.locator('#palLista')).toContainText('Nada calza');   // ningún resultado: ni la campaña
    await expect(page.locator('#palLista [role="option"]', { hasText: nom })).toHaveCount(0);
    await page.keyboard.press('Escape');

    // sigue fuera después de recargar
    await recargarAlDia(page);
    await page.click('#navCamps');
    await expect(page.locator(`#cpsLista [data-camp="${cod}"]`)).toHaveCount(0);

    // el filtro "Archivadas" la trae, y desde su vista se desarchiva
    await page.click('#cpsFiltros [data-f="archivada"]');
    await expect(page.locator(`#cpsLista [data-camp="${cod}"]`)).toContainText('Archivada');
    await page.locator(`#cpsLista [data-camp="${cod}"]`).click();
    await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
    await page.click('#cvDesarchivar');
    await expect(page.locator('#avisos')).toContainText('Campaña de vuelta');
    await enRadar(page, () => guardadosPendientes());
    expect((await leerBase(`campanas?select=archivada_en&id=eq.${q(cod)}`))[0].archivada_en).toBeNull();
    await page.click('#navHome');
    await expect(page.locator('#hMias')).toContainText(nom);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('68.3 · "Copiar el brief" está después de recargar y trae el brief guardado; "Agregar creadores" suma desde Creadores',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const nom = `Brief ${SUF}`;
  const { cod, pid } = await crearCampana(page, nom, { antes: async () => {
    await page.fill('#cDos', 'Decir el código de descuento');
    await page.fill('#cDonts', 'Mostrar otras marcas');
  } });
  try {
    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
    const brief = await copiarBrief(page);
    expect(brief).toContain(`CAMPAÑA: ${nom}`);
    expect(brief).toContain(`Código: ${cod}`);
    expect(brief).toContain('Periodo de tracking: 1 de diciembre al 20 de diciembre (2026-12-01 al 2026-12-20)');
    expect(brief).toContain('Formatos: Reel');
    expect(brief).toContain('QUÉ SÍ');
    expect(brief).toContain('Decir el código de descuento');
    expect(brief).toContain('QUÉ NO');
    expect(brief).toContain('Mostrar otras marcas');
    expect(brief).toContain('INVITADOS (1)');

    // "Agregar creadores": Creadores en modo armar con esta campaña; el elegido entra y vuelve a la vista
    const ya = await page.locator('#vCampana .cvt tbody tr[data-pid]').count();
    await page.click('#cvAgregar');
    await expect(page.locator('#armarBarra')).toBeVisible();
    await expect(page.locator('#armarBarra')).toContainText(nom);
    await page.locator(`#grid .item:not([data-id="${pid}"]) .celegir`).first().click();
    await expect(page.locator('#armarBarra')).toContainText('1 elegido');
    await page.click('#armarBarra [data-accion="armarCrear"]');
    await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
    await expect(page.locator('#vCampana .cvt tbody tr')).toHaveCount(ya + 1);
    await enRadar(page, () => guardadosPendientes());
    expect(await leerBase(`campana_creadores?select=persona_id&campana_id=eq.${q(cod)}`)).toHaveLength(ya + 1);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

// La propuesta para la lista del cliente: sintética, por la Data API.
const rpc = async (nombre, cuerpo, rol = null) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json',
      ...(rol ? { Authorization: `Bearer ${sesionDe(rol).access_token}` } : {}) },
    body: JSON.stringify(cuerpo),
  });
};

test('68.4 · "¿Por qué este creador?" en Scouting se guarda en la propuesta y se ve en /p/lista/<token>',
  async ({ page, browser }) => {
  const nombre = `Porque ${SUF}`;
  const { status, filas } = await escribirBase('propuestas', { cuerpo: {
    nombre, estado: 'borrador', seleccion: ['ig:sintetica_01', 'ig:sintetica_02'], brief: { cli: 'Cliente S68', camp: nombre } } });
  expect(status).toBe(201);
  const id = filas[0].id;
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await enRadar(page, async pid => { await irA('scout'); scAbrirPropuesta(scPropuestas().find(x => x.id === pid)); }, id);
    const campo = page.locator('textarea[data-scporque="ig:sintetica_01"]');
    await expect(campo).toBeVisible();
    await expect(campo).toHaveAttribute('maxlength', '300');
    await campo.fill('Su audiencia es del sur y calza con la marca.');
    await enRadar(page, () => scGuardarYa());
    await enRadar(page, () => guardadosPendientes());
    const [x] = await leerBase(`propuestas?select=brief,seleccion&id=eq.${id}`);
    expect(x.brief.porque).toEqual({ 'ig:sintetica_01': 'Su audiencia es del sur y calza con la marca.' });
    expect(x.seleccion).toEqual(['ig:sintetica_01', 'ig:sintetica_02']);

    // al volver a abrirla, el porqué está en su fila
    await recargarAlDia(page);
    await enRadar(page, async pid => { await irA('scout'); scAbrirPropuesta(scPropuestas().find(y => y.id === pid)); }, id);
    await expect(page.locator('textarea[data-scporque="ig:sintetica_01"]')).toHaveValue('Su audiencia es del sur y calza con la marca.');

    const r = await rpc('crear_enlace_publico', { p_tipo: 'lista', p_propuesta_id: id }, 'equipo');
    expect(r.status).toBe(200);
    const { token } = await r.json();
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const anon = await ctx.newPage();
    const errAnon = await abrirPublica(anon, `/p/lista/${token}`);
    await expect(anon.locator('.pl-tarjeta[data-creador="ig:sintetica_01"] .pl-porque'))
      .toContainText('Su audiencia es del sur y calza con la marca.');
    await expect(anon.locator('.pl-tarjeta[data-creador="ig:sintetica_02"] .pl-porque')).toHaveCount(0);
    expect(errAnon).toEqual([]);
    await ctx.close();
    expect(errores).toEqual([]);
  } finally { await escribirBase(`propuestas?id=eq.${id}`, { metodo: 'DELETE' }); }
});
