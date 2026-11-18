// S83 · Selección múltiple y acciones en lote en Creadores y Scouting (solo en B). En la lista y en la grilla cada
// creador lleva su casilla; Shift + clic marca el rango, X la fila o tarjeta con foco, Ctrl/⌘ A todo lo filtrado y Esc
// quita la selección. La barra de los elegidos agrega a una propuesta o a una campaña, etiqueta y exporta, y cada acción
// avisa cuántos con "Deshacer" (también ⌘Z y el botón de la barra). "Ocultar los que ya están en «X»" filtra la sesión.
// En Scouting: quitar varios de la propuesta y agregar desde las sugerencias. La propuesta, la campaña y la etiqueta son
// sintéticas, con nombre único por corrida, y se borran al final. En la base se miran conteos e ids, nunca contactos.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, esperarGuardados } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const q = s => encodeURIComponent(s);
const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const barra = page => page.locator('#loteBarra');
const casillasLista = page => page.locator('#lbody input[data-sel]');
const elegidosEnLista = page => page.locator('#lbody input[data-sel]:checked')
  .evaluateAll(els => els.map(el => /** @type {HTMLElement} */ (el).dataset.sel));
const aviso = (page, texto) => page.locator('#avisos .aviso-b', { hasText: texto });
const miles = t => Number(String(t).replace(/\./g, ''));

const irACreadores = async page => {
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await page.waitForSelector('#grid .carta');
};
const irALista = async page => {
  await irACreadores(page);
  if ((await page.locator('#bLista').getAttribute('aria-pressed')) !== 'true') await page.click('#bLista');
  await page.waitForSelector('#lbody tr');
};
const elegirDestino = async (page, panel, nombre) => {
  await page.click(`#loteBarra [data-panel="${panel}"]`);
  await expect(page.locator('#lotePanel')).toBeVisible();
  await page.fill('#loteDestino', nombre);
  await page.locator('#loteDestino-lista [role="option"]', { hasText: nombre }).click();
};
const deshacerConBoton = async page => {
  await page.click('#bDeshacer');
  await expect(aviso(page, 'Deshecho:')).toBeVisible();
  await esperarGuardados(page);
};
const personalidadDe = async ids => (await leerBase(`personas?select=id,personalidad&id=in.(${ids.map(x => `"${x}"`).join(',')})`));

test('83.1 · con el teclado: X en tres filas, Shift + clic, Ctrl/⌘ A elige todo lo filtrado y Esc la quita', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await irALista(page);
  await expect(barra(page)).toBeHidden();

  // X sobre la casilla con foco, en tres filas
  for (const i of [0, 2, 4]) {
    await casillasLista(page).nth(i).focus();
    await page.keyboard.press('x');
  }
  await expect(barra(page).locator('.n')).toContainText('3 elegidos');
  await expect(casillasLista(page).nth(2)).toBeChecked();
  await expect(casillasLista(page).nth(1)).not.toBeChecked();
  // X otra vez la desmarca
  await page.keyboard.press('x');
  await expect(barra(page).locator('.n')).toContainText('2 elegidos');

  // Shift + clic: del último marcado (la fila 4) a la 7
  await casillasLista(page).nth(4).check();
  await casillasLista(page).nth(7).click({ modifiers: ['Shift'] });
  await expect(barra(page).locator('.n')).toContainText('5 elegidos');
  for (const i of [4, 5, 6, 7]) await expect(casillasLista(page).nth(i)).toBeChecked();

  // Ctrl/⌘ A con el foco en la lista: todo lo filtrado (no solo la página), y la barra lo dice
  const total = miles((await page.locator('#rc').innerText()).match(/^[\d.]+/)[0]);
  await casillasLista(page).nth(0).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await expect.poll(async () => miles(await barra(page).locator('.n b').innerText())).toBe(total);
  if (total > 500) await expect(barra(page).locator('.lotetope')).toContainText('Elige 500 o menos');

  // Esc la quita
  await page.keyboard.press('Escape');
  await expect(barra(page)).toBeHidden();
  await expect(casillasLista(page).nth(0)).not.toBeChecked();

  // dentro de un campo de texto, X escribe y Ctrl/⌘ A elige el texto: nada de la selección
  await page.locator('#q').focus();
  await page.keyboard.press('x');
  await expect(page.locator('#q')).toHaveValue('x');
  await page.keyboard.press('ControlOrMeta+a');
  await expect(barra(page)).toBeHidden();
  await page.locator('#q').fill('');

  // la grilla: la casilla aparece con el foco, X marca la tarjeta y con algo elegido todas las casillas se ven
  await page.click('#bLista');
  await page.waitForSelector('#grid .carta');
  const carta = page.locator('#grid .item').nth(1);
  await carta.locator('.carta').focus();
  await expect(carta.locator('input[data-sel]')).toBeVisible();
  await page.keyboard.press('x');
  await expect(carta.locator('input[data-sel]')).toBeChecked();
  await expect(barra(page).locator('.n')).toContainText('1 elegido');
  await expect(page.locator('#grid')).toHaveClass(/con-sel/);
  await expect(page.locator('#grid .item').nth(5).locator('input[data-sel]')).toHaveCSS('opacity', '1');
  // la casilla tiene nombre para el lector de pantalla
  await expect(carta.locator('input[data-sel]')).toHaveAttribute('aria-label', /^Elegir @/);
  // un clic en la casilla no abre la ficha
  await page.locator('#grid .item').nth(2).locator('input[data-sel]').click();
  await expect(page.locator('#ovl.on, .ovl.on')).toHaveCount(0);
  await expect(barra(page).locator('.n')).toContainText('2 elegidos');
  expect(errores).toEqual([]);
});

