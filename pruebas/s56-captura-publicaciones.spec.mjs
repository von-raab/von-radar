// S56 · Captura de publicaciones (solo en B): en la vista de la campaña, "Publicaciones": pegar links → se reconoce
// la red (y el usuario, si el link lo trae) → a qué creador va cada uno → Guardar crea filas en `piezas` con la
// campaña; la primera pieza de un creador lo deja en "Publicó". Las cifras se editan en línea (ER y EMV se
// recalculan) o se importan de un CSV, y las cifras de la campaña las suman. En A no aparece nada nuevo.
// Todos los links son sintéticos y llevan un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, cambiarDiseno } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const DIGITOS = String(Date.now()) + String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const q = encodeURIComponent;

const abrirEnB = async page => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page);
};
const cifra = (page, etiqueta) => page.locator('#cvCifras .cv-cifra', { has: page.locator('span', { hasText: new RegExp(`^${etiqueta}$`) }) }).locator('b');

/** Crea en B una campaña con `n` creadores y devuelve su código y los ids de sus creadores. */
const crearCampana = async (page, n, nombre) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cHasta', '2026-12-20');
  const botones = page.locator('#sug [data-add]:not([aria-disabled="true"])');
  for (let i = 0; i < n; i++) await botones.first().click();
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', 'Cliente S56');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const pids = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  return { cod, pids };
};

