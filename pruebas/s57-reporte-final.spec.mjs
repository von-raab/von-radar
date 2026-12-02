// S57 · Reporte final de campaña (docs/slices/S57-reporte-final.md, PRD v3 §2 fila 3 y §3).
//
//   * En B, la vista de una campaña con piezas tiene "Reporte final": abre un documento con las cifras de la campaña
//     (las mismas de la vista: cifrasDeCampana), los mejores contenidos (por EMV) con su link, la tabla por creador,
//     Excel y la versión imprimible (solo el documento).
//   * "Compartir reporte" crea un enlace /p/reporte/<token>; sin sesión, a 390 y a 1440 px, la página pública muestra
//     las mismas cifras, sin desbordarse y hablando solo con las RPC públicas.
//   * En A no aparece nada nuevo.
// Datos sintéticos: una campaña con nombre único por corrida y piezas con links inventados; se borran al final.
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import JSZip from 'jszip';
import { abrirRadar, enRadar, bloquearRedExterna } from './radar.mjs';
import { escribirBase, supabaseLocal } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
const es = n => Math.round(n).toLocaleString('es-CL');

const abrirEnB = async page => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page);
};
const cifraVista = (page, etiqueta) => page.locator('#cvCifras .cv-cifra', { has: page.locator('span', { hasText: new RegExp(`^${etiqueta}$`) }) }).locator('b');

/** Crea en B una campaña con 2 creadores (como S56) y devuelve su código y los ids de sus creadores. */
const crearCampana = async (page, nombre) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cHasta', '2026-12-20');
  const botones = page.locator('#sug [data-add]:not([aria-disabled="true"])');
  for (let i = 0; i < 2; i++) await botones.first().click();
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', 'Cliente S57');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const pids = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  return { cod, pids };
};

// Las piezas, registradas en el Radar (origen radar), con cifras: la de más EMV es la segunda.
const piezas = (cod, pids) => [
  { persona_id: pids[0], link: `https://www.instagram.com/reel/S57a${SUF}/`, red: 'INSTA', tipo: 'reel',
    impresiones: 12000, alcance: 9000, er: 0.031, emv: 180000 },
  { persona_id: pids[1], link: `https://www.instagram.com/p/S57b${SUF}/`, red: 'INSTA', tipo: 'post',
    impresiones: 30000, alcance: 21000, er: 0.054, emv: 420000 },
  { persona_id: pids[0], link: `https://www.instagram.com/p/S57c${SUF}/`, red: 'INSTA', tipo: 'post',
    impresiones: 2500, alcance: null, er: 0.012, emv: 40000 },
].map(p => ({ ...p, campana_id: cod, fecha: '2026-11-01', extra: { origen: 'radar' } }));

// Abre una ruta pública sin sesión y devuelve los errores de consola y las peticiones hechas.
const abrirPublica = async (page, ruta) => {
  const errores = [];
  const pedidos = [];
  await bloquearRedExterna(page, errores);
  page.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('pageerror', e => errores.push(String(e)));
  page.on('request', r => pedidos.push(r));
  await page.goto(ruta);
  await expect(page.locator('#pub')).toHaveAttribute('data-estado', 'valido');
  await expect(page.locator('#pubContenido .rf')).toBeVisible();
  return { errores, pedidos };
};

