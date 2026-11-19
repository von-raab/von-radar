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
const enDias = n => { const d = new Date(Date.now() + n * 864e5); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
// Deja la vista de Crear campaña lista: con n creadores elegidos, nombre/cliente propios y la fecha de término que
// pide el brief (S36). Con `nombre`, ese nombre tal cual (para repetir una campaña).
const armarSeleccion = async (page, {n = 1, nom = 'Prueba S5', cli = 'Cliente S5', nombre = null} = {}) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  const libre = '#sug [data-add]:not([aria-disabled="true"])';
  await page.waitForSelector(`#vCamp:not(.oculto) ${libre}`);
  for (let i = 0; i < n; i++) await page.click(libre);
  await page.fill('#cNom', nombre ?? unico(nom));
  await page.fill('#cCli', cli);
  await page.fill('#cHasta', enDias(30));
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

test('crear dos veces la misma campaña avisa y no abre otra', async ({ page }) => {
  const errores = await abrirRadar(page);
  const nombre = unico('Repetida');
  await armarSeleccion(page, {n: 1, nombre, cli: 'Cliente S5'});

  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');   // S38: se abre la vista de la campaña
  const cod = (await page.textContent('#cvCod')).trim();
  await enRadar(page, () => guardadosPendientes());

  await armarSeleccion(page, {n: 1, nombre, cli: 'Cliente S5'});
  await page.click('#bCrear');
  await expect(page.locator('#flujo')).toContainText('Ya existe una campaña');
  await expect(page.locator('#flujo')).toContainText(cod);
  await expect(page.locator('#vCampana')).toBeHidden();

  // quedó una sola, también en la base
  expect(await enRadar(page, (cod) => cpsLeer().filter(c => c.id === cod).length, cod)).toBe(1);
  await enRadar(page, () => guardadosPendientes());
  expect(await leerBase(`campanas?select=id&id=eq.${encodeURIComponent(cod)}`, { contar: true })).toBe(1);
  expect(errores).toEqual([]);
});

// "Copiar el brief" de la vista de la campaña (S68) lo arma briefDeCampana con las piezas de cada invitado (su fila de
// campana_creadores en p.hist). Acá, una campaña en memoria con dos invitados.
const briefCon = (page, piezas) => enRadar(page, (piezas) => {
  const gente = P.filter(p => p.u).slice(0, piezas.length);
  const c = { id: 'brief-s5', nombre: 'Brief S5', cliente: 'Cliente S5', tipo: 'campana', desde: '2026-09-01',
    hasta: '2026-09-30', plataformas: ['INSTA'] };
  gente.forEach((p, i) => { p.hist = [...(p.hist || []), { cid: c.id, c: c.nombre, cli: c.cliente, tipo: 'campana', act: 0,
    pub: piezas[i], imp: 0, emv: 0 }]; });
  return { brief: briefDeCampana(c), us: gente.map(p => p.u) };
}, piezas);
const literal = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('el brief lista las piezas de cada creador cuando no son todas iguales', async ({ page }) => {
  const errores = await abrirRadar(page);
  const { brief, us } = await briefCon(page, [1, 3]);
  expect(brief).toContain('Piezas por creador: distintas por creador (ver INVITADOS)');
  expect(brief).toMatch(new RegExp(`${literal(us[0])}.*· 1 pieza\\b`, 'm'));
  expect(brief).toMatch(new RegExp(`${literal(us[1])}.*· 3 piezas\\b`, 'm'));
  expect(errores).toEqual([]);
});

test('el brief muestra un solo número de piezas cuando todos tienen el mismo', async ({ page }) => {
  const errores = await abrirRadar(page);
  const { brief } = await briefCon(page, [2, 2]);
  expect(brief).toContain('Piezas por creador: 2');
  expect(brief).not.toMatch(/· \d+ piezas?( ·|$)/m);
  expect(errores).toEqual([]);
});

test.describe('en una zona horaria por delante de UTC', () => {
  test.use({ timezoneId: 'Pacific/Kiritimati' });   // UTC+14

  test('la campaña creada empieza hoy en fecha local', async ({ page }) => {
    const errores = await abrirRadar(page);
    await armarSeleccion(page, {n: 1, nom: 'Fecha local', cli: 'Cliente S5'});
    // S36: el inicio parte en hoy (local) y el término lo pone el equipo
    const hoy = await enRadar(page, () => hoyISO());
    await expect(page.locator('#cDesde')).toHaveValue(hoy);

    await page.click('#bCrear');
    await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
    const cod = (await page.textContent('#cvCod')).trim();
    const guardada = await enRadar(page, (cod) => cpsLeer().find(c => c.id === cod), cod);
    expect(guardada.desde).toBe(hoy);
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
