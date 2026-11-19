// S95 · Formulario del creador más completo (docs/slices/S95-formulario-mas-completo.md, decisión U10).
//
//   * En el brief de B: "Variantes del producto" (campanas.extra.variantes) y "Requiere aprobación antes de publicar"
//     (campanas.extra.aprobacion); la vista de la campaña los muestra.
//   * Sin sesión y a 390 px, el creador elige región, busca la comuna sin tildes ("provi" → Providencia), escribe calle
//     y número, elige su talla y marca "Entiendo que no publico nada sin la aprobación de la marca". Sin número, o con
//     un celular raro, el error va junto al campo, arriba un resumen, y no se envía nada.
//   * La base rechaza una comuna de otra región, una variante inventada y el envío sin aceptar la aprobación.
//   * En el Radar: el diálogo "Formulario" muestra la variante, la dirección completa y "Aceptó no publicar sin
//     aprobación"; "Descargar envíos" baja un .xlsx con quien aceptó (y queda en la actividad).
//   * Sin aprobación ni variantes en la campaña, ni la casilla ni las preguntas.
// Todo sintético: campañas con nombre único por corrida que se borran al final (enlaces y respuestas caen en cascada) y
// los contactos que el formulario completa vuelven a como estaban.
import { test, expect } from '@playwright/test';
import readXlsxFile from 'read-excel-file/node';
import { abrirRadar, enRadar, bloquearRedExterna, recargarAlDia } from './radar.mjs';
import { leerBase, escribirBase, supabaseLocal } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));

// Datos de envío sintéticos (no son de nadie). Providencia (13123) es de la Metropolitana (13); Concepción (08101), del
// Biobío (08).
const DATOS = Object.freeze({ nombre: `Persona S95 ${SUF}`, calle: 'Pasaje Ficticio', numero: '95', depto: 'Casa 2',
  referencia: 'Portón verde', telefono: '9 5555 0195' });
const API = Object.freeze({ nombre: DATOS.nombre, region: '13', comuna: '13123', calle: DATOS.calle, numero: DATOS.numero,
  telefono: '+56 9 5555 0195', variantes: { Talla: 'M' }, aprobacion: true, consiente: true });

const fotoContacto = async pid => (await leerBase(`contactos?select=persona_id,telefono,direccion&persona_id=eq.${q(pid)}`))[0] || null;
const restaurarContacto = async (pid, antes) => {
  if (!antes) await escribirBase(`contactos?persona_id=eq.${q(pid)}`, { metodo: 'DELETE' });
  else await escribirBase(`contactos?persona_id=eq.${q(pid)}`, { metodo: 'PATCH', cuerpo: { telefono: antes.telefono, direccion: antes.direccion } });
};
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' });

// enviar_formulario como anon, por la Data API
const enviarApi = async (token, acepta, datos) => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/rest/v1/rpc/enviar_formulario`, {
    method: 'POST', headers: { apikey: clave, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token, p_acepta: acepta, p_datos: datos }),
  });
  expect(r.status).toBe(200);
  return r.json();
};

/** Crea en B una campaña con un creador, con lo que pida el brief, y abre su vista. */
const crearCampana = async (page, nombre, { variantes = '', aprobacion = false, antes = async () => {} } = {}) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cHasta', '2026-12-20');
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', `Marca S95 ${SUF}`);
  await antes();
  await page.fill('#cVar', variantes);
  if (aprobacion) await page.check('#cAprob');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const [pid] = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  return { cod, pid };
};

/** Abre "Formulario" de un creador, crea el enlace y devuelve el link (y deja el diálogo cerrado). */
const crearEnlace = async (page, pid) => {
  await page.locator(`#vCampana tr[data-pid="${pid}"] [data-accion="cv-form"]`).click();
  const dlg = page.locator('#cvFormDlg');
  await expect(dlg).toBeVisible();
  await dlg.locator('[data-accion="enlace-crear"]').click();
  const url = await dlg.locator('[data-enlace-url]').inputValue();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  return url;
};

