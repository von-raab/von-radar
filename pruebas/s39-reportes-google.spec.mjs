// S39 · Reportes a Google Slides y Google Sheets, solo en B: cada reporte trae dos botones que descargan un
// .pptx y un .xlsx con el contenido del reporte y el nombre del reporte (el de la campaña, en el de campaña).
// En A no están. Los archivos se abren acá mismo (el .xlsx con read-excel-file, el .pptx como el zip que es)
// para comprobar que son válidos y traen el contenido. Al final, lo mismo bajo la CSP de producción.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import readXlsxFile from 'read-excel-file/node';
import { preview } from 'vite';
import { abrirRadar, bloquearRedExterna, ponerSesion, cambiarDiseno } from './radar.mjs';

const CAMPANA = 'Campaña Sintética Uno';   // la del fixture sintético (importador/fixtures/sintetico.js)
// Su id. El selector del reporte de campaña no la trae primera: en la CI el seed carga antes su "Campaña
// Semilla Uno", así que el test la elige explícitamente en vez de suponer cuál viene por defecto.
const CAMPANA_ID = 'camp-sintetica-uno';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));

const irAReportes = async page => {
  await page.click('#navRep');
  await page.waitForSelector('#vRep:not(.oculto)');
};
const generar = async (page, rep) => {
  if (rep === 'cli') await page.selectOption('#repSel', CAMPANA_ID);
  await page.click(`#repCards [data-rep="${rep}"]`);
  await page.waitForSelector('#repSalida .doc h2');
};
const descargar = async (page, accion) => {
  const [descarga] = await Promise.all([
    page.waitForEvent('download'),
    page.click(`#repSalida [data-accion="${accion}"]`),
  ]);
  return descarga;
};
const botones = page => page.locator('#repSalida .doc [data-accion^="google-"]');

// Lee el .xlsx descargado: las filas de la única hoja (read-excel-file 9 devuelve todas las hojas).
const leerXlsx = async descarga => (await readXlsxFile(await descarga.path()))[0].data;
// Lee el .pptx descargado: el zip con sus láminas, ordenadas (slide1, slide2…).
const leerPptx = async descarga => {
  const zip = await JSZip.loadAsync(await fs.readFile(await descarga.path()));
  const laminas = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const xml = await Promise.all(laminas.map(f => zip.file(f).async('string')));
  return { zip, laminas, xml };
};

test('39.1 · en B, el reporte de campaña baja un .xlsx y un .pptx válidos con el nombre de la campaña', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Reportes es solo de admin en B
  await irAReportes(page);
  await expect(page.locator('#pieRep')).toContainText('Google Slides y Google Sheets');
  await generar(page, 'cli');
  await expect(page.locator('#repSalida .doc h2')).toHaveText(CAMPANA);
  await expect(botones(page)).toHaveText(['Google Slides', 'Google Sheets']);

  // Google Sheets: el .xlsx trae el título, las cifras y las tablas, con los números como números
  const xlsx = await descargar(page, 'google-sheets');
  expect(xlsx.suggestedFilename()).toBe(`${CAMPANA}.xlsx`);
  const filas = await leerXlsx(xlsx);
  expect(filas[0][0]).toBe(CAMPANA);
  const primera = filas.map(f => f[0]);
  expect(primera).toContain('En cifras');
  expect(primera).toContain('Qué pasó');
  expect(primera).toContain('Top 5 por EMV');
  expect(primera).toContain('Creador');
  const cifra = filas.find(f => f[0] === 'creadores invitados');
  expect(typeof cifra[1]).toBe('number');
  expect(cifra[1]).toBeGreaterThan(0);
  const emv = filas.find(f => f[0] === 'EMV');
  expect(typeof emv[1]).toBe('number');

  // Google Slides: el .pptx es un zip de Office con una portada que trae el nombre y una lámina por sección
  const pptx = await descargar(page, 'google-slides');
  expect(pptx.suggestedFilename()).toBe(`${CAMPANA}.pptx`);
  const { zip, laminas, xml } = await leerPptx(pptx);
  expect(zip.file('[Content_Types].xml')).toBeTruthy();
  expect(zip.file('ppt/presentation.xml')).toBeTruthy();
  expect(laminas.length).toBeGreaterThanOrEqual(5);
  expect(xml[0]).toContain(CAMPANA);
  expect(xml.join('')).toContain('Top 5 por EMV');
  expect(xml.join('')).toContain('En cifras');

  // los botones vuelven a su texto y quedan activos
  await expect(botones(page)).toHaveText(['Google Slides', 'Google Sheets']);
  await expect(botones(page).first()).toBeEnabled();
  expect(errores).toEqual([]);
});

