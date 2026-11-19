// S55 · Formulario para creadores (docs/slices/S55-formulario-creadores.md, PRD v3 §2 fila 4 y §3).
//
//   * En la campaña (B), por creador, "Enviar formulario" crea un enlace /p/form/<token> (3 envíos, vence con la
//     campaña).
//   * Sin sesión y a 390 px, el creador ve la marca, la campaña y el brief, acepta y deja sus datos de envío
//     (validación en línea, consentimiento; desde S95, la dirección por partes: pruebas/s95-formulario-completo.spec.mjs)
//     y ve "Recibido", que no muestra lo enviado.
//   * En el Radar el creador queda en "Aceptó", con "Respondió: acepta", y quien tiene permiso ve sus datos de envío.
//   * El 4.º envío se rechaza y la página dice que el enlace ya se usó. Un "No" se registra y, desde el 2026-11-17,
//     deja al creador en "No aceptó" (migración no_acepto_y_quitar): ya no cuenta como invitado.
// Todo sintético: campaña con nombre único por corrida que se borra al final (enlaces y respuestas caen en cascada) y
// los contactos que el formulario completa vuelven a como estaban.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna, recargarAlDia } from './radar.mjs';
import { leerBase, escribirBase, supabaseLocal } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));

// Datos de envío sintéticos (no son de nadie). Desde S95 la dirección va por partes: región y comuna de la lista
// (Providencia, 13123, es de la Metropolitana, 13), calle y número; el teléfono es un celular chileno.
const DATOS = Object.freeze({
  nombre: `Persona Sintética ${SUF}`, calle: 'Calle Ficticia', numero: '123', depto: 'Depto 4', telefono: '+56 9 5555 0101',
});
/** Lo que manda la página (y la API): la región y la comuna por su código. */
const DATOS_API = Object.freeze({ ...DATOS, region: '13', comuna: '13123' });

/** Llena los datos de envío como una persona: la región, la comuna buscándola y lo demás escrito. */
const llenarEnvio = async anon => {
  await anon.fill('#fc_nombre', DATOS.nombre);
  await anon.selectOption('#fc_region', '13');
  await anon.click('#fc_comuna');
  await anon.keyboard.type('provi');
  await anon.keyboard.press('Enter');
  await expect(anon.locator('#fc_comuna')).toHaveValue('Providencia');
  for (const c of ['calle', 'numero', 'depto', 'telefono']) await anon.fill(`#fc_${c}`, DATOS[c]);
};

/** El contacto de una persona antes del test, para dejarlo igual al final. */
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

/** Crea en B una campaña con un creador y abre su vista: devuelve su código y el id del creador. */
const crearCampana = async (page, nombre) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cHasta', '2026-12-20');
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', `Marca S55 ${SUF}`);
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const [pid] = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  return { cod, pid };
};

/** Abre "Enviar formulario" de un creador, crea el enlace y devuelve el link. */
const crearEnlaceFormulario = async (page, pid) => {
  await page.locator(`#vCampana tr[data-pid="${pid}"] [data-accion="cv-form"]`).click();
  const dlg = page.locator('#cvFormDlg');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('#cvFormTit')).toContainText('Formulario para @');
  await expect(dlg).toContainText('Sirve para 3 envíos');
  await expect(dlg.locator('#cvFormResp')).toContainText('Todavía no responde');
  await expect(dlg.locator('.ep-nota')).toContainText('Vence el');
  await dlg.locator('[data-accion="enlace-crear"]').click();
  const url = await dlg.locator('[data-enlace-url]').inputValue();
  expect(url).toMatch(/\/p\/form\/[A-Za-z0-9_-]{43}$/);
  return url;
};

// Abre una ruta pública sin sesión: devuelve errores y peticiones.
const abrirPublica = async (anon, ruta) => {
  const errores = [], pedidos = [];
  await bloquearRedExterna(anon, errores);
  anon.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  anon.on('pageerror', e => errores.push(String(e)));
  anon.on('request', r => pedidos.push(new URL(r.url()).pathname));
  await anon.goto(ruta);
  await expect(anon.locator('#pub')).not.toHaveAttribute('data-estado', 'cargando');
  return { errores, pedidos };
};

