// «Agregar creador» y «Editar plantilla» en B (paquete alta-y-editor-de-creador, 2026-11-18): los seguidores y la tarifa
// eran <input type="number"> leídos con +valor, y "150.000" quedaba en 150 (y "12.000" seguidores en 12) sin aviso.
// Ahora dicen su tipo (data-num) y se leen con él: en B son de texto, "150.000" es ciento cincuenta mil, "3,000,000"
// son tres millones y "150,000" pregunta en vez de adivinar. La confirmación de «Borrar todo lo editado» y el error
// accesible del alta tienen su E2E en deshacer-siempre-a-la-vista y teclado-accesibilidad.
// Creadores inventados (sufijo por corrida); de la base solo se leen ids, seguidores, la tarifa y lo editado.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const SUF = Date.now().toString(36);
const q = v => encodeURIComponent(v);
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const guardado = page => enRadar(page, () => guardadosPendientes());
const abrirAlta = async page => {
  await page.click('#navBusca');
  await page.click('#bAlta');
  await expect(page.locator('#cmpw')).toHaveClass(/\bon\b/);
};

test('alta en B: "12.000" seguidores y "150.000" de tarifa se guardan y se ven como doce mil y ciento cincuenta mil',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await abrirAlta(page);
  // en B los dos son de texto, con el teclado numérico del celular
  await expect(page.locator('#ma_seg')).toHaveAttribute('type', 'text');
  await expect(page.locator('#ma_tarifa')).toHaveAttribute('inputmode', 'numeric');
  const u = 'altab_miles_' + SUF;
  await page.fill('#ma_u', u);
  await page.fill('#ma_seg', '12.000');
  await page.fill('#ma_tarifa', '150.000');
  await page.click('#maGuardar');
  await page.waitForSelector('#cmpw:not(.on)');
  await page.waitForSelector('#ficha.on');
  // la ficha que se abre después del alta: doce mil seguidores, no doce
  await expect(page.locator('#ficha .st', { hasText: 'seguidores' }).first().locator('b')).toHaveText('12.000');
  const id = 'man:' + u;
  expect(await enRadar(page, x => { const p = P.find(y => y.id === x); return [p.seg, p.tramo, p.contacto.tarifa]; }, id))
    .toEqual([12000, 'Micro', 150000]);
  await guardado(page);
  const [c] = await leerBase(`cuentas?select=seg&persona_id=eq.${q(id)}`);
  expect(c.seg).toBe(12000);
  expect(errores).toEqual([]);
});

test('alta en B: "150,000" de tarifa no se guarda; el aviso pregunta y el campo queda marcado y con el foco',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await abrirAlta(page);
  const u = 'altab_coma_' + SUF;
  await page.fill('#ma_u', u);
  await page.fill('#ma_seg', '12000');
  await page.fill('#ma_tarifa', '150,000');
  await page.click('#maGuardar');
  await expect(page.locator('#maAviso')).toContainText('¿Son miles? Escríbelos con punto: 150.000.');
  await expect(page.locator('#ma_tarifa')).toBeFocused();
  await expect(page.locator('#ma_tarifa')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#cmpw')).toHaveClass(/\bon\b/);
  expect(await enRadar(page, x => P.some(p => p.id === x), 'man:' + u)).toBe(false);
  // corregido, entra; la marca se va
  await page.fill('#ma_tarifa', '150.000');
  await expect(page.locator('#ma_tarifa')).not.toHaveAttribute('aria-invalid', /./);
  await page.click('#maGuardar');
  await page.waitForSelector('#cmpw:not(.on)');
  expect(await enRadar(page, x => P.find(p => p.id === x)?.contacto.tarifa, 'man:' + u)).toBe(150000);
  await guardado(page);
  expect(errores).toEqual([]);
});

test('editor en B: "1.500.000" de tarifa se guarda ya leído; "150,000" no se guarda y el foco va a la tarifa',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await abrirAlta(page);
  const u = 'altab_editor_' + SUF, id = 'man:' + u;
  await page.fill('#ma_u', u);
  await page.fill('#ma_seg', '12000');
  await page.click('#maGuardar');
  await page.waitForSelector('#cmpw:not(.on)');
  await page.waitForSelector('#ficha.on');   // la ficha que se abre después del alta
  await guardado(page);

  await enRadar(page, x => abrirEditor(x), id);
  await expect(page.locator('#ed_tarifa')).toHaveAttribute('type', 'text');
  await page.fill('#ed_tarifa', '150,000');
  await page.click('#edGuardar');
  await expect(page.locator('#edAviso')).toContainText('¿Son miles? Escríbelos con punto: 150.000.');
  await expect(page.locator('#ed_tarifa')).toBeFocused();
  await expect(page.locator('#ed_tarifa')).toHaveAttribute('aria-invalid', 'true');
  expect(await enRadar(page, x => x in EDITS, id)).toBe(false);

  await page.fill('#ed_tarifa', '1.500.000');
  await page.click('#edGuardar');
  await page.waitForSelector('#cmpw:not(.on)');
  await guardado(page);
  expect(await enRadar(page, x => [EDITS[x]?.tarifa, P.find(p => p.id === x).contacto.tarifa], id))
    .toEqual(['1500000', 1500000]);
  const filas = await leerBase(`ediciones?select=valor&persona_id=eq.${q(id)}&campo=eq.tarifa&order=id`);
  expect(filas.map(f => f.valor)).toEqual(['1500000']);
  expect(errores).toEqual([]);
});