const abrirPublica = async (anon, ruta) => {
  const errores = [], pedidos = [];
  await bloquearRedExterna(anon, errores);
  anon.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  anon.on('pageerror', e => errores.push(String(e)));
  anon.on('request', r => pedidos.push(new URL(r.url()).pathname));
  await anon.goto(ruta);
  await expect(anon.locator('#pub')).toHaveAttribute('data-estado', 'valido');
  return { errores, pedidos };
};

const sinDesborde = async anon => {
  const { ancho, doc } = await anon.evaluate(() => ({ ancho: innerWidth, doc: document.documentElement.scrollWidth }));
  expect(doc).toBeLessThanOrEqual(ancho);
};

test('95.1 · con variantes y aprobación: el creador completa en el celular; los errores van junto al campo; el Radar muestra el envío y lo descarga',
  async ({ page, browser }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const { cod, pid } = await crearCampana(page, `Formulario completo ${SUF}`, { variantes: 'Talla: S, M, L', aprobacion: true,
    // el brief no deja crear la campaña con una variante mal escrita: lo dice y deja el foco en el campo
    antes: async () => {
      await page.fill('#cVar', 'Talla S M L');
      await page.click('#bCrear');
      await expect(page.locator('#briefAviso')).toContainText('Revisa la línea 1 de «Variantes»');
      await expect(page.locator('#cVar')).toBeFocused();
    } });
  const contactoAntes = await fotoContacto(pid);
  try {
    const [camp] = await leerBase(`campanas?select=extra&id=eq.${q(cod)}`);
    expect(camp.extra).toMatchObject({ aprobacion: true, variantes: [{ nombre: 'Talla', opciones: ['S', 'M', 'L'] }] });
    await expect(page.locator('#vCampana .cv-brief')).toContainText('Talla (S, M, L)');
    await expect(page.locator('#vCampana .cv-brief')).toContainText('Requiere aprobación antes de publicar');
    const url = await crearEnlace(page, pid);
    const ruta = new URL(url).pathname;
    const token = ruta.split('/').pop();

    // ---- la base revisa lo mismo que la página, y lo rechazado no gasta usos ----
    expect(await enviarApi(token, true, { ...API, comuna: '08101' })).toEqual({ ok: false, motivo: 'datos', campos: ['comuna'] });
    expect(await enviarApi(token, true, { ...API, variantes: { Talla: 'XXL' } })).toEqual({ ok: false, motivo: 'datos', campos: ['variantes'] });
    expect(await enviarApi(token, true, { ...API, aprobacion: false })).toEqual({ ok: false, motivo: 'datos', campos: ['aprobacion'] });
    expect(await enviarApi(token, true, { ...API, telefono: '+56 2 2555 0195' })).toEqual({ ok: false, motivo: 'datos', campos: ['telefono'] });
    expect(await leerBase(`respuestas_formulario?select=id&campana_id=eq.${q(cod)}`, { contar: true })).toBe(0);

    // ---- el creador, sin sesión, en el celular ----
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const anon = await ctx.newPage();
    const { errores: e2, pedidos } = await abrirPublica(anon, ruta);
    await expect(anon.locator('.fc-aprob-nota')).toContainText('pide aprobación');
    await anon.getByText('Sí, acepto').click();
    await expect(anon.locator('#fcEnvio')).toBeVisible();
    await expect(anon.locator('#fc_region')).toHaveAttribute('autocomplete', 'address-level1');
    await expect(anon.locator('#fc_comuna')).toHaveAttribute('autocomplete', 'address-level2');
    await expect(anon.locator('#fc_calle')).toHaveAttribute('autocomplete', 'address-line1');
    await expect(anon.locator('#fc_telefono')).toHaveAttribute('inputmode', 'tel');
    await expect(anon.locator('#fc_comuna')).toBeDisabled();       // primero, la región
    await expect(anon.locator('fieldset.fc-variante legend')).toHaveText(['Talla']);
    await expect(anon.locator('#fc_aprobacion')).toBeVisible();
    await expect(anon.locator('.fc-aprob')).toContainText('Entiendo que no publico nada sin la aprobación de la marca');

    // sin número y con un celular raro: el error junto al campo, el resumen arriba, y no se envía
    await anon.fill('#fc_nombre', DATOS.nombre);
    await anon.selectOption('#fc_region', '13');
    await anon.click('#fc_comuna');
    await anon.keyboard.type('provi');
    await anon.keyboard.press('Enter');
    await expect(anon.locator('#fc_comuna')).toHaveValue('Providencia');
    await anon.fill('#fc_calle', DATOS.calle);
    await anon.fill('#fc_telefono', '2 2555 0195');
    await anon.check('#fc_consiente');
    await anon.click('#fcEnviar');
    await expect(anon.locator('#fc_numero_err')).toHaveText('Escribe el número o S/N.');
    await expect(anon.locator('#fc_numero')).toHaveAttribute('aria-invalid', 'true');
    await expect(anon.locator('#fc_numero')).toHaveAttribute('aria-describedby', /fc_numero_err/);
    await expect(anon.locator('#fc_telefono_err')).toContainText('+56 9 y 8 dígitos');
    await expect(anon.locator('#fc_variante_0_err')).toHaveText('Elige una opción de «Talla».');
    await expect(anon.locator('#fc_aprobacion_err')).toContainText('confirma que no publicarás');
    await expect(anon.locator('#fcResumen')).toHaveText('Revisa 4 datos: Número, Celular, Talla y Aprobación de la marca.');
    await expect(anon.locator('#fc_numero')).toBeFocused();
    expect(pedidos.filter(p => p.endsWith('/enviar_formulario'))).toEqual([]);

    // la región cambia: la comuna de otra región se vuelve a elegir
    await anon.selectOption('#fc_region', '08');
    await expect(anon.locator('#fc_comuna')).toHaveValue('');
    await anon.click('#fc_comuna');
    await anon.keyboard.type('concep');
    await anon.keyboard.press('Enter');
    await expect(anon.locator('#fc_comuna')).toHaveValue('Concepción');
    await anon.selectOption('#fc_region', '13');
    await anon.click('#fc_comuna');
    await anon.keyboard.type('provi');
    await anon.keyboard.press('Enter');

    // lo corrige y lo manda (el autocompletar puede dejar el número pegado a la calle: se separa solo)
    await anon.fill('#fc_calle', `${DATOS.calle} ${DATOS.numero}`);
    await anon.locator('#fc_depto').focus();
    await expect(anon.locator('#fc_calle')).toHaveValue(DATOS.calle);
    await expect(anon.locator('#fc_numero')).toHaveValue(DATOS.numero);
    await anon.fill('#fc_depto', DATOS.depto);
    await anon.fill('#fc_referencia', DATOS.referencia);
    await anon.fill('#fc_telefono', DATOS.telefono);
    await anon.locator('fieldset.fc-variante').getByText('M', { exact: true }).click();
    await anon.check('#fc_aprobacion');
    await expect(anon.locator('#fcResumen')).toBeHidden();
    await anon.click('#fcEnviar');
    await expect(anon.locator('#fcRecibido h2')).toHaveText('Recibido');
    await sinDesborde(anon);
    expect(e2).toEqual([]);
    await ctx.close();

    // ---- en la base ----
    const [resp] = await leerBase(`respuestas_formulario?select=acepta,nombre,region,comuna,comuna_cut,direccion,numero,depto,referencia,telefono,variantes,acepta_aprobacion&campana_id=eq.${q(cod)}`);
    expect(resp).toEqual({ acepta: true, nombre: DATOS.nombre, region: 'Metropolitana de Santiago', comuna: 'Providencia',
      comuna_cut: '13123', direccion: DATOS.calle, numero: DATOS.numero, depto: DATOS.depto, referencia: DATOS.referencia,
      telefono: '+56 9 5555 0195', variantes: { Talla: 'M' }, acepta_aprobacion: true });

    // ---- en el Radar ----
    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await page.locator(`#vCampana tr[data-pid="${pid}"] [data-accion="cv-form"]`).click();
    const r = page.locator('#cvFormDlg #cvFormResp');
    await expect(r).toContainText(`${DATOS.calle} ${DATOS.numero}, ${DATOS.depto}`);
    await expect(r).toContainText('Providencia, Metropolitana de Santiago');
    await expect(r).toContainText('Talla: M');
    await expect(r).toContainText('Aceptó no publicar sin aprobación de la marca.');
    await page.keyboard.press('Escape');

    await expect(page.locator('#cvEnviosNota')).toContainText('compártelo solo con el courier');
    const [descarga] = await Promise.all([page.waitForEvent('download'), page.click('#cvEnvios')]);
    expect(descarga.suggestedFilename()).toMatch(new RegExp(`^envios-${cod}-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`));
    const filas = (await readXlsxFile(await descarga.path()))[0].data;
    expect(filas[0]).toEqual(['Creador', 'Nombre', 'Dirección', 'Comuna', 'Región', 'Teléfono', 'Variante', 'Referencia']);
    expect(filas).toHaveLength(2);
    expect(filas[1].slice(1)).toEqual([DATOS.nombre, `${DATOS.calle} ${DATOS.numero}, ${DATOS.depto}`, 'Providencia',
      'Metropolitana de Santiago', '+56 9 5555 0195', 'Talla: M', DATOS.referencia]);
    await expect(page.locator('#avisos')).toContainText('Envíos descargados: 1 creador.');
    expect(await enRadar(page, () => actividadDeSesion())).toMatchObject({ descarga_envios: 1 });
    expect(errores).toEqual([]);
  } finally {
    await borrarCampana(cod);
    await restaurarContacto(pid, contactoAntes);
  }
});