// Lo que dice el reporte (en el Radar o en la página pública): cifras, mejores contenidos y filas por creador.
const leerReporte = scope => scope.locator('.rf').evaluate(rf => ({
  kpis: [...rf.querySelectorAll('.rf-kpi')].map(k => [k.dataset.kpi, k.querySelector('.rf-kpi-val').textContent.trim(),
    k.querySelector('.rf-kpi-nota').textContent.trim()]),
  mejores: [...rf.querySelectorAll('.rf-pieza')].map(p => [p.dataset.link, p.querySelector('.rf-pieza-quien b').textContent.trim(),
    p.querySelector('.rf-pieza-cifras').textContent.replace(/\s+/g, ' ').trim()]),
  creadores: [...rf.querySelectorAll('#rfCreadores tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim())),
  total: [...rf.querySelectorAll('#rfCreadores tfoot td.r')].map(td => td.textContent.trim()),
}));

test('57.1 · en B, el reporte final tiene las cifras de la vista, los mejores contenidos y se exporta; compartido, la página pública dice lo mismo a 390 y 1440 px',
  async ({ page, browser }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errores = await abrirEnB(page);
  const nombre = `Campaña S57 ${SUF}`;
  const { cod, pids } = await crearCampana(page, nombre);
  expect(pids).toHaveLength(2);
  try {
    const { status } = await escribirBase('piezas', { cuerpo: piezas(cod, pids) });
    expect(status).toBe(201);
    // la vista lee las piezas al abrirse
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await expect(page.locator('#cvPiezas tbody tr')).toHaveCount(3);

    // las cifras de la campaña: la fuente común (cifrasDeCampana) y lo que muestra la vista
    const k = await enRadar(page, id => {
      const c = todasCampanas().find(x => x.id === id);
      const x = cifrasDeCampana(P, c);
      return { ...x, emvTxt: clpk(x.emv), alcTxt: kf(x.alcance) };
    }, cod);
    expect(k).toMatchObject({ emv: 640000, alcance: 44500, piezas: 3, invitados: 2 });
    await expect(cifraVista(page, 'EMV')).toHaveText(k.emvTxt);
    await expect(cifraVista(page, 'Alcance')).toHaveText(k.alcTxt);
    await expect(cifraVista(page, 'Piezas')).toHaveText(new RegExp(`^${k.piezas}`));

    // "Reporte final"
    await expect(page.locator('#cvReporte')).toHaveText('Reporte final');
    await page.click('#cvReporte');
    await expect(page.locator('#vRepFinal')).toBeVisible();
    await expect(page.locator('#vCampana')).toBeHidden();
    await expect(page.locator('#rfTit')).toHaveText(nombre);
    await expect(page.locator('#vRepFinal .rf-sub')).toContainText('Cliente S57');
    const kpi = clave => page.locator(`#rfKpis [data-kpi="${clave}"] .rf-kpi-val`);
    await expect(kpi('emv')).toHaveText('$' + es(k.emv));
    await expect(kpi('impresiones')).toHaveText(es(k.alcance));   // lo que la vista llama "Alcance" son impresiones
    await expect(kpi('alcance')).toHaveText(es(30000));
    await expect(kpi('er')).toHaveText(((0.031 + 0.054 + 0.012) / 3 * 100).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
    await expect(kpi('piezas')).toHaveText(es(k.piezas));
    await expect(page.locator('#rfKpis [data-kpi="piezas"] .rf-kpi-nota')).toHaveText(`de ${es(k.comprometidas)} comprometidas`);
    await expect(kpi('creadores')).toHaveText(es(k.publicaron));
    await expect(page.locator('#rfKpis [data-kpi="creadores"] .rf-kpi-nota')).toHaveText(`de ${k.invitados} invitados`);

    // los mejores contenidos: por EMV, con su link
    const mejores = page.locator('#rfMejores .rf-pieza');
    await expect(mejores).toHaveCount(3);
    await expect(mejores.nth(0)).toHaveAttribute('data-link', `https://www.instagram.com/p/S57b${SUF}/`);
    await expect(mejores.nth(1)).toHaveAttribute('data-link', `https://www.instagram.com/reel/S57a${SUF}/`);
    await expect(mejores.nth(0).locator('a.rf-pieza-link')).toHaveAttribute('href', `https://www.instagram.com/p/S57b${SUF}/`);
    await expect(mejores.nth(0)).toContainText('$420.000');
    // la tabla por creador: una fila por creador y el total igual a la campaña
    await expect(page.locator('#rfCreadores tbody tr')).toHaveCount(2);
    await expect(page.locator('#rfCreadores tfoot')).toContainText('$' + es(k.emv));
    const radar = await leerReporte(page.locator('#vRepFinal'));

    // Excel: un .xlsx con el nombre del reporte
    const [descarga] = await Promise.all([page.waitForEvent('download'), page.click('#rfExcel')]);
    expect(descarga.suggestedFilename()).toMatch(new RegExp(`^Reporte final ${nombre} \\d{4}-\\d{2}-\\d{2}\\.xlsx$`));
    await expect(page.locator('#rfMsg')).toContainText('Se descargó el Excel');
    // Google Slides: el archivo lleva la fecha en el nombre, pero la portada dice el título del reporte y la marca
    // es Von Raab (auditoría del 2026-11-17). Lo que cabe en cada lámina y la compresión los fija exportar-google.test.js
    const [pptx] = await Promise.all([page.waitForEvent('download'), page.click('#rfSlides')]);
    expect(pptx.suggestedFilename()).toMatch(new RegExp(`^Reporte final ${nombre} \\d{4}-\\d{2}-\\d{2}\\.pptx$`));
    const zip = await JSZip.loadAsync(await fs.readFile(await pptx.path()));
    const portada = await zip.file('ppt/slides/slide1.xml').async('string');
    expect(portada).toContain(`Reporte final · ${nombre}`);
    expect(portada).toContain('Von Raab');
    expect(portada).not.toContain('Radar Von-Raab');
    await expect(page.locator('#rfMsg')).toContainText('Se descargó la presentación');

    // la versión imprimible: solo el documento
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('header').first()).toBeHidden();
    await expect(page.locator('#vRepFinal .rf-acciones')).toBeHidden();
    await expect(page.locator('#rfKpis')).toBeVisible();
    await page.emulateMedia({ media: 'screen' });

    // Compartir reporte: el enlace público de solo lectura
    await page.click('#rfCompartirBtn');
    await expect(page.locator('#rfCompartirBtn')).toHaveAttribute('aria-expanded', 'true');
    const comp = page.locator('#rfCompartir');
    await expect(comp.locator('.ep-tit')).toHaveText('Enlace para compartir');
    await comp.locator('[data-accion="enlace-crear"]').click();
    const url = await comp.locator('[data-enlace-url]').inputValue();
    expect(url).toMatch(/\/p\/reporte\/[A-Za-z0-9_-]{43}$/);
    // un cambio en vivo de un compañero repinta la vista (irA('repfinal')) y monta el panel en un contenedor nuevo:
    // el link recién creado sigue a la vista para copiarlo (bug #2 de la revisión del 2026-11-16)
    await enRadar(page, () => irA('repfinal'));
    await expect(comp.locator('[data-enlace-url]')).toHaveValue(url);
    const ruta = new URL(url).pathname;
    expect(errores).toEqual([]);

    // sin sesión, a 390 y a 1440 px: las mismas cifras
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
      const anon = await ctx.newPage();
      const { errores: e2, pedidos } = await abrirPublica(anon, ruta);
      await expect(anon.locator('h1')).toHaveText('Reporte de campaña');
      await expect(anon.locator('.rf-tit')).toHaveText(nombre);
      expect(await leerReporte(anon.locator('#pubContenido')), `${width} px`).toEqual(radar);
      expect(await anon.title()).toBe(`Reporte final · ${nombre} · Von Raab`);
      // no se desborda; el título entra en la pantalla
      const { ancho, doc } = await anon.evaluate(() => ({ ancho: innerWidth, doc: document.documentElement.scrollWidth }));
      expect(doc, `${width} px`).toBeLessThanOrEqual(ancho);
      const caja = await anon.locator('.rf-tit').boundingBox();
      expect(caja.x + caja.width).toBeLessThanOrEqual(width - 16 + 0.5);
      // solo las RPC públicas; sin la app del Radar
      const rest = pedidos.map(r => new URL(r.url()).pathname).filter(p => p.startsWith('/rest/'));
      expect(rest.sort()).toEqual(['/rest/v1/rpc/enlace_publico_estado', '/rest/v1/rpc/reporte_publico']);
      expect(await anon.evaluate(() => typeof window.__radar)).toBe('undefined');
      expect(e2).toEqual([]);
      await ctx.close();
    }

    // anon por la Data API: un token inventado no trae nada
    const { url: base, clave } = supabaseLocal();
    const r = await fetch(`${base}/rest/v1/rpc/reporte_publico`, {
      method: 'POST', headers: { apikey: clave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: 'A'.repeat(43) }),
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toBeNull();

    // volver a la campaña
    await page.click('#vRepFinal [data-accion="rf-volver"]');
    await expect(page.locator('#vCampana')).toBeVisible();
  } finally {
    await escribirBase(`piezas?campana_id=eq.${q(cod)}`, { metodo: 'DELETE' });
    await escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' });
  }
});

test('57.2 · en A no aparece nada nuevo: ni el botón ni la vista del reporte', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '1'));
  const errores = await abrirRadar(page);
  await page.click('#navCamps');
  await expect(page.locator('#vCamps')).toBeVisible();
  await expect(page.locator('#cvReporte')).toHaveCount(0);
  // aunque se pida la vista, A vuelve a la lista de Campañas
  await enRadar(page, () => irA('repfinal'));
  await expect(page.locator('#vRepFinal')).toBeHidden();
  await expect(page.locator('#vCamps')).toBeVisible();
  await expect(page.locator('#rfCuerpo')).toBeEmpty();
  expect(errores).toEqual([]);
});
