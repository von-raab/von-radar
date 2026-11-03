// S36 · Crear campaña v2, el brief (solo en B): plataformas y formatos como chips, fecha de inicio y de
// término obligatorias, keywords como chips con sugerencias de las ya usadas, un desplegable buscable para la
// ciudad y los nombres sin cortar. Todo se guarda en campanas.desde/hasta y campanas.extra y sale en el brief
// copiable. En A nada cambia. Todo lo que se escribe es sintético y lleva un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;

// Los E2E de la v2 corren en B: la preferencia va antes de abrir (src/diseno.js la lee antes del login).
const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno', 'b'));
  return abrirRadar(page, opciones);
};
const aCrearCampana = async page => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
};
const chips = (page, cont) => page.$$eval(`${cont} [aria-pressed="true"]`, bs => bs.map(b => b.dataset.chip));
const keywords = page => page.$$eval('#cKwChips .kw', ks => ks.map(k => k.firstChild.textContent));

/* ---------- el brief completo se guarda y se vuelve a leer ---------- */

test('en B, una campaña con 2 plataformas, 2 formatos, fechas y 3 keywords queda guardada y al reabrir está todo',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);

  // en B el brief trae lo nuevo y "Red" de A no se ve
  await expect(page.locator('#briefB')).toBeVisible();
  await expect(page.locator('#cRedCampo')).toBeHidden();
  await expect(page.locator('#cDesde')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);   // parte en hoy
  expect(await chips(page, '#cPlat')).toEqual(['INSTA', 'TIK_TOK']);          // las de siempre, hasta tocarlas

  // plataformas: queda Instagram + YouTube; formatos: Reel + Story
  await page.click('#cPlat [data-chip="TIK_TOK"]');
  await page.click('#cPlat [data-chip="YOUTUBE"]');
  await page.click('#cFmt [data-chip="Reel"]');
  await page.click('#cFmt [data-chip="Story"]');
  await page.fill('#cDesde', '2026-11-02');
  await page.fill('#cHasta', '2026-11-30');
  // keywords: Enter, coma y salir del campo crean una; las repetidas y las vacías no entran
  await page.click('#cKwIn');
  await page.keyboard.type('Skincare');
  await page.keyboard.press('Enter');
  await page.keyboard.type('#Verano,');
  await page.keyboard.type('skincare');
  await page.keyboard.press('Enter');
  await page.keyboard.type(`kw ${SUF}`);
  await page.click('#cNom');
  expect(await keywords(page)).toEqual(['skincare', 'verano', `kw ${SUF}`]);
  // la ✕ quita una, y Backspace en el campo vacío quita la última
  await page.click('#cKwChips [data-kw="verano"]');
  expect(await keywords(page)).toEqual(['skincare', `kw ${SUF}`]);
  await page.click('#cKwIn');
  await page.keyboard.press('Backspace');
  expect(await keywords(page)).toEqual(['skincare']);
  await page.keyboard.type(`verano ${SUF}`);
  await page.keyboard.press('Enter');
  await page.keyboard.type('playa');
  await page.keyboard.press('Enter');

  await page.fill('#cNom', `Brief ${SUF}`);
  await page.fill('#cCli', 'Cliente S36');
  await page.click('#sug [data-add]');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');   // S38: en B se abre la vista de la campaña
  await expect(page.locator('#briefAviso')).toBeHidden();
  const cod = await page.locator('#cvCod').textContent();
  await expect(page.locator('#vCampana .cv-sub')).toContainText('2 de noviembre al 30 de noviembre');
  await expect(page.locator('#vCampana .cv-sub')).toContainText('Instagram y YouTube');

  // el brief copiable trae el periodo, las plataformas, los formatos y las keywords
  await page.evaluate(() => { window.__copiado = ''; navigator.clipboard.writeText = async t => { window.__copiado = t; }; });
  await page.click('#cvBrief');
  const brief = await page.evaluate(() => window.__copiado);
  expect(brief).toContain('Periodo de tracking: 2 de noviembre al 30 de noviembre (2026-11-02 al 2026-11-30)');
  expect(brief).toContain('Plataformas: Instagram y YouTube');
  expect(brief).toContain('Formatos: Reel, Story');
  expect(brief).toContain(`Keywords: skincare, verano ${SUF}, playa`);

  // en la base: las fechas en sus columnas y el resto en extra
  await enRadar(page, () => guardadosPendientes());
  const [fila] = await leerBase(`campanas?select=desde,hasta,redes,extra&id=eq.${q(cod)}`);
  expect(fila).toMatchObject({ desde: '2026-11-02', hasta: '2026-11-30', redes: 'Instagram, YouTube' });
  expect(fila.extra).toMatchObject({ plataformas: ['INSTA', 'YOUTUBE'], formatos: ['Reel', 'Story'],
    keywords: ['skincare', `verano ${SUF}`, 'playa'] });

  // al recargar, la campaña vuelve con todo (el adaptador vuelca extra en la campaña) y sus keywords se sugieren
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  const leida = await enRadar(page, cod => {
    const c = todasCampanas().find(x => x.id === cod);
    return c && { desde: c.desde, hasta: c.hasta, plataformas: c.plataformas, formatos: c.formatos, keywords: c.keywords };
  }, cod);
  expect(leida).toEqual({ desde: '2026-11-02', hasta: '2026-11-30', plataformas: ['INSTA', 'YOUTUBE'],
    formatos: ['Reel', 'Story'], keywords: ['skincare', `verano ${SUF}`, 'playa'] });
  await aCrearCampana(page);
  await page.click('#cKwIn');
  await page.keyboard.type(`verano ${SUF}`);
  await expect(page.locator('#cKwIn-lista [role="option"]')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await keywords(page)).toEqual([`verano ${SUF}`]);
  expect(errores).toEqual([]);
});

