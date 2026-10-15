// S5 — Reporte de campaña y crear campaña. Ver docs/slices/S5-reportes-y-campanas.md.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

// S18: la campaña base de los datos de prueba. Antes era la campaña real (Venus); ahora es la del fixture
// sintético que carga la CI en el Supabase local, con el mismo papel: la campaña del benchmark, con
// creadores que publicaron y piezas medidas.
const VENUS = 'camp-sintetica-uno';

// Genera el reporte de una campaña y devuelve las filas de la tabla que está bajo ese <h3>.
const filasDe = (page, id, titulo) => enRadar(page, (id, titulo) => {
  repCampana(id);
  const h3 = [...$('repSalida').querySelectorAll('h3')].find(h => h.textContent.trim() === titulo);
  if (!h3) throw new Error('no encontré la sección ' + titulo);
  return [...h3.nextElementSibling.querySelectorAll('tbody tr')]
    .map(tr => [...tr.children].map(td => td.textContent.trim()));
}, id, titulo);

// Genera el reporte y devuelve el texto (con espacios normalizados) del primer párrafo
// que viene después de ese <h3>.
const parrafoDe = (page, id, titulo) => enRadar(page, (id, titulo) => {
  repCampana(id);
  const h3 = [...$('repSalida').querySelectorAll('h3')].find(h => h.textContent.trim() === titulo);
  if (!h3) throw new Error('no encontré la sección ' + titulo);
  return h3.nextElementSibling.textContent.replace(/\s+/g, ' ').trim();
}, id, titulo);

