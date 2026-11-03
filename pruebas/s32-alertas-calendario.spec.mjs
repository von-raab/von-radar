// S32 · Alertas y calendario de campañas (solo en B): el banner arriba del Home con la alerta más urgente y
// "N alertas", desplegable con el enlace a cada campaña y "Marcar como hecho" en los pasos manuales; la pestaña
// Calendario de Campañas con una barra por campaña, hoy marcado y las campañas con alerta en rojo; y la tabla
// campana_pasos (RLS para miembros). En A nada cambia. Todo lo que se escribe es sintético, con sufijo de esta
// corrida, y la base es compartida: se cuenta lo de la campaña propia, no el total.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
// fechas locales (el Radar compara AAAA-MM-DD en la fecha local, hoyISO)
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno', 'b'));
  return abrirRadar(page, opciones);
};
// Crea una campaña en B con las fechas dadas y devuelve su código.
const crearCampana = async (page, nom, desde, hasta) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  // Desde S37, en B la lista de sugeridos deja a la vista, en "Agregado" (aria-disabled), a quienes ya están
  // elegidos, y la elección sigue de una campaña a la siguiente: se agrega el primero que todavía no está.
  const libre = '#sug [data-add]:not([aria-disabled="true"])';
  await page.waitForSelector(`#vCamp:not(.oculto) ${libre}`);
  await page.click(libre);
  await page.fill('#cNom', nom);
  await page.fill('#cCli', 'Cliente S32');
  await page.fill('#cDesde', desde);
  await page.fill('#cHasta', hasta);
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');   // S38: en B se abre la vista de la campaña
  const cod = (await page.textContent('#cvCod')).trim();
  await enRadar(page, () => guardadosPendientes());
  return cod;
};
const volverAlHome = async page => {
  await page.click('#navHome');
  await page.waitForSelector('#vHome:not(.oculto)');
};

test('campaña que termina mañana + paso vencido: 2 alertas en el banner; marcar el paso deja 1', async ({ page }) => {
  const errores = await abrirEnB(page);
  const nom = `Alerta S32 ${SUF}`;
  const cod = await crearCampana(page, nom, iso(-5), iso(1));
  // el paso manual vencido entra por la Data API con la sesión de equipo (la RLS deja escribir a los miembros)
  const r = await escribirBase('campana_pasos', { cuerpo: { campana_id: cod, paso: `Despachar ${SUF}`, vence: iso(-2) } });
  expect(r.status, 'un miembro puede agregar pasos').toBe(201);
  expect(r.filas[0]).toMatchObject({ campana_id: cod, hecho_at: null, hecho_por: null });
  const pasoId = r.filas[0].id;

  // al recargar, los pasos se leen: el banner trae las dos alertas de esta campaña, la del paso primero
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  const banner = page.locator('#hAlertas');
  await expect(banner).toBeVisible();
  await expect(banner.locator('.hal-cab')).toContainText(/\d+ alertas?/);
  await expect.poll(() => banner.locator(`.hal-it[data-camp="${cod}"]`).count()).toBe(2);
  const nTotal = Number(await banner.getAttribute('data-n'));
  expect(nTotal).toBeGreaterThanOrEqual(2);
  // cerrado al entrar; la línea lo despliega
  await expect(page.locator('#hAlLista')).toBeHidden();
  await page.click('#hAlertas .hal-cab');
  await expect(page.locator('#hAlLista')).toBeVisible();
  await expect(page.locator('#hAlertas .hal-cab')).toHaveAttribute('aria-expanded', 'true');
  const mias = banner.locator(`.hal-it[data-camp="${cod}"]`);
  await expect(mias.nth(0)).toHaveClass(/\bal-paso\b/);
  await expect(mias.nth(0)).toContainText(`Despachar ${SUF}`);
  await expect(mias.nth(0)).toContainText('venció hace 2 días');
  await expect(mias.nth(1)).toHaveClass(/\bal-termina\b/);
  await expect(mias.nth(1)).toContainText(`${nom} termina mañana`);
  // solo el paso trae "Marcar como hecho"; las dos traen el enlace a la campaña
  await expect(mias.nth(0).locator('[data-accion="paso-hecho"]')).toBeVisible();
  await expect(mias.nth(1).locator('[data-accion="paso-hecho"]')).toHaveCount(0);
  await expect(mias.locator('[data-accion="alerta-abrir"]')).toHaveCount(2);

  // marcar el paso: queda 1 alerta de esta campaña, el total baja en uno y la base lo firma con quien marcó
  await page.click(`#hAlertas [data-paso="${pasoId}"] [data-accion="paso-hecho"]`);
  await expect(banner.locator(`.hal-it[data-camp="${cod}"]`)).toHaveCount(1);
  await expect(banner.locator(`.hal-it[data-camp="${cod}"]`)).toContainText('termina mañana');
  expect(Number(await banner.getAttribute('data-n'))).toBe(nTotal - 1);
  await expect(page.locator('#hAlLista')).toBeVisible();   // sigue desplegado
  await enRadar(page, () => guardadosPendientes());
  const [fila] = await leerBase(`campana_pasos?select=hecho_at,hecho_por&id=eq.${pasoId}`);
  expect(fila.hecho_at).toBeTruthy();
  const [{ created_by }] = await leerBase(`campanas?select=created_by&id=eq.${q(cod)}`);
  expect(fila.hecho_por).toBe(created_by);
  // al recargar sigue en 1: el paso ya no vuelve
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect.poll(() => banner.locator(`.hal-it[data-camp="${cod}"]`).count()).toBe(1);

  // "Abrir campaña" abre la vista de esa campaña (S40; antes, la lista de Campañas)
  await page.click('#hAlertas .hal-cab');
  await page.click(`#hAlertas .hal-it[data-camp="${cod}"] [data-accion="alerta-abrir"]`);
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await expect(page.locator('#cvCod')).toHaveText(cod);
  expect(errores).toEqual([]);
});