/* ---------- las fechas y las plataformas son obligatorias ---------- */

test('en B no se crea nada sin fecha de término, con el término antes del inicio ni sin plataformas',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);
  await page.fill('#cNom', `Sin fechas ${SUF}`);
  await page.click('#sug [data-add]');

  await page.fill('#cHasta', '');
  await page.click('#bCrear');
  await expect(page.locator('#briefAviso')).toBeVisible();
  await expect(page.locator('#briefAviso')).toContainText('término');
  await expect(page.locator('#cHasta')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#cHasta')).toBeFocused();

  await page.fill('#cDesde', '2026-11-30');
  await page.fill('#cHasta', '2026-11-02');
  await expect(page.locator('#briefAviso')).toBeHidden();      // tocar un campo apaga el aviso
  await page.click('#bCrear');
  await expect(page.locator('#briefAviso')).toContainText('después');

  await page.fill('#cHasta', '2026-12-02');
  await page.click('#cPlat [data-chip="INSTA"]');
  await page.click('#cPlat [data-chip="TIK_TOK"]');
  await page.click('#bCrear');
  await expect(page.locator('#briefAviso')).toContainText('plataforma');
  await expect(page.locator('#flujo .fcab')).toHaveCount(0);
  expect(await leerBase(`campanas?select=id&nombre=eq.${q(`Sin fechas ${SUF}`)}`, { contar: true })).toBe(0);
  expect(errores).toEqual([]);
});

/* ---------- el desplegable buscable y los nombres completos ---------- */