// Desde S19 las campañas creadas quedan en el Supabase local que comparten todos los tests: cada una
// lleva un nombre único, o la de otro test haría saltar el aviso de código repetido.
const unico = (base) => `${base} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// Deja la vista de Crear campaña lista: con n creadores elegidos y nombre/cliente propios.
const armarSeleccion = async (page, {n = 1, nom = 'Prueba S5', cli = 'Cliente S5'} = {}) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  for (let i = 0; i < n; i++) await page.click('#sug [data-add]');
  await page.fill('#cNom', unico(nom));
  await page.fill('#cCli', cli);
};

test('el reporte de campaña solo muestra piezas de quienes participaron en ella', async ({ page }) => {
  const errores = await abrirRadar(page);

  // Segunda campaña simulada: gente que no estuvo en Venus, con piezas carísimas.
  const ajenos = await enRadar(page, (idVenus) => {
    const venus = M.campanas.find(c => c.id === idVenus);
    const otros = P.filter(p => !(p.hist || []).some(h => h.c === venus.nombre)).slice(0, 3);
    const nombre = 'Campaña de prueba S5';
    M.campanas.push({id: 'prueba-s5', nombre, tipo: 'campana', cliente: 'Cliente S5',
      desde: '2026-09-01', hasta: '2026-09-30', redes: 'Instagram', influencers: otros.length,
      perfiles: otros.length, activos: otros.length, piezas: otros.length,
      impresiones: 1, emv: 1, carga: '2026-09-30'});
    otros.forEach(p => {
      p.hist = [...(p.hist || []), {c: nombre, cli: 'Cliente S5', tipo: 'campana',
        desde: '2026-09-01', act: 1, pub: 1, imp: 1, emv: 1, redes: ['INSTA']}];
      p.top_posts = [{tipo: 'IG_REEL', network: 'INSTA', fecha: '2026-09-15',
        impresiones: 9e6, er: 0.5, emv_clp: 9e9}];
    });
    return otros.map(p => p.u);
  }, VENUS);

  const creadores = (await filasDe(page, VENUS, 'Mejores piezas')).map(f => f[0]);
  expect(creadores.length).toBe(5);
  for (const u of ajenos) expect(creadores).not.toContain(u);
  expect(errores).toEqual([]);
});

test('el reporte de campaña no muestra piezas fuera de su periodo', async ({ page }) => {
  const errores = await abrirRadar(page);

  // A alguien que sí estuvo en Venus le agregamos piezas carísimas fuera del periodo.
  const [desde, hasta] = await enRadar(page, (idVenus) => {
    const c = M.campanas.find(x => x.id === idVenus);
    const p = P.find(p => (p.hist || []).some(h => h.c === c.nombre) && (p.top_posts || []).length);
    p.top_posts = [...p.top_posts,
      {tipo: 'IG_REEL', network: 'INSTA', fecha: '2026-07-01', impresiones: 9e6, er: 0.5, emv_clp: 9e9},
      {tipo: 'IG_REEL', network: 'INSTA', fecha: '2026-08-20', impresiones: 9e6, er: 0.5, emv_clp: 9e9}];
    return [c.desde, c.hasta];
  }, VENUS);

  const fechas = (await filasDe(page, VENUS, 'Mejores piezas')).map(f => f[2]);
  expect(fechas.length).toBe(5);
  for (const f of fechas) {
    expect(f >= desde).toBe(true);
    expect(f <= hasta).toBe(true);
  }
  expect(errores).toEqual([]);
});

test('el texto de activación usa el mismo denominador que el porcentaje', async ({ page }) => {
  const errores = await abrirRadar(page);

  const c = await enRadar(page, (id) => {
    const c = M.campanas.find(x => x.id === id);
    return {perfiles: nf(c.perfiles), influencers: nf(c.influencers), activos: nf(c.activos),
      pct: p0(c.activos / c.perfiles)};
  }, VENUS);

  const texto = await parrafoDe(page, VENUS, 'Qué pasó');
  expect(texto).toContain(
    `De ${c.perfiles} perfiles invitados (${c.influencers} creadores) ` +
    `publicaron ${c.activos} (${c.pct})`);
  expect(errores).toEqual([]);
});

test('crear dos veces la misma campaña avisa y no muestra el flujo de éxito', async ({ page }) => {
  const errores = await abrirRadar(page);
  await armarSeleccion(page, {n: 1, nom: 'Repetida', cli: 'Cliente S5'});

  await page.click('#bCrear');
  await page.waitForSelector('#flujo .fcab');
  const cod = (await page.textContent('#flujo .cod')).trim();

  await page.click('#bCrear');
  await expect(page.locator('#flujo')).toContainText('Ya existe una campaña');
  await expect(page.locator('#flujo')).toContainText(cod);
  await expect(page.locator('#flujo .fcab')).toHaveCount(0);
  await expect(page.locator('#fCopyB')).toHaveCount(0);

  // quedó una sola, también en la base
  expect(await enRadar(page, (cod) => cpsLeer().filter(c => c.id === cod).length, cod)).toBe(1);
  await enRadar(page, () => guardadosPendientes());
  expect(await leerBase(`campanas?select=id&id=eq.${encodeURIComponent(cod)}`, { contar: true })).toBe(1);
  expect(errores).toEqual([]);
});

test('el brief lista las piezas de cada creador cuando no son todas iguales', async ({ page }) => {
  await page.addInitScript(() => {
    window.__copiado = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {writeText: async (t) => { window.__copiado = t; }},
    });
  });
  const errores = await abrirRadar(page);
  await armarSeleccion(page, {n: 2, nom: 'Piezas distintas', cli: 'Cliente S5'});

  const piezas = page.locator('#selBody input.piezas');
  await piezas.nth(1).fill('3');
  await piezas.nth(1).dispatchEvent('change');

  await page.click('#bCrear');
  await page.waitForSelector('#fCopyB');
  const us = await enRadar(page, () => [...SEL.keys()].map(id => P.find(p => p.id === id).u));

  await page.click('#fCopyB');
  const brief = await page.evaluate(() => window.__copiado);
  expect(brief).toContain('Piezas por creador: distintas por creador (ver INVITADOS)');
  expect(brief).toMatch(new RegExp(`${us[0]}.*· 1 pieza$`, 'm'));
  expect(brief).toMatch(new RegExp(`${us[1]}.*· 3 piezas$`, 'm'));
  expect(errores).toEqual([]);
});

test('el brief muestra un solo número de piezas cuando todos tienen el mismo', async ({ page }) => {
  await page.addInitScript(() => {
    window.__copiado = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {writeText: async (t) => { window.__copiado = t; }},
    });
  });
  const errores = await abrirRadar(page);
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cPiezas', '2');
  await page.click('#sug [data-add]');
  await page.click('#sug [data-add]');
  // El campo cambia después de elegir: manda lo que quedó en la selección, no lo del campo.
  await page.fill('#cPiezas', '5');

  await page.click('#bCrear');
  await page.waitForSelector('#fCopyB');
  await page.click('#fCopyB');

  const brief = await page.evaluate(() => window.__copiado);
  expect(brief).toContain('Piezas por creador: 2');
  expect(brief).not.toMatch(/· \d+ piezas?$/m);
  expect(errores).toEqual([]);
});

test.describe('en una zona horaria por delante de UTC', () => {
  test.use({ timezoneId: 'Pacific/Kiritimati' });   // UTC+14

  test('la campaña creada termina 30 días después en fecha local', async ({ page }) => {
    const errores = await abrirRadar(page);
    await armarSeleccion(page, {n: 1, nom: 'Fecha local', cli: 'Cliente S5'});

    await page.click('#bCrear');
    await page.waitForSelector('#flujo .fcab');

    const esperado = await enRadar(page, () => {
      const d = new Date(hoyISO() + 'T12:00:00');
      d.setDate(d.getDate() + 30);
      const dd = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}`;
    });
    const guardada = await enRadar(page, () => cpsLeer()[0]);
    expect(guardada.hasta).toBe(esperado);
    expect(errores).toEqual([]);
  });
});

test('la tarjeta de activación dice de dónde sale el porcentaje', async ({ page }) => {
  const errores = await abrirRadar(page);

  const c = await enRadar(page, (id) => {
    const c = M.campanas.find(x => x.id === id);
    return {activos: nf(c.activos), perfiles: nf(c.perfiles), pct: p0(c.activos / c.perfiles)};
  }, VENUS);

  const tarjeta = await enRadar(page, (id) => {
    repCampana(id);
    const cf = [...$('repSalida').querySelectorAll('.cf')]
      .find(x => x.querySelector('span').textContent.trim().startsWith('activación'));
    if (!cf) throw new Error('no encontré la tarjeta de activación');
    return {num: cf.querySelector('b').textContent.trim(),
            lbl: cf.querySelector('span').textContent.replace(/\s+/g, ' ').trim()};
  }, VENUS);

  expect(tarjeta.num).toBe(c.pct);
  expect(tarjeta.lbl).toBe(`activación · ${c.activos} de ${c.perfiles} perfiles`);
  expect(errores).toEqual([]);
});