test('en B, pegar 2 links, asignar creador y guardar: quedan en la tabla y en la base, los creadores pasan a "Publicó" y editar una cifra recalcula el EMV; en A no aparece nada',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  const { cod, pids } = await crearCampana(page, 2, `Publicaciones ${SUF}`);
  expect(pids).toHaveLength(2);
  await expect(page.locator('#cvPubs h2')).toHaveText('Publicaciones');
  await expect(page.locator('#cvPzTabla')).toContainText('Todavía no hay publicaciones');

  // el segundo creador: si tiene TikTok, el link largo trae su usuario y queda elegido solo
  const tk = await enRadar(page, pid => P.find(p => p.id === pid)?.cuentas.find(k => k.red === 'TIK_TOK')?.u || null, pids[1]);
  const ig = `https://www.instagram.com/p/S56${SUF}/?igsh=prueba&utm_source=ig_web_copy_link`;
  const tt = tk ? `https://www.tiktok.com/@${tk}/video/${DIGITOS}?is_from_webapp=1` : `https://vm.tiktok.com/ZS${SUF}/`;
  await page.fill('#cvLinks', `${ig}\n${tt}\n${ig}`);
  const prev = page.locator('#cvPrev .cv-pz-prev li');
  await expect(prev).toHaveCount(2);
  await expect(prev.nth(0)).toContainText('Instagram');
  await expect(prev.nth(1)).toContainText('TikTok');
  await expect(page.locator('#cvPrev')).toContainText('1 link repetido');
  if (tk) await expect(page.locator('#cvPrev select[data-prev-i="1"]')).toHaveValue(pids[1]);
  else await page.selectOption('#cvPrev select[data-prev-i="1"]', pids[1]);
  await page.selectOption('#cvPrev select[data-prev-i="0"]', pids[0]);
  await expect(page.locator('#cvPzGuardar')).toHaveText('Guardar 2 publicaciones');
  await expect(page.locator('#cvPzGuardar')).toBeEnabled();
  await page.click('#cvPzGuardar');

  // la tabla, las cifras y el estado de los dos creadores
  const filas = page.locator('#cvPiezas tbody tr');
  await expect(filas).toHaveCount(2);
  await expect(page.locator('#cvPubN')).toHaveText('2 registradas');
  await expect(page.locator('#cvLinks')).toHaveValue('');
  await expect(page.locator('#avisos .aviso-b', { hasText: '2 publicaciones guardadas' })).toBeVisible();
  await expect(cifra(page, 'Piezas')).toHaveText(/^2/);
  for (const pid of pids) await expect(page.locator(`#vCampana select[data-estado="${pid}"]`)).toHaveValue('publico');
  await expect(cifra(page, 'Publicaron')).toHaveText('2');
  await enRadar(page, () => guardadosPendientes());

  const enBase = await leerBase(`piezas?select=id,persona_id,link,red,tipo,extra&campana_id=eq.${q(cod)}&order=id`);
  expect(enBase).toHaveLength(2);
  expect(enBase[0]).toMatchObject({ persona_id: pids[0], red: 'INSTA', tipo: 'post',
    link: `https://www.instagram.com/p/S56${SUF}/`, extra: { origen: 'radar' } });
  expect(enBase[1]).toMatchObject({ persona_id: pids[1], red: 'TIK_TOK' });
  expect(enBase[1].link).not.toContain('is_from_webapp');
  const estados = await leerBase(`campana_creadores?select=persona_id,extra&campana_id=eq.${q(cod)}`);
  expect(estados.map(f => f.extra.estado)).toEqual(['publico', 'publico']);

  // editar una cifra en línea: se guarda, recalcula el EMV y suma al alcance de la campaña
  await expect(page.locator('#cvPiezas tfoot')).toContainText('—');
  const imp = filas.first().locator('input[data-campo="impresiones"]');
  await imp.fill('1.500');
  await imp.press('Enter');
  await expect(imp).toHaveValue('1.500');
  await expect(filas.first().locator('[data-emv]')).not.toHaveText('—');
  await expect(cifra(page, 'Alcance')).not.toHaveText('—');
  await expect(page.locator('#avisos .aviso-b', { hasText: 'Cifra guardada' })).toBeVisible();
  await enRadar(page, () => guardadosPendientes());
  const [editada] = await leerBase(`piezas?select=impresiones,emv&id=eq.${enBase[0].id}`);
  expect(Number(editada.impresiones)).toBe(1500);
  expect(editada.emv).not.toBeNull();

  // una cifra que no es número no se guarda
  const likes = filas.first().locator('input[data-campo="likes"]');
  await likes.fill('muchos');
  await likes.press('Enter');
  await expect(likes).toHaveValue('');
  await expect(likes).toHaveAttribute('aria-invalid', 'true');

  // en A no hay vista de campaña ni Publicaciones: vuelve a la lista de siempre
  await cambiarDiseno(page, 'a');
  await page.waitForSelector('#vCamps:not(.oculto)');
  await expect(page.locator('#vCampana')).toBeHidden();
  await expect(page.locator('#cvLinks')).toHaveCount(0);
  await page.click(`#cpsLista [data-camp="${cod}"]`);
  await expect(page.locator('#cvLinks')).toHaveCount(0);
  await expect(page.locator('#cvPiezas')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('en B, importar un CSV actualiza las cifras de las piezas registradas y dice qué links no están', async ({ page }) => {
  const errores = await abrirEnB(page);
  const { cod, pids } = await crearCampana(page, 1, `CSV ${SUF}`);
  const link = `https://www.youtube.com/shorts/S56${SUF}`;
  await page.fill('#cvLinks', link + '?si=prueba');
  await expect(page.locator('#cvPrev .cv-pz-prev li')).toHaveCount(1);
  await expect(page.locator('#cvPrev select[data-prev-i="0"]')).toHaveValue(pids[0]);   // el único creador, preseleccionado
  await page.click('#cvPzGuardar');
  await expect(page.locator('#cvPiezas tbody tr')).toHaveCount(1);
  await enRadar(page, () => guardadosPendientes());

  const csv = `link;impresiones;alcance;likes;comentarios;compartidos\n${link}?si=x;2.000;1.500;90;8;2\nhttps://youtu.be/otroS56${SUF};10;;;;\n`;
  await page.setInputFiles('#cvCsv', { name: 'cifras.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#cvCsvRes')).toContainText('1 publicación actualizada');
  await expect(page.locator('#cvCsvRes')).toContainText('1 link no está registrado');
  const fila = page.locator('#cvPiezas tbody tr').first();
  await expect(fila.locator('input[data-campo="impresiones"]')).toHaveValue('2.000');
  await expect(fila.locator('input[data-campo="likes"]')).toHaveValue('90');
  await expect(fila.locator('[data-er]')).not.toHaveText('—');
  await enRadar(page, () => guardadosPendientes());
  const [p] = await leerBase(`piezas?select=impresiones,alcance,likes,comentarios,compartidos,er&campana_id=eq.${q(cod)}`);
  expect(p).toMatchObject({ impresiones: 2000, alcance: 1500, likes: 90, comentarios: 8, compartidos: 2 });
  expect(p.er).toBeGreaterThan(0);
  expect(errores).toEqual([]);
});

test('en B, una campaña con piezas registradas muestra las mismas cifras en su vista, en la lista de Campañas y en el panel de Clientes, sin recargar',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  const cliente = `Cliente S56 ${SUF}`;
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cHasta', '2026-12-20');
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', `Mismas cifras ${SUF}`);
  await page.fill('#cCli', cliente);
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();

  // una pieza registrada con impresiones: sube piezas, alcance y EMV
  await page.fill('#cvLinks', `https://www.instagram.com/reel/S56m${SUF}/`);
  await expect(page.locator('#cvPrev .cv-pz-prev li')).toHaveCount(1);
  await page.click('#cvPzGuardar');
  await expect(page.locator('#cvPiezas tbody tr')).toHaveCount(1);
  const imp = page.locator('#cvPiezas tbody tr').first().locator('input[data-campo="impresiones"]');
  await imp.fill('25.000');
  await imp.press('Enter');
  await enRadar(page, () => guardadosPendientes());

  // lo que dice la fuente común (cifrasDeCampana), ya escrito como se muestra
  const k = await enRadar(page, id => {
    const x = cifrasDeCampana(P, todasCampanas().find(c => c.id === id));
    return { piezas: x.piezas, piezasTxt: nf(x.piezas), alcance: x.alcance, alcanceTxt: kf(x.alcance), emv: x.emv, emvTxt: clpk(x.emv) };
  }, cod);
  expect(k.piezas).toBe(1);
  expect(k.alcance).toBe(25000);
  expect(k.emv).toBeGreaterThan(0);

  // la vista de la campaña
  await expect(cifra(page, 'Piezas')).toHaveText(new RegExp(`^${k.piezasTxt}`));
  await expect(cifra(page, 'Alcance')).toHaveText(k.alcanceTxt);
  await expect(cifra(page, 'EMV')).toHaveText(k.emvTxt);

  // la lista de Campañas
  await page.click('#navCamps');
  const tarjeta = page.locator(`#cpsLista [data-camp="${cod}"]`);
  await expect(tarjeta).toBeVisible();
  for (const [txt, lbl] of [[k.piezasTxt, 'piezas'], [k.alcanceTxt, 'alcance'], [k.emvTxt, 'EMV']])
    await expect(tarjeta.locator('div', { has: page.locator('span', { hasText: new RegExp(`^${lbl}$`) }) }).last().locator('b')).toHaveText(txt);

  // el panel de Clientes: la fila de la campaña en su cliente
  await page.click('#navClientes');
  await page.locator('#vClientes .cl-per [data-per="todo"]').click();
  const clave = await enRadar(page, n => claveCliente(n), cliente);
  await page.locator(`#clLista tbody tr[data-clave="${clave}"]`).click();
  const fila = page.locator(`#clCampanas tbody tr[data-id="${cod}"]`);
  await expect(fila).toBeVisible();
  const celdas = fila.locator('td');
  await expect(celdas.nth(4)).toHaveText(k.piezasTxt);
  await expect(celdas.nth(5)).toHaveText(k.alcanceTxt);
  await expect(celdas.nth(6)).toHaveText(k.emvTxt);
  expect(errores).toEqual([]);
});

// hv-2 (2026-11-18): un PATCH que falla al importar ya no queda en silencio, y la importación entera se deshace de una vez.
test('en B, si al importar fallan 2 guardados, se dice cuántos no se guardaron y "Deshacer" devuelve las cifras de antes',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  const { cod, pids } = await crearCampana(page, 1, `CSV cortado ${SUF}`);
  const links = [1, 2, 3, 4].map(i => `https://www.youtube.com/shorts/S56c${i}${SUF}`);
  await page.fill('#cvLinks', links.join('\n'));
  await expect(page.locator('#cvPrev .cv-pz-prev li')).toHaveCount(4);
  await expect(page.locator('#cvPrev select[data-prev-i="3"]')).toHaveValue(pids[0]);
  await page.click('#cvPzGuardar');
  await expect(page.locator('#cvPiezas tbody tr')).toHaveCount(4);
  await enRadar(page, () => guardadosPendientes());

  // la red se corta para los 2 primeros PATCH de piezas
  let cortados = 0;
  await page.route('**/rest/v1/piezas*', route => {
    if (route.request().method() === 'PATCH' && cortados < 2) { cortados++; return route.abort('internetdisconnected'); }
    return route.continue();
  });
  const csv = 'link;impresiones;likes\n' + links.map((l, i) => `${l};${(i + 1) * 1000};${i + 10}`).join('\n') + '\n';
  await page.setInputFiles('#cvCsv', { name: 'cifras.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#cvCsvRes')).toContainText('2 publicaciones actualizadas');
  await expect(page.locator('#cvCsvRes')).toContainText('2 no se guardaron (sin conexión o error): vuelve a importar el mismo archivo');
  const aviso = page.locator('#avisos .aviso-b', { hasText: 'Cifras importadas: 2' });
  await expect(aviso).toContainText('2 no se guardaron');
  // el indicador queda en el error, aunque la última respuesta haya sido buena
  await expect(page.locator('#guardado')).toHaveAttribute('data-estado', 'sin-conexion');
  await enRadar(page, () => guardadosPendientes());
  expect(cortados).toBe(2);
  const tras = await leerBase(`piezas?select=impresiones&campana_id=eq.${q(cod)}&order=id`);
  expect(tras.filter(p => p.impresiones != null)).toHaveLength(2);

  // un solo Deshacer devuelve las dos que sí se guardaron a como estaban
  await page.unroute('**/rest/v1/piezas*');
  await aviso.locator('.aviso-deshacer').click();
  await expect(page.locator('#avisos .aviso-b', { hasText: 'Deshecho: cifras importadas (2)' })).toBeVisible();
  await enRadar(page, () => guardadosPendientes());
  const despues = await leerBase(`piezas?select=impresiones,likes&campana_id=eq.${q(cod)}&order=id`);
  expect(despues).toEqual(links.map(() => ({ impresiones: null, likes: null })));
  for (const inp of await page.locator('#cvPiezas input[data-campo="impresiones"]').all()) await expect(inp).toHaveValue('');
  expect(errores.filter(e => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|Failed to load resource/.test(String(e)))).toEqual([]);
});

