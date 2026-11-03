// S35, Ficha y editor v2 (solo en B): la personalidad al comienzo de la ficha con el "+" para una etiqueta
// propia, sin tarifa declarada, de dónde salió ni publicaciones, Contacto con los cinco datos, y el editor
// con la lista de redes (crea `cuentas`) y sin seguidores ni engagement. En A nada cambia. Fixture sintético:
// solo ids, conteos y usuarios públicos del seed; nunca datos de contacto.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36);
const q = v => encodeURIComponent(v);
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno', 'b'));
const guardado = page => enRadar(page, () => guardadosPendientes());
const abrirFicha = async (page, id) => {
  await enRadar(page, x => abrir(x), id);
  await page.waitForSelector('#ficha.on');
};
// la posición vertical de un elemento de la ficha, para saber qué va antes
const arriba = (page, sel) => page.locator(sel).first().evaluate(el => el.getBoundingClientRect().top);

test('35.1 · en B la personalidad va antes que las cifras, el "+" guarda una etiqueta propia y Contacto trae los cinco datos', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  // del seed: con contacto completo y dos cuentas (Instagram y TikTok), sin etiquetas puestas
  const [{ id }] = await leerBase('personas?select=id&usuario=eq.sintetica_20');
  await abrirFicha(page, id);

  // la personalidad primero, y después las cifras
  expect(await arriba(page, '#ficha .perswrap')).toBeLessThan(await arriba(page, '#ficha .stgrid'));
  const etiquetas = await page.$$eval('#ficha .st span', els => els.map(e => e.textContent.trim().toLowerCase()));
  expect(etiquetas.some(t => t.startsWith('tarifa declarada'))).toBe(false);
  expect(etiquetas.some(t => t.startsWith('de dónde salió'))).toBe(false);
  expect(etiquetas.some(t => t.startsWith('publicaciones'))).toBe(false);
  expect(etiquetas.some(t => t.startsWith('eng/100'))).toBe(true);
  // ninguna celda vacía: cada .st tiene su cifra (o la raya)
  expect(await page.$$eval('#ficha .st b', els => els.every(e => e.textContent.trim().length > 0))).toBe(true);
  expect(await page.locator('#ficha .stgrid').first().locator('.st').count()).toBe(6);
  expect(await page.locator('#ficha .stgrid.dos .st').count()).toBe(4);

  // "+" abre el campo; Enter guarda la etiqueta propia, que queda marcada
  await page.click('#ficha .perswrap .pmas');
  await expect(page.locator('#ficha .persnueva')).toBeVisible();
  await page.fill('#ficha .persinput', 'Gamer');
  await page.press('#ficha .persinput', 'Enter');
  await expect(page.locator('#ficha .pchip2.on[data-v="Gamer"]')).toHaveCount(1);
  await guardado(page);
  const [fila] = await leerBase(`personas?select=personalidad&id=eq.${q(id)}`);
  expect(fila.personalidad).toContain('Gamer');

  // al recargar sigue ahí, y Contacto muestra los cinco datos del fixture
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await abrirFicha(page, id);
  await expect(page.locator('#ficha .pchip2.on[data-v="Gamer"]')).toHaveCount(1);
  const filas = page.locator('#ficha .contb .cfil');
  await expect(filas).toHaveCount(5);
  expect(await filas.locator('.k').allTextContents()).toEqual(['Nombre', 'Celular', 'Mail', 'Instagram', 'TikTok']);
  expect((await filas.locator('.v').allTextContents()).every(v => v.trim() && v.trim() !== '—')).toBe(true);
  await expect(page.locator('#ficha [data-accion="copiar-contacto"]')).toBeVisible();

  // en A nada cambia: la ficha se vuelve a abrir con la tarifa, de dónde salió y publicaciones, y sin el "+".
  // Con la ficha abierta el velo (#ovl) tapa la barra: el clic en el selector va directo al botón (como en S30)
  await page.$eval('[data-diseno-btn="a"]', b => b.click());
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('#ficha.on')).toBeVisible();
  const enA = await page.$$eval('#ficha .st span', els => els.map(e => e.textContent.trim().toLowerCase()));
  expect(enA.some(t => t.startsWith('tarifa declarada'))).toBe(true);
  expect(enA.some(t => t.startsWith('de dónde salió'))).toBe(true);
  expect(enA.some(t => t.startsWith('publicaciones'))).toBe(true);
  await expect(page.locator('#ficha .pmas')).toHaveCount(0);
  await expect(page.locator('#ficha .contb')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('35.2 · en B el editor no tiene seguidores ni engagement, agregar TikTok la deja en la ficha y la edición vieja se conserva', async ({ page }) => {
  // del seed: importada, con una sola cuenta (Instagram) y contacto
  const [{ id }] = await leerBase('personas?select=id&usuario=eq.sintetica_14');
  // una edición vieja de seguidores (como las que dejó A): B ya no la muestra, pero tampoco la borra
  const r = await escribirBase('ediciones', { cuerpo: { persona_id: id, campo: 'seg', valor: '12345' } });
  expect(r.status).toBe(201);

  await enB(page);
  const errores = await abrirRadar(page);
  expect(await enRadar(page, x => PID.get(x).seg, id)).toBe(12345);
  const antes = await enRadar(page, x => PID.get(x).cuentas.length, id);
  const tiktokAntes = (await leerBase(`cuentas?select=id&persona_id=eq.${q(id)}&red=eq.TIK_TOK`)).length;

  await enRadar(page, x => abrirEditor(x), id);
  await page.waitForSelector('#cmpw.on');
  await expect(page.locator('#ed_seg')).toHaveCount(0);
  await expect(page.locator('#ed_erpct')).toHaveCount(0);
  await expect(page.locator('#ed_u')).toHaveCount(0);
  await expect(page.locator('#ed_nom')).toBeVisible();
  await expect(page.locator('#edRedLista .edred')).toHaveCount(antes);

  // "+ otra red": TikTok con un usuario inventado
  const u = 's35tiktok' + SUF;
  await page.click('#edRedMas');
  await expect(page.locator('#edRedLista .edred.nueva')).toHaveCount(1);
  await page.selectOption('#edRedLista .edred.nueva .edredsel', 'TIK_TOK');
  await page.fill('#edRedLista .edred.nueva .edredu', u);
  await page.fill('#ed_nom', 'Nombre Ficticio S35');
  await page.click('#edGuardar');
  await page.waitForSelector('#cmpw:not(.on)');
  await guardado(page);

  // la ficha se abre con la red nueva en "Sus cuentas" y en Contacto
  await page.waitForSelector('#ficha.on');
  await expect(page.locator('#ficha .htab').first().locator('tbody tr')).toHaveCount(antes + 1);
  await expect(page.locator('#ficha .contb .cfil').nth(4).locator('.v')).toContainText('@' + u);
  // y en la base: una cuenta más, sin seguidores (eso lo trae el importador)
  const enBase = await leerBase(`cuentas?select=usuario,seg&persona_id=eq.${q(id)}&red=eq.TIK_TOK`);
  expect(enBase.length).toBe(tiktokAntes + 1);
  expect(enBase.some(c => c.usuario === u && c.seg === 0)).toBe(true);
  // la edición vieja de seguidores sigue vigente y no se escribió una fila que la borre
  const [ultima] = await leerBase(`ediciones?select=valor&persona_id=eq.${q(id)}&campo=eq.seg&order=id.desc&limit=1`);
  expect(ultima.valor).toBe('12345');
  expect(await enRadar(page, x => [EDITS[x].seg, EDITS[x].nom], id)).toEqual(['12345', 'Nombre Ficticio S35']);

  // al recargar, la cuenta nueva y la edición vieja siguen
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  expect(await enRadar(page, x => [PID.get(x).cuentas.length, PID.get(x).seg], id)).toEqual([antes + 1, 12345]);

  // en A el editor es el de siempre: con seguidores y engagement, sin la lista de redes
  await page.click('[data-diseno-btn="a"]');
  await enRadar(page, x => abrirEditor(x), id);
  await expect(page.locator('#ed_seg')).toBeVisible();
  await expect(page.locator('#ed_erpct')).toBeVisible();
  await expect(page.locator('#edRedLista')).toHaveCount(0);
  await page.click('#edCancelar');
  expect(errores).toEqual([]);
});