test('39.2 · en B, los reportes de cartera y de costos se descargan con su título', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Reportes es solo de admin en B
  await irAReportes(page);

  await generar(page, 'car');
  await expect(page.locator('#repSalida .doc h2')).toHaveText('Estado de la cartera');
  const xlsx = await descargar(page, 'google-sheets');
  expect(xlsx.suggestedFilename()).toBe('Estado de la cartera.xlsx');
  const filas = await leerXlsx(xlsx);
  expect(filas.map(f => f[0])).toContain('Por categoría');
  expect(filas.map(f => f[0])).toContain('Por red');
  // la columna "Red" se escribe con el nombre de la red (en pantalla es un logo más el nombre)
  expect(filas.some(f => /^Instagram|^TikTok|^YouTube/.test(String(f[0])))).toBe(true);

  await generar(page, 'cos');
  await expect(page.locator('#repSalida .doc h2')).toHaveText('Costos y eficiencia');
  const pptx = await descargar(page, 'google-slides');
  expect(pptx.suggestedFilename()).toBe('Costos y eficiencia.pptx');
  const { laminas, xml } = await leerPptx(pptx);
  expect(laminas.length).toBeGreaterThanOrEqual(3);
  expect(xml[0]).toContain('Costos y eficiencia');
  expect(xml.join('')).toContain('Dónde rinde mejor cada seguidor');
  expect(errores).toEqual([]);
});

test('39.3 · en A no están; al pasar a B con el reporte generado aparecen, y al volver a A se van', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: al pasar a B sigue en Reportes
  await irAReportes(page);
  await generar(page, 'cli');
  await expect(page.locator('#repSalida [data-accion="imprimir"]')).toBeVisible();
  await expect(botones(page)).toHaveCount(0);
  await expect(page.locator('#pieRep')).not.toContainText('Google Slides');

  await cambiarDiseno(page, 'b');
  await expect(page.locator('html')).toHaveAttribute('data-diseno', 'b');
  await expect(botones(page)).toHaveText(['Google Slides', 'Google Sheets']);
  await expect(page.locator('#repSalida .doc h2')).toHaveText(CAMPANA);
  await expect(page.locator('#pieRep')).toContainText('Google Slides y Google Sheets');

  await cambiarDiseno(page, 'a');
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  await expect(botones(page)).toHaveCount(0);
  await expect(page.locator('#repSalida .doc h2')).toHaveText(CAMPANA);
  expect(errores).toEqual([]);
});

// Bajo la CSP de producción (S22): las dos librerías corren sin eval, sin workers de blob: y sin pedir nada a
// otro dominio, y la descarga por blob: pasa. Como pruebas/s22-csp.spec.mjs, sirve el build de producción
// (dist/) con vite preview, que le pone las cabeceras de producción con la CSP en modo enforce.
test.describe('39.4 · bajo la CSP de producción', () => {
  const RAIZ = path.resolve(import.meta.dirname, '..');
  let servidor;
  let base;
  test.beforeAll(async () => {
    servidor = await preview({ root: RAIZ, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    base = servidor.resolvedUrls.local[0].replace(/\/$/, '');
  });
  test.afterAll(() => servidor?.close());

  test('los dos botones descargan sin violaciones de la CSP', async ({ page }) => {
    const errores = [];
    await bloquearRedExterna(page, errores);
    page.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
    page.on('pageerror', e => errores.push(String(e)));
    await page.addInitScript(() => {
      window.__violaciones = [];
      document.addEventListener('securitypolicyviolation',
        e => window.__violaciones.push(`${e.effectiveDirective} ${e.blockedURI}`), true);
    });
    await ponerSesion(page, 'admin');   // S79
    await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
    await enB(page);
    await page.goto(base + '/');
    await page.waitForSelector('#hKpis .hk');
    await irAReportes(page);
    await generar(page, 'cli');
    const xlsx = await descargar(page, 'google-sheets');
    expect(xlsx.suggestedFilename()).toBe(`${CAMPANA}.xlsx`);
    const pptx = await descargar(page, 'google-slides');
    expect(pptx.suggestedFilename()).toBe(`${CAMPANA}.pptx`);
    expect((await leerPptx(pptx)).xml[0]).toContain(CAMPANA);
    expect(await page.evaluate(() => window.__violaciones)).toEqual([]);
    expect(errores).toEqual([]);
  });
});