test('95.2 · sin aprobación ni variantes, ni la casilla ni las preguntas; a 1440 px envía con lo justo', async ({ page, browser }) => {
  await enB(page);
  await abrirRadar(page);
  const { cod, pid } = await crearCampana(page, `Formulario simple ${SUF}`);
  const contactoAntes = await fotoContacto(pid);
  try {
    const [camp] = await leerBase(`campanas?select=extra&id=eq.${q(cod)}`);
    expect(camp.extra).toMatchObject({ aprobacion: false, variantes: [] });
    // "Descargar envíos" sin nadie que haya aceptado: lo dice y no baja nada
    await page.click('#cvEnvios');
    await expect(page.locator('#avisos')).toContainText('Nadie ha aceptado con sus datos todavía');
    const url = await crearEnlace(page, pid);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const anon = await ctx.newPage();
    const { errores } = await abrirPublica(anon, new URL(url).pathname);
    await expect(anon.locator('.fc-aprob-nota')).toHaveCount(0);
    await anon.getByText('Sí, acepto').click();
    await expect(anon.locator('#fc_aprobacion')).toHaveCount(0);
    await expect(anon.locator('fieldset.fc-variante')).toHaveCount(0);
    await anon.fill('#fc_nombre', DATOS.nombre);
    await anon.selectOption('#fc_region', '08');
    await anon.click('#fc_comuna');
    await anon.keyboard.type('concepcion');      // sin tilde
    await anon.keyboard.press('Tab');             // una sola calza: al salir queda elegida
    await expect(anon.locator('#fc_comuna')).toHaveValue('Concepción');
    await anon.fill('#fc_calle', DATOS.calle);
    await anon.fill('#fc_numero', 's/n');
    await anon.fill('#fc_telefono', '+56955550195');
    await anon.check('#fc_consiente');
    await anon.click('#fcEnviar');
    await expect(anon.locator('#fcRecibido h2')).toHaveText('Recibido');
    await sinDesborde(anon);
    expect(errores).toEqual([]);
    await ctx.close();
    const [resp] = await leerBase(`respuestas_formulario?select=comuna,region,numero,telefono,variantes,acepta_aprobacion&campana_id=eq.${q(cod)}`);
    expect(resp).toEqual({ comuna: 'Concepción', region: 'Biobío', numero: 'S/N', telefono: '+56 9 5555 0195',
      variantes: null, acepta_aprobacion: null });
  } finally {
    await borrarCampana(cod);
    await restaurarContacto(pid, contactoAntes);
  }
});