test('vencida sin cerrar y empieza pronto también avisan; en curso y lejos de sus fechas, no', async ({ page }) => {
  const errores = await abrirEnB(page);
  const vencida = await crearCampana(page, `Vencida S32 ${SUF}`, iso(-30), iso(-1));
  const empieza = await crearCampana(page, `Empieza S32 ${SUF}`, iso(3), iso(40));
  const tranquila = await crearCampana(page, `Tranquila S32 ${SUF}`, iso(-10), iso(20));
  await volverAlHome(page);
  const banner = page.locator('#hAlertas');
  await expect(banner.locator(`.hal-it[data-camp="${vencida}"]`)).toHaveCount(1);
  await expect(banner.locator(`.hal-it[data-camp="${vencida}"]`)).toHaveClass(/\bal-vencida\b/);
  await expect(banner.locator(`.hal-it[data-camp="${vencida}"]`)).toContainText('terminó ayer y sigue sin cerrar');
  await expect(banner.locator(`.hal-it[data-camp="${empieza}"]`)).toHaveCount(1);
  await expect(banner.locator(`.hal-it[data-camp="${empieza}"]`)).toContainText('empieza en 3 días');
  await expect(banner.locator(`.hal-it[data-camp="${tranquila}"]`)).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('el calendario: una barra por campaña del mes, hoy marcado, la campaña con alerta en rojo; la barra abre la campaña', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errores = await abrirEnB(page);
  const conAlerta = await crearCampana(page, `Roja S32 ${SUF}`, iso(-3), iso(1));
  const sinAlerta = await crearCampana(page, `Larga S32 ${SUF}`, iso(-2), iso(25));
  await page.click('#navCamps');
  await page.waitForSelector('#vCamps:not(.oculto)');
  const pest = page.locator('#cpsPestanas');
  await expect(pest).toBeVisible();
  await expect(pest.locator('[data-modo="lista"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#cpsCalendario')).toBeHidden();

  await page.click('#cpsPestanas [data-modo="calendario"]');
  await expect(page.locator('#cpsCalendario')).toBeVisible();
  await expect(page.locator('#cpsLista')).toBeHidden();
  const hoy = iso(0);
  await expect(page.locator('#cpsCalendario .cal-dia.hoy')).toHaveCount(1);
  await expect(page.locator('#cpsCalendario .cal-dia.hoy b')).toHaveText(String(Number(hoy.slice(8, 10))));
  await expect(page.locator('#cpsCalendario .cal-dia[aria-current="date"]')).toHaveCount(1);
  const roja = page.locator(`#cpsCalendario .cal-barra[data-id="${conAlerta}"]`);
  const larga = page.locator(`#cpsCalendario .cal-barra[data-id="${sinAlerta}"]`);
  await expect(roja).toBeVisible();
  await expect(roja).toHaveClass(/\balerta\b/);
  await expect(larga).toBeVisible();
  await expect(larga).not.toHaveClass(/\balerta\b/);
  // la barra va de la columna del inicio a la del término, recortada al mes: la larga sigue después si cruza el mes
  if (iso(25).slice(0, 7) !== hoy.slice(0, 7)) await expect(larga).toHaveClass(/\bdespues\b/);
  else await expect(larga).not.toHaveClass(/\bdespues\b/);
  // el mes anterior y "Hoy"
  const mesTxt = await page.locator('#cpsCalendario .cal-mes').textContent();
  await page.click('#cpsCalendario [data-accion="cal-mes"][data-n="-1"]');
  await expect(page.locator('#cpsCalendario .cal-mes')).not.toHaveText(mesTxt);
  await expect(page.locator('#cpsCalendario .cal-dia.hoy')).toHaveCount(0);
  await page.click('#cpsCalendario [data-accion="cal-hoy"]');
  await expect(page.locator('#cpsCalendario .cal-mes')).toHaveText(mesTxt);
  // sin desborde a ningún ancho
  for (const ancho of [1280, 390]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `calendario a ${ancho} px`).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  // la barra abre la vista de esa campaña (S40); al volver a Campañas sigue el calendario
  await roja.click();
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await expect(page.locator('#cvCod')).toHaveText(conAlerta);
  await page.click('#navCamps');
  await expect(pest.locator('[data-modo="calendario"]')).toHaveAttribute('aria-selected', 'true');

  // de vuelta en A (sin recargar) las pestañas y el calendario desaparecen y la lista sigue
  await page.click('#cpsPestanas [data-modo="calendario"]');
  await expect(page.locator('#cpsCalendario')).toBeVisible();
  await page.click('[data-diseno-btn="a"]');
  await expect(pest).toBeHidden();
  await expect(page.locator('#cpsCalendario')).toBeHidden();
  await expect(page.locator('#cpsLista')).toBeVisible();
  expect(errores).toEqual([]);
});

test('si las tareas manuales no se pueden leer, el banner lo dice (sin prometer que no hay atrasadas) y "Reintentar" las lee',
  async ({ page }) => {
  const PASOS = '**/rest/v1/campana_pasos*';
  await page.route(PASOS, route => route.fulfill({ status: 500, contentType: 'application/json',
    body: JSON.stringify({ message: 'falla simulada' }) }));
  const errores = await abrirEnB(page);
  const banner = page.locator('#hAlertas');
  await expect(banner.locator('.hal-aviso')).toContainText('No se pudieron leer las tareas manuales', { timeout: 15000 });
  await expect(banner).not.toContainText('no hay pasos manuales atrasados');
  await page.unroute(PASOS);
  await banner.locator('[data-accion="alertas-reintentar"]').click();
  await expect(banner.locator('.hal-aviso')).toHaveCount(0, { timeout: 15000 });
  // el navegador anota en la consola la respuesta 500: es la falla simulada
  expect(errores.filter(e => !/Failed to load resource/.test(e))).toEqual([]);
});

test('campana_pasos: quien no es miembro no lee ni escribe; la firma de "hecho" no se puede poner a mano', async ({ page }) => {
  const errores = await abrirEnB(page);
  const cod = await crearCampana(page, `RLS S32 ${SUF}`, iso(0), iso(10));
  const sin = await escribirBase('campana_pasos', { rol: 'sinacceso', cuerpo: { campana_id: cod, paso: 'intruso' } });
  expect([401, 403]).toContain(sin.status);
  // un miembro crea el paso ya hecho a nombre de otro: la base lo firma con quien lo creó
  const r = await escribirBase('campana_pasos', { cuerpo: { campana_id: cod, paso: `Hecho ${SUF}`, hecho_at: '2000-01-01T00:00:00Z' } });
  expect(r.status).toBe(201);
  const [{ created_by }] = await leerBase(`campanas?select=created_by&id=eq.${q(cod)}`);
  expect(r.filas[0].hecho_por).toBe(created_by);
  expect(r.filas[0].hecho_at.slice(0, 4)).not.toBe('2000');
  // sin membresía tampoco lee lo que hay
  await expect(leerBase(`campana_pasos?select=id&campana_id=eq.${q(cod)}`, { rol: 'sinacceso' }))
    .resolves.toEqual([]);
  expect(errores).toEqual([]);
});

test('en A nada cambia: sin banner de alertas, sin pestañas ni calendario', async ({ page }) => {
  const errores = await abrirRadar(page);
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('#hAlertas')).toBeHidden();
  expect(await page.locator('#hAlertas').innerHTML()).toBe('');
  await page.click('#navCamps');
  await page.waitForSelector('#vCamps:not(.oculto)');
  await expect(page.locator('#cpsPestanas')).toBeHidden();
  await expect(page.locator('#cpsCalendario')).toBeHidden();
  expect(await page.locator('#cpsPestanas').innerHTML()).toBe('');
  await expect(page.locator('#vCamps')).not.toHaveAttribute('data-modo', /./);
  await expect(page.locator('#cpsLista')).toBeVisible();
  expect(errores).toEqual([]);
});