const sinDesborde = async anon => {
  const { ancho, doc } = await anon.evaluate(() => ({ ancho: innerWidth, doc: document.documentElement.scrollWidth }));
  expect(doc).toBeLessThanOrEqual(ancho);
};

test('55.1 · B crea el enlace; sin sesión a 390 px el creador acepta con sus datos y ve "Recibido"; el Radar lo muestra como aceptó con sus datos; el 4.º envío se rechaza',
  async ({ page, browser }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const { cod, pid } = await crearCampana(page, `Formulario ${SUF}`);
  const contactoAntes = await fotoContacto(pid);
  try {
    // la fila: sin respuesta todavía, con su botón
    const fila = page.locator(`#vCampana tr[data-pid="${pid}"]`);
    await expect(fila.locator('[data-respondio]')).toHaveCount(0);
    await expect(fila.locator('[data-accion="cv-form"]')).toHaveText('Enviar formulario');
    const url = await crearEnlaceFormulario(page, pid);
    const [enlace] = await leerBase(`enlaces_publicos?select=tipo,campana_id,persona_id,max_usos,expira_en&campana_id=eq.${q(cod)}`);
    expect(enlace).toMatchObject({ tipo: 'formulario', campana_id: cod, persona_id: pid, max_usos: 3 });
    expect(Date.parse(enlace.expira_en) - Date.now()).toBeLessThanOrEqual(366 * 86400000);
    await page.keyboard.press('Escape');
    await expect(page.locator('#cvFormDlg')).toBeHidden();

    // ---- el creador, sin sesión, en el celular ----
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const anon = await ctx.newPage();
    const ruta = new URL(url).pathname;
    const { errores: e2, pedidos } = await abrirPublica(anon, ruta);
    await expect(anon.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    await expect(anon.locator('h1')).toHaveText('Formulario de campaña');
    await expect(anon.locator('.fc-camp')).toHaveText(`Formulario ${SUF}`);
    await expect(anon.locator('.fc-marca')).toHaveText(`Marca S55 ${SUF}`);
    await expect(anon.locator('.fc-fechas')).toContainText('20 de diciembre de 2026');
    await expect(anon.locator('.fc-para')).toContainText('@');
    await sinDesborde(anon);

    // aún no eligió: el botón no está; elegir Sí abre los datos de envío
    await expect(anon.locator('#fcEnviar')).toBeHidden();
    await anon.getByText('Sí, acepto').click();
    await expect(anon.locator('#fcEnvio')).toBeVisible();
    await expect(anon.locator('#fcEnviar')).toHaveText('Enviar mis datos');
    for (const lbl of ['Nombre y apellido', 'Región', 'Comuna', 'Calle', 'Número', 'Depto / casa', 'Celular']) {
      await expect(anon.getByLabel(lbl, { exact: false }).first()).toBeVisible();
    }
    await expect(anon.locator('#fc_telefono')).toHaveAttribute('type', 'tel');
    await expect(anon.locator('#fc_telefono')).toHaveAttribute('autocomplete', 'tel');
    await expect(anon.locator('.fc-consiente')).toContainText('solo para enviarme el producto de esta campaña');

    // validación en línea: al salir del campo, y se limpia al corregir
    await anon.fill('#fc_telefono', 'llámame');
    await anon.locator('#fc_nombre').focus();
    await expect(anon.locator('#fc_telefono_err')).toContainText('+56 9 y 8 dígitos');
    await expect(anon.locator('#fc_telefono')).toHaveAttribute('aria-invalid', 'true');
    await anon.fill('#fc_telefono', DATOS.telefono);
    await expect(anon.locator('#fc_telefono_err')).toBeEmpty();
    // enviar con faltantes: marca los errores y lleva el foco al primero, sin borrar lo escrito
    await anon.click('#fcEnviar');
    await expect(anon.locator('#fc_nombre_err')).toContainText('nombre');
    await expect(anon.locator('#fc_nombre')).toBeFocused();
    await expect(anon.locator('#fc_telefono')).toHaveValue(DATOS.telefono);
    // cada campo lleva su límite (la base lo vuelve a revisar: 55.2)
    await expect(anon.locator('#fc_nombre')).toHaveAttribute('maxlength', '120');
    await expect(anon.locator('#fc_referencia')).toHaveAttribute('maxlength', '120');

    await llenarEnvio(anon);
    // sin consentimiento no se manda
    await anon.click('#fcEnviar');
    await expect(anon.locator('#fc_consiente_err')).toContainText('Marca la casilla');
    expect(pedidos.filter(p => p.endsWith('/enviar_formulario'))).toEqual([]);
    await anon.check('#fc_consiente');
    await anon.click('#fcEnviar');

    await expect(anon.locator('#fcRecibido h2')).toHaveText('Recibido');
    await expect(anon.locator('#fcRecibido')).toBeFocused();
    // "Recibido" no muestra lo enviado
    const texto = await anon.locator('#pub').innerText();
    for (const v of Object.values(DATOS)) expect(texto).not.toContain(v);
    expect(await anon.locator('input, textarea').count()).toBe(0);
    await sinDesborde(anon);
    // solo RPC públicas; ninguna tabla; nada guardado en el navegador
    expect([...new Set(pedidos.filter(p => p.startsWith('/rest/')))].sort())
      .toEqual(['/rest/v1/rpc/enlace_publico_estado', '/rest/v1/rpc/enviar_formulario', '/rest/v1/rpc/formulario_publico']);
    expect(await anon.evaluate(() => Object.keys(localStorage))).toEqual([]);
    expect(e2).toEqual([]);

    // ---- en la base ----
    const [resp] = await leerBase(`respuestas_formulario?select=acepta,nombre,direccion,numero,depto,comuna,region,telefono,consentimiento_en&campana_id=eq.${q(cod)}`);
    expect(resp).toMatchObject({ acepta: true, nombre: DATOS.nombre, direccion: DATOS.calle, numero: DATOS.numero,
      depto: DATOS.depto, comuna: 'Providencia', region: 'Metropolitana de Santiago', telefono: DATOS.telefono });
    expect(resp.consentimiento_en).not.toBeNull();
    const [cc] = await leerBase(`campana_creadores?select=extra&campana_id=eq.${q(cod)}&persona_id=eq.${q(pid)}`);
    expect(cc.extra.estado).toBe('acepto');
    expect(cc.extra.formulario.respuesta).toBe('si');
    expect(JSON.stringify(cc.extra)).not.toContain(DATOS.telefono);
    // anon no lee la tabla
    const { url: sb, clave } = supabaseLocal();
    expect((await fetch(`${sb}/rest/v1/respuestas_formulario?select=id`, { headers: { apikey: clave } })).ok).toBe(false);

    // ---- en el Radar: aceptó, respondió y sus datos para quien tiene permiso ----
    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    const fila2 = page.locator(`#vCampana tr[data-pid="${pid}"]`);
    await expect(fila2.locator('select[data-estado]')).toHaveValue('acepto');
    await expect(fila2.locator('[data-respondio="si"]')).toHaveText('Respondió: acepta');
    await expect(page.locator('#cvCifras')).toContainText('Aceptaron');
    await fila2.locator('[data-accion="cv-form"]').click();
    const resp2 = page.locator('#cvFormDlg #cvFormResp');
    await expect(resp2).toContainText('Acepta');
    for (const v of [DATOS.nombre, 'Calle Ficticia 123, Depto 4', 'Providencia, Metropolitana de Santiago', DATOS.telefono]) {
      await expect(resp2).toContainText(v);
    }
    await expect(page.locator('#cvFormDlg .ep-item')).toHaveCount(1);
    await page.locator('#cvFormDlg [data-accion="cv-form-cerrar"]').click();
    await expect(page.locator('#cvFormDlg')).toBeHidden();
    // quien no es miembro no ve las respuestas
    expect(await leerBase(`respuestas_formulario?select=id&campana_id=eq.${q(cod)}`, { rol: 'sinacceso' })).toEqual([]);

    // ---- máximo 3 envíos: dos más pasan, el 4.º se rechaza ----
    const token = ruta.split('/').pop();
    expect(await enviarApi(token, true, { ...DATOS_API, consiente: true })).toEqual({ ok: true });
    // la página abierta antes de agotarse: el 4.º envío desde la página dice que el enlace ya no recibe
    const anon2 = await ctx.newPage();
    await abrirPublica(anon2, ruta);
    await anon2.getByText('No, gracias').click();
    await expect(anon2.locator('#fcEnviar')).toHaveText('Enviar respuesta');
    expect(await enviarApi(token, false, {})).toEqual({ ok: true });
    await anon2.click('#fcEnviar');
    await expect(anon2.locator('#fcAviso')).toContainText('ya no recibe respuestas');
    expect(await enviarApi(token, true, { ...DATOS_API, consiente: true })).toEqual({ ok: false, motivo: 'enlace' });
    expect(await leerBase(`respuestas_formulario?select=id&campana_id=eq.${q(cod)}`, { contar: true })).toBe(3);
    // y al abrirlo de nuevo: ya se usó
    await anon.goto(ruta);
    await expect(anon.locator('#pub')).toHaveAttribute('data-estado', 'agotado');
    await expect(anon.locator('h1')).toHaveText('Este enlace ya se usó');
    await ctx.close();
    expect(errores).toEqual([]);
  } finally {
    await borrarCampana(cod);
    await restaurarContacto(pid, contactoAntes);
  }
});

test('55.2 · a 1440 px el creador dice que no: se registra sin datos y queda en "No aceptó"; la base rechaza campos demasiado largos',
  async ({ page, browser }) => {
  await enB(page);
  await abrirRadar(page);
  const { cod, pid } = await crearCampana(page, `Formulario no ${SUF}`);
  const contactoAntes = await fotoContacto(pid);
  try {
    const url = await crearEnlaceFormulario(page, pid);
    const token = url.split('/').pop();
    // la base revisa el largo aunque la página no lo deje escribir
    expect(await enviarApi(token, true, { ...DATOS_API, nombre: 'n'.repeat(121), consiente: true }))
      .toEqual({ ok: false, motivo: 'datos', campos: ['nombre'] });
    expect(await enviarApi(token, true, { ...DATOS_API })).toEqual({ ok: false, motivo: 'consentimiento' });

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const anon = await ctx.newPage();
    const { errores } = await abrirPublica(anon, new URL(url).pathname);
    await anon.getByText('No, gracias').click();
    await expect(anon.locator('#fcEnvio')).toBeHidden();
    await expect(anon.locator('#fcNo')).toBeVisible();
    await anon.click('#fcEnviar');
    await expect(anon.locator('#fcRecibido h2')).toHaveText('Recibido');
    await sinDesborde(anon);
    expect(errores).toEqual([]);
    await ctx.close();

    const filas = await leerBase(`respuestas_formulario?select=acepta,nombre,telefono&campana_id=eq.${q(cod)}`);
    expect(filas).toEqual([{ acepta: false, nombre: null, telefono: null }]);
    const [cc] = await leerBase(`campana_creadores?select=extra&campana_id=eq.${q(cod)}&persona_id=eq.${q(pid)}`);
    expect(cc.extra.formulario.respuesta).toBe('no');
    expect(cc.extra.estado).toBe('rechazo');   // 2026-11-17: el "no" lo deja en No aceptó
    expect(await fotoContacto(pid)).toEqual(contactoAntes);

    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    const fila = page.locator(`#vCampana tr[data-pid="${pid}"]`);
    await expect(fila.locator('[data-respondio="no"]')).toHaveText('Respondió: no acepta');
    await expect(fila.locator('select[data-estado]')).toHaveValue('rechazo');
    await expect(fila).toHaveClass(/\brechazo\b/);
    await fila.locator('[data-accion="cv-form"]').click();
    await expect(page.locator('#cvFormDlg #cvFormResp')).toContainText('No acepta');
  } finally {
    await borrarCampana(cod);
    await restaurarContacto(pid, contactoAntes);
  }
});
