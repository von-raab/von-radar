// S38 · Poner en marcha → la campaña tipo Lefty (solo en B): al apretar Crear campaña, "Armando tu campaña…"
// mientras se guarda y después la vista de la campaña (cabecera, cifras, tabla de creadores con su estado y las
// tareas a mano con fecha, que van a campana_pasos). Cambiar el estado de un creador actualiza las cifras y se
// guarda en campana_creadores.extra.estado. La misma vista se abre desde la lista de Campañas. En A sigue el
// tablero de pasos de siempre. Todo lo que se escribe es sintético y lleva un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;

const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno', 'b'));
  return abrirRadar(page, opciones);
};
const aCrearCampana = async page => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
};
// la cifra de la franja por su etiqueta ("Publicaron", "Piezas"…)
const cifra = (page, etiqueta) => page.locator('#cvCifras .cv-cifra', { has: page.locator('span', { hasText: new RegExp(`^${etiqueta}$`) }) }).locator('b');

test('en B, crear una campaña muestra "Armando tu campaña…", abre su vista con los creadores y deja 2 tareas con fecha; "publicó" mueve las cifras y se guarda',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);
  await page.click('#cFmt [data-chip="Reel"]');
  await page.fill('#cHasta', '2026-12-20');
  const botones = page.locator('#sug [data-add]:not([aria-disabled="true"])');
  for (let i = 0; i < 3; i++) await botones.first().click();
  await expect(page.locator('#selC')).toHaveText('3 creadores');
  const nom = `Lefty ${SUF}`;
  await page.fill('#cNom', nom);
  await page.fill('#cCli', 'Cliente S38');
  await page.click('#bCrear');

  // la animación, mientras se guarda; después la vista de la campaña (y la animación se va)
  await expect(page.locator('#armando')).toBeVisible();
  await expect(page.locator('#armando')).toContainText('Armando tu campaña');
  await expect(page.locator('#armando')).toContainText(nom);
  // mientras está abierta, el foco queda en la tarjeta: Tab no se escapa a la página de atrás
  await expect(page.locator('#armando .arm-caja')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#armando .arm-caja')).toBeFocused();
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await expect(page.locator('#cvTit')).toBeFocused();   // al cerrar, el foco sigue en la campaña abierta
  await expect(page.locator('#armando')).toBeHidden();
  await expect(page.locator('#vCamp')).toBeHidden();
  const cod = (await page.textContent('#cvCod')).trim();

  // la cabecera y la tabla con sus tres creadores, todos invitados
  await expect(page.locator('#cvTit')).toHaveText(nom);
  await expect(page.locator('#vCampana .cv-sub')).toContainText('Cliente S38');
  await expect(page.locator('#vCampana .cv-brief')).toContainText('Reel');
  const filas = page.locator('#vCampana .cvt tbody tr');
  await expect(filas).toHaveCount(3);
  for (const v of await page.locator('#vCampana select[data-estado]').evaluateAll(s => s.map(x => x.value))) expect(v).toBe('invitado');
  await expect(cifra(page, 'Invitados')).toHaveText('3');
  await expect(cifra(page, 'Publicaron')).toHaveText('0');
  await expect(cifra(page, 'Aceptaron')).toHaveText('0');

  // las tareas a mano: dos, con fecha, en la base (S32 las alerta)
  await expect(page.locator('#vCampana .cv-tareas li')).toHaveCount(2);
  await expect(page.locator('#vCampana .cv-tareas')).toContainText('seguimiento en Lefty');
  await expect(page.locator('#vCampana .cv-tareas')).toContainText('Despachar');
  const pasos = await leerBase(`campana_pasos?select=paso,vence,hecho_at&campana_id=eq.${q(cod)}`);
  expect(pasos).toHaveLength(2);
  expect(pasos.every(p => /^\d{4}-\d{2}-\d{2}$/.test(p.vence) && p.hecho_at === null)).toBe(true);

  // "publicó" en el primero: las cifras cambian al tiro y la base guarda el estado en extra
  const primero = filas.first();
  const pid = await primero.getAttribute('data-pid');
  await primero.locator('select[data-estado]').selectOption('publico');
  await expect(cifra(page, 'Publicaron')).toHaveText('1');
  await expect(cifra(page, 'Aceptaron')).toHaveText('1');
  await expect(primero.locator('select[data-estado]')).toHaveClass(/\bpublico\b/);
  // marcarlo "publicó" no suma lo comprometido como publicado: sin el export, las publicadas no están medidas
  await expect(cifra(page, 'Piezas')).toHaveText('— de 3');
  await enRadar(page, () => guardadosPendientes());
  const ruta = `campana_creadores?select=persona_id,extra&campana_id=eq.${q(cod)}`;
  const enBase = await leerBase(ruta);
  expect(enBase).toHaveLength(3);
  const publico = enBase.filter(f => f.extra.estado === 'publico');
  expect(publico).toHaveLength(1);
  expect(publico[0].extra).toMatchObject({ redes_seguir: expect.any(Array), piezas_por_formato: { Reel: 1 } });   // lo de S37 sigue

  // al recargar, desde la lista de Campañas se abre la misma vista con el estado guardado
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await page.click('#navCamps');
  await page.click(`#cpsLista [data-camp="${cod}"]`);
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await expect(page.locator(`#vCampana tr[data-pid="${pid}"] select[data-estado]`)).toHaveValue('publico');
  await expect(cifra(page, 'Publicaron')).toHaveText('1');
  await expect(page.locator('#vCampana .cv-tareas li')).toHaveCount(2);

  // marcar una tarea la deja hecha (y en la base, firmada por la base)
  await page.locator('#vCampana [data-paso-cv]').first().check();
  await expect(page.locator('#vCampana .cv-tareas li.hecha')).toHaveCount(1);
  await enRadar(page, () => guardadosPendientes());
  await expect.poll(async () => (await leerBase(`campana_pasos?select=id&hecho_at=not.is.null&campana_id=eq.${q(cod)}`)).length).toBe(1);

  // cambiar a A estando en la vista de campaña vuelve a la lista de siempre (A no tiene esta vista)
  await page.click('[data-diseno-btn="a"]');
  await page.waitForSelector('#vCamps:not(.oculto)');
  await expect(page.locator('#vCampana')).toBeHidden();
  expect(errores).toEqual([]);
});