test('83.2 · 20 a una propuesta y a una campaña y una etiqueta a 20, cada una con su aviso y Deshacer; ocultar los que ya están',
  async ({ page }) => {
    const suf = SUF();
    const campId = `s83-${suf}`, campNom = `Prueba S83 ${suf}`, propNom = `Propuesta S83 ${suf}`, etq = `S83 ${suf}`.slice(0, 30);
    const c = await escribirBase('campanas', { cuerpo: { id: campId, nombre: campNom, tipo: 'campana', origen: 'radar' } });
    expect(c.status).toBe(201);
    const pr = await escribirBase('propuestas', { cuerpo: { nombre: propNom, brief: {}, seleccion: [] } });
    expect(pr.status).toBe(201);
    let ids = [];
    try {
      await enB(page);
      const errores = await abrirRadar(page);
      await irALista(page);
      // 20 con Shift + clic
      await casillasLista(page).nth(0).check();
      await casillasLista(page).nth(19).click({ modifiers: ['Shift'] });
      await expect(barra(page).locator('.n')).toContainText('20 elegidos');
      ids = await elegidosEnLista(page);
      expect(ids).toHaveLength(20);

      // a la propuesta: el aviso dice cuántos y Deshacer (el botón de la barra) la deja como estaba
      await elegirDestino(page, 'propuesta', propNom);
      await page.click('#loteBarra [data-accion="lote-agregar"]');
      await expect(aviso(page, `20 agregados a «${propNom}»`)).toBeVisible();
      const prop = async () => (await leerBase(`propuestas?select=seleccion,version&nombre=eq.${q(propNom)}`))[0];
      expect([...(await prop()).seleccion].sort()).toEqual([...ids].sort());
      await deshacerConBoton(page);
      await expect.poll(async () => (await prop()).seleccion).toEqual([]);

      // a la campaña, con "Ocultar los que ya están": Deshacer con ⌘Z quita solo las filas que creó
      await elegirDestino(page, 'campana', campNom);
      await page.check('#loteBarra .loteocultar input');
      await expect(page.locator('#fOcultar')).toContainText(`Sin los de «${campNom}»`);
      await page.click('#loteBarra [data-accion="lote-agregar"]');
      await expect(aviso(page, `20 agregados a «${campNom}»`)).toBeVisible();
      const enCampana = () => leerBase(`campana_creadores?select=persona_id&campana_id=eq.${q(campId)}`);
      expect((await enCampana()).map(f => f.persona_id).sort()).toEqual([...ids].sort());
      // ocultos de la búsqueda: ninguno de los 20 está en la lista, y la barra dice que no se ven
      const visibles = await page.locator('#lbody tr[data-sel-id]').evaluateAll(els => els.map(el => el.dataset.selId));
      expect(visibles.filter(id => ids.includes(id))).toEqual([]);
      await expect(barra(page).locator('.lotefuera')).toContainText('20 no se ven con este filtro');
      await page.locator('#lbody input[data-sel]').first().focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect(aviso(page, `Deshecho: 20 agregados a «${campNom}»`)).toBeVisible();
      await expect.poll(enCampana).toEqual([]);
      // sin el filtro, vuelven
      await page.click('#fOcultar button');
      await expect(page.locator('#fOcultar')).toBeHidden();
      await expect(barra(page).locator('.lotefuera')).toBeHidden();

      // etiquetar a los 20 con una etiqueta nueva; Deshacer la quita solo a los que la recibieron
      await page.click('#loteBarra [data-panel="etiqueta"]');
      await page.fill('#loteDestino', etq);
      await page.keyboard.press('Enter');
      await expect(page.locator('#loteBarra .loteelegida')).toContainText(`«${etq}»`);
      await page.click('#loteBarra [data-accion="lote-etiquetar"][data-poner="1"]');
      await expect(aviso(page, `«${etq}» puesta a 20`)).toBeVisible();
      await expect.poll(async () => (await personalidadDe(ids)).filter(f => f.personalidad.includes(etq)).length).toBe(20);
      await deshacerConBoton(page);
      await expect.poll(async () => (await personalidadDe(ids)).filter(f => f.personalidad.includes(etq)).length).toBe(0);

      // Excel con los 20
      const [descarga] = await Promise.all([page.waitForEvent('download'), page.click('#loteBarra [data-accion="lote-excel"]')]);
      expect(descarga.suggestedFilename()).toMatch(/^Creadores elegidos \d{4}-\d{2}-\d{2}\.xlsx$/);
      // Quitar selección
      await page.click('#loteBarra [data-accion="lote-quitar"]');
      await expect(barra(page)).toBeHidden();
      expect(errores).toEqual([]);
    } finally {
      if (ids.length) await escribirBase('rpc/cambiar_personalidad_lote', { cuerpo: { p_ids: ids, p_etiqueta: etq, p_poner: false } });
      await escribirBase(`campanas?id=eq.${q(campId)}`, { metodo: 'DELETE' });
      await escribirBase(`propuestas?nombre=eq.${q(propNom)}`, { metodo: 'DELETE' });
    }
  });