test('en B la ciudad se elige en un desplegable buscable con el teclado, y los nombres sugeridos no se cortan',
  async ({ page }) => {
  const errores = await abrirEnB(page);
  await aCrearCampana(page);
  await expect(page.locator('#fCiudad')).toBeHidden();
  const combo = page.locator('#fCiudadIn');
  await expect(combo).toBeVisible();
  await expect(combo).toHaveAttribute('role', 'combobox');
  await expect(combo).toHaveAccessibleName('Ciudad principal');   // su etiqueta, no la del select oculto de A
  await expect(combo).toHaveAttribute('aria-expanded', 'false');

  // "N calzan" con los filtros por defecto es la gente con Instagram o TikTok (las plataformas de partida)
  // de esa ciudad: se compara contra la base en memoria, no contra un número fijo del fixture
  const calzan = async () => Number((await page.locator('#sugC').textContent()).replace(/\./g, '').match(/\d+/)[0]);
  const cuantos = ciudad => enRadar(page, c => P.filter(p => ['INSTA', 'TIK_TOK'].some(r => p.redes.includes(r))
    && (!c || p.ciudades?.[0]?.[0] === c)).length, ciudad);
  expect(await calzan()).toBe(await cuantos(''));
  await combo.click();
  await expect(combo).toHaveAttribute('aria-expanded', 'true');
  // escribir filtra sin acentos ni mayúsculas; flecha abajo + Enter elige. Desde S37 la ciudad elegida
  // queda como chip (se pueden sumar varias) y el campo vuelve a quedar vacío para la siguiente
  await page.keyboard.type('CIUDAD');
  const n = await page.locator('#fCiudadIn-lista [role="option"]').count();
  expect(n).toBeGreaterThan(0);
  await page.keyboard.press('ArrowDown');
  await expect(combo).toHaveAttribute('aria-activedescendant', 'fCiudadIn-o0');
  await page.keyboard.press('Enter');
  await expect(combo).toHaveAttribute('aria-expanded', 'false');
  await expect(combo).toHaveValue('');
  await expect(page.locator('#fCiudadChips .kw')).toHaveCount(1);
  const elegida = await page.locator('#fCiudadChips .kw').evaluate(k => k.firstChild.textContent);
  expect(elegida).toMatch(/^Ciudad/);
  expect(await calzan()).toBe(await cuantos(elegida));
  // Escape borra lo escrito; lo que no calza con nada no cambia la elección
  await combo.click();
  await page.keyboard.type('zzz');
  await expect(page.locator('#fCiudadIn-lista .cbx-nada')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(combo).toHaveValue('');
  await expect(page.locator('#fCiudadChips .kw')).toHaveCount(1);
  expect(await calzan()).toBe(await cuantos(elegida));
  expect(await enRadar(page, () => $('fCiudad').value)).toBe('');     // el select de A no se toca en B

  const cortados = await page.$$eval('#sug .sugrow .nm b', bs => bs.filter(b => b.scrollWidth > b.clientWidth + 1).length);
  expect(cortados).toBe(0);

  // cada sugerido abre su ficha también con el teclado: es un botón que se alcanza con Tab
  const fila = page.locator('#sug .sugrow').first();
  await expect(fila).toHaveAttribute('role', 'button');
  await expect(fila).toHaveAttribute('tabindex', '0');
  await fila.focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#ficha.on');
  expect(errores).toEqual([]);
});

/* ---------- A no cambia, y al cambiar A ↔ B el brief conserva lo elegido ---------- */

test('en A el brief es el de siempre, y lo elegido en B sigue ahí al volver de A', async ({ page }) => {
  const errores = await abrirRadar(page);
  await aCrearCampana(page);
  await expect(page.locator('#briefB')).toBeHidden();
  await expect(page.locator('#briefAviso')).toBeHidden();
  await expect(page.locator('#cRedCampo')).toBeVisible();
  await expect(page.locator('#fCiudad')).toBeVisible();
  await expect(page.locator('#fCiudadB')).toBeHidden();
  await expect(page.locator('#briefH')).toHaveText('Define qué campaña es y en qué red');

  await page.click('[data-diseno-btn="b"]');
  await expect(page.locator('#briefB')).toBeVisible();
  await page.click('#cPlat [data-chip="YOUTUBE"]');
  await page.click('#cKwIn');
  await page.keyboard.type('playa');
  await page.keyboard.press('Enter');
  await page.click('[data-diseno-btn="a"]');
  await expect(page.locator('#briefB')).toBeHidden();
  await expect(page.locator('#cRedCampo')).toBeVisible();
  await page.click('[data-diseno-btn="b"]');
  await expect(page.locator('#briefB')).toBeVisible();
  expect(await chips(page, '#cPlat')).toEqual(['INSTA', 'TIK_TOK', 'YOUTUBE']);
  expect(await keywords(page)).toEqual(['playa']);
  expect(errores).toEqual([]);
});