test('en B, mientras se guarda el estado de un creador su casilla queda deshabilitada; si la base no lo acepta, vuelve a como estaba',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);
  await page.fill('#cHasta', '2026-12-20');
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', `Estado ${SUF}`);
  await page.fill('#cCli', 'Cliente S38');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());

  // el guardado del estado tarda y falla. Desde el arreglo de seguridad y datos (PR #50) va por la función
  // guardar_estado_creador de la base (POST a /rest/v1/rpc/…) y ya no es un PATCH a campana_creadores
  let soltar = () => {};
  const espera = new Promise(r => { soltar = r; });
  await page.route('**/rest/v1/rpc/guardar_estado_creador*', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    await espera;
    return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'falla simulada' }) });
  });
  const sel = page.locator('#vCampana select[data-estado]').first();
  await sel.selectOption('acepto');
  await expect(sel).toBeDisabled();
  await expect(cifra(page, 'Aceptaron')).toHaveText('1');
  soltar();
  await expect(sel).toBeEnabled();
  await expect(sel).toHaveValue('invitado');
  await expect(sel).toHaveClass(/\binvitado\b/);
  await expect(cifra(page, 'Aceptaron')).toHaveText('0');
  // el navegador anota en la consola la respuesta 500: es la falla simulada
  expect(errores.filter(e => !/Failed to load resource/.test(e))).toEqual([]);
});

test('en B, con la pestaña abierta desde antes de la medianoche, la campaña y sus tareas nacen con la fecha de hoy',
  async ({ page }) => {
  // fechas locales del navegador (el mismo huso que este proceso)
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + n);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const anoche = new Date(); anoche.setDate(anoche.getDate() - 1); anoche.setHours(23, 59, 0, 0);
  await page.clock.install({ time: anoche });
  const errores = await abrirEnB(page);
  await page.clock.fastForward('02:00');    // pasó la medianoche con la pestaña abierta
  await aCrearCampana(page);
  await expect(page.locator('#cDesde')).toHaveValue(iso(0));
  await page.fill('#cHasta', iso(20));
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', `Medianoche ${SUF}`);
  await page.fill('#cCli', 'Cliente S38');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  const cod = (await page.textContent('#cvCod')).trim();
  await expect(page.locator('#vCampana .cv-tareas li')).toHaveCount(2);
  await expect(page.locator('#vCampana .cv-tareas li.vencida')).toHaveCount(0);
  await enRadar(page, () => guardadosPendientes());
  const pasos = await leerBase(`campana_pasos?select=vence&campana_id=eq.${q(cod)}&order=vence`);
  expect(pasos.map(p => p.vence)).toEqual([iso(0), iso(3)]);
  const [camp] = await leerBase(`campanas?select=desde,carga&id=eq.${q(cod)}`);
  expect(camp).toMatchObject({ desde: iso(0), carga: iso(0) });
  expect(errores).toEqual([]);
});

test('en B, una campaña cargada se abre desde la lista en su vista, con sus creadores y resultados', async ({ page }) => {
  const errores = await abrirEnB(page);
  const [camp] = await leerBase(`campanas?select=id,nombre&tipo=eq.campana&origen=eq.import&order=id&limit=1`);
  await page.click('#navCamps');
  await page.click(`#cpsLista [data-camp="${camp.id}"]`);
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await expect(page.locator('#cvTit')).toHaveText(camp.nombre);
  await expect(page.locator('#cvCifras .cv-cifra')).toHaveCount(6);
  const n = await page.locator('#vCampana .cvt tbody tr').count();
  expect(n).toBeGreaterThan(0);
  await expect(cifra(page, 'Invitados')).toHaveText(String(n));
  // "← Campañas" vuelve a la lista
  await page.click('#vCampana .cv-volver');
  await page.waitForSelector('#vCamps:not(.oculto)');
  expect(errores).toEqual([]);
});

test('en A nada cambia: Crear campaña pinta el tablero de pasos, sin animación ni vista de campaña', async ({ page }) => {
  const errores = await abrirRadar(page);
  await aCrearCampana(page);
  await page.click('#sug [data-add]');
  await page.fill('#cNom', `Tablero A ${SUF}`);
  await page.fill('#cCli', 'Cliente S38');
  await page.click('#bCrear');
  await page.waitForSelector('#flujo .fcab');
  await expect(page.locator('#flujo .fpaso')).toHaveCount(6);
  await expect(page.locator('#fCopyB')).toBeVisible();
  await expect(page.locator('#armando')).toBeHidden();
  await expect(page.locator('#vCampana')).toBeHidden();
  await expect(page.locator('#vCamp')).toBeVisible();
  const cod = (await page.textContent('#flujo .cod')).trim();
  await enRadar(page, () => guardadosPendientes());
  // en A no se crean tareas a mano ni invitados en campana_creadores (como antes de S38)
  expect(await leerBase(`campana_pasos?select=id&campana_id=eq.${q(cod)}`)).toEqual([]);
  // y desde la lista no se abre la vista de campaña
  await page.click('#navCamps');
  await page.click(`#cpsLista [data-camp="${cod}"]`);
  await expect(page.locator('#vCampana')).toBeHidden();
  expect(errores).toEqual([]);
});