test('83.3 · Scouting: quitar 5 de la propuesta con Deshacer y agregar desde las sugerencias', async ({ page }) => {
  const suf = SUF(), propNom = `Propuesta S83b ${suf}`;
  await enB(page);
  const errores = await abrirRadar(page);
  // 20 creadores de la base en una propuesta nueva, armada desde Creadores
  await irALista(page);
  const ids = await casillasLista(page).evaluateAll(els => els.slice(0, 20).map(el => el.dataset.sel));
  const pr = await escribirBase('propuestas', { cuerpo: { nombre: propNom, brief: { cli: propNom }, seleccion: ids } });
  expect(pr.status).toBe(201);
  try {
    await page.reload();
    await page.waitForSelector('#hKpis .hk');
    await page.click('#navScout');
    await page.click('#scGuardadas');
    await page.locator('[data-scabrir]', { hasText: propNom }).click();
    await expect(page.locator('#scSalida input[data-sel]')).toHaveCount(20);

    const cas = page.locator('#scSalida input[data-sel]');
    await cas.nth(0).check();
    await cas.nth(4).click({ modifiers: ['Shift'] });
    const sacados = await page.locator('#scSalida input[data-sel]:checked').evaluateAll(els => els.map(el => el.dataset.sel));
    expect(sacados).toEqual(ids.slice(0, 5));
    await expect(page.locator('#scLoteBarra .n')).toContainText('5 elegidos');
    await page.click('#scLoteBarra [data-accion="lote-propia"][data-propia="sacar"]');
    await expect(aviso(page, `5 quitados de «${propNom}»`)).toBeVisible();
    await expect(page.locator('#scSalida input[data-sel]')).toHaveCount(15);
    await esperarGuardados(page);
    const sel = async () => (await leerBase(`propuestas?select=seleccion&nombre=eq.${q(propNom)}`))[0].seleccion;
    await expect.poll(sel).toEqual(ids.slice(5));
    // Deshacer los vuelve a poner donde estaban (y se guarda con la versión)
    await aviso(page, `5 quitados de «${propNom}»`).locator('.aviso-deshacer').click();
    await expect(page.locator('#scSalida input[data-sel]')).toHaveCount(20);
    await esperarGuardados(page);
    await expect.poll(sel).toEqual(ids);

    // las sugerencias (los que calzan con el brief de la propuesta abierta y no están): elegir dos y agregarlos al final
    const sug = page.locator('#scSug input[data-sel]');
    if (await sug.count() >= 2) {
      const nuevos = await sug.evaluateAll(els => els.slice(0, 2).map(el => el.dataset.sel));
      await sug.nth(0).check(); await sug.nth(1).check();
      await expect(page.locator('#scSugBarra .n')).toContainText('2 elegidos');
      await page.click('#scSugBarra [data-accion="lote-propia"][data-propia="sumar"]');
      await expect(aviso(page, `2 agregados a «${propNom}»`)).toBeVisible();
      await esperarGuardados(page);
      await expect.poll(sel).toEqual([...ids, ...nuevos]);
      await deshacerConBoton(page);
      await expect.poll(sel).toEqual(ids);
    }
    expect(errores).toEqual([]);
  } finally {
    await escribirBase(`propuestas?nombre=eq.${q(propNom)}`, { metodo: 'DELETE' });
  }
});