// hv-5 (2026-11-18): borrar la única pieza de un creador no deja un «Publicó» falso sin decirlo.
test('en B, borrar la única publicación de un creador avisa que sigue como «Publicó» y "Volver a Aceptó" lo corrige',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  const { cod, pids } = await crearCampana(page, 1, `Borrar pieza ${SUF}`);
  await page.fill('#cvLinks', `https://www.youtube.com/shorts/S56b${SUF}`);
  await expect(page.locator('#cvPrev select[data-prev-i="0"]')).toHaveValue(pids[0]);
  await page.click('#cvPzGuardar');
  await expect(page.locator('#cvPiezas tbody tr')).toHaveCount(1);
  await expect(page.locator(`#vCampana select[data-estado="${pids[0]}"]`)).toHaveValue('publico');
  await enRadar(page, () => guardadosPendientes());

  await page.locator('#cvPiezas .cv-pz-x').click();
  const aviso = page.locator('#avisos .aviso-b', { hasText: 'sigue como «Publicó»' });
  await expect(aviso).toBeVisible();
  // no cambia solo: el estado también se pone a mano
  await expect(page.locator(`#vCampana select[data-estado="${pids[0]}"]`)).toHaveValue('publico');
  await aviso.locator('.aviso-accion', { hasText: 'Volver a Aceptó' }).click();
  await expect(page.locator(`#vCampana select[data-estado="${pids[0]}"]`)).toHaveValue('acepto');
  await expect(cifra(page, 'Publicaron')).toHaveText('0');
  await enRadar(page, () => guardadosPendientes());
  const [fila] = await leerBase(`campana_creadores?select=extra&campana_id=eq.${q(cod)}`);
  expect(fila.extra.estado).toBe('acepto');
  expect(errores).toEqual([]);
});