test('83.4 · a 390 px la barra no tapa el último resultado y sus acciones caben en "Más acciones"', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enB(page);
  const errores = await abrirRadar(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await enRadar(page, () => irA('busca'));
  await page.waitForSelector('#grid .carta');
  await page.locator('#grid input[data-sel]').first().check({ force: true });
  await expect(barra(page)).toBeVisible();
  const mas = barra(page).locator('.lotemas');
  await expect(mas).toBeVisible();
  await expect(barra(page).locator('[data-panel="campana"]')).toBeHidden();
  await mas.click();
  await expect(mas).toHaveAttribute('aria-expanded', 'true');
  for (const sel of ['[data-panel="propuesta"]', '[data-panel="campana"]', '[data-panel="etiqueta"]', '[data-accion="lote-excel"]'])
    await expect(barra(page).locator(sel)).toBeVisible();
  // nada de la barra se sale de la pantalla
  const caja = await barra(page).boundingBox();
  expect(caja.x).toBeGreaterThanOrEqual(0);
  expect(caja.x + caja.width).toBeLessThanOrEqual(390);
  // el último resultado de la página, llevado a la vista, queda sobre la barra
  const ultimo = page.locator('#grid .item').last();
  await ultimo.evaluate(el => el.scrollIntoView({ block: 'end' }));
  await page.waitForTimeout(200);
  const r = await ultimo.boundingBox(), b = await barra(page).boundingBox();
  expect(r.y + r.height).toBeLessThanOrEqual(b.y + 1);
  expect(errores).toEqual([]);
});

test('83.5 · en A no hay casillas en la grilla ni barra', async ({ page }) => {
  const errores = await abrirRadar(page);
  await irACreadores(page);
  await expect(page.locator('#grid input[data-sel]')).toHaveCount(0);
  await page.locator('#grid .carta').first().focus();
  await page.keyboard.press('x');
  await expect(barra(page)).toBeHidden();
  expect(errores).toEqual([]);
});
